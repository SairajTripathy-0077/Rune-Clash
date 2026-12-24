// The computer's mage. It sees what a player sees, a moment late, and acts through the same inputs.
import { FULL, other, type Fight, type Fighter, type Input, type Side } from './fight.ts'
import type { Tier } from './rune.ts'
import { RATE, spellOf, type Spell, type Weight } from './spells.ts'

/** How a mage plays. Times are in ticks, chances from 0 to 1. */
export type Style = {
  /** Time to take in something new. */
  react: number
  /** Drawing time, in percent of an able player's. */
  draw: number
  /** Breath taken between two runes. */
  pause: number
  /** Chance that a rune comes out badly, or perfectly. */
  fizzle: number
  perfect: number
  /** Chance to meet a strike with a held guard, or to try to throw it back. */
  guard: number
  parry: number
  /** How far off the beat a throw-back can be. */
  slop: number
  /** Chance to raise the guard at the mere sight of a strike being cast. This is what feints work on. */
  jumpy: number
  /** Chance to answer a hex or a grand spell with a quick strike. */
  interrupt: number
  /** Chance to drop its own heavy spell to draw out a guard. */
  feint: number
  /** Chance per second waited to keep saving for a spell instead of taking a cheaper one. */
  patience: number
  /** Appetite for each kind of spell. */
  quick: number
  normal: number
  grand: number
  ward: number
  hex: number
}

export const EVEN: Style = {
  react: 16, draw: 100, pause: 14, fizzle: 0.12, perfect: 0.25, guard: 0.35, parry: 0.4, slop: 9, jumpy: 0.1, interrupt: 0.7, feint: 0.05,
  patience: 0.6, quick: 1, normal: 1, grand: 1, ward: 1, hex: 1,
}

const DRAW: Record<Weight, number> = { quick: 0.4 * RATE, normal: 0.8 * RATE, grand: 1.4 * RATE }
/** Mana gained per tick, as in fight.ts. */
const MANA_RATE = 11

export function createRival(style: Style, seed: number): (fight: Fight, side: Side) => Input {
  let state = seed | 0
  const random = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const around = (ticks: number) => Math.round(ticks * (0.75 + random() * 0.5))

  /** The rune being drawn or saved up for. */
  let rune: { page: number; from: number; until: number } | null = null
  let restUntil = around(RATE / 2)
  let feintAt = Infinity
  /** One entry for each strike it has noticed: when to guard. key tells a returned strike from the original. */
  const blocks: { key: number; from: number; until: number }[] = []
  let foeCast = { from: -1, noticed: 0, answered: true }
  /** The rival's outward state, a moment ago. */
  let glimpse = { at: -Infinity, raised: false, staggered: false, ward: null as Spell | null, mana: FULL as number }
  let recent = glimpse

  const drawTime = (spell: Spell) => (DRAW[spell.weight] * style.draw) / 100

  function think(me: Fighter, foe: Fighter, fight: Fight, side: Side): void {
    const now = fight.tick
    const wisp = fight.shots.find((s) => s.side === side && s.spell === 'wisp')
    const waits: number[] = []
    const scores = me.book.map((id, page) => {
      const spell = spellOf(id)
      const done = Math.max(now + drawTime(spell), me.casting?.until ?? 0)
      const wait = Math.max(0, me.ready[page] - done, (spell.mana * RATE - me.mana) / MANA_RATE - (done - now))
      waits[page] = wait
      let score = style[spell.weight] * style.patience ** (wait / RATE)
      if (me.focus === FULL && spell.weight !== 'quick') score *= 1.5
      if (spell.type === 'ward') {
        if (me.ward && me.ward.until > done) return 0
        return score * style.ward * (spell.extra === 'heal' ? Math.min(2, (100 - me.health) / 25) : 1)
      }
      if (spell.type === 'hex') return score * style.hex * (glimpse.ward || glimpse.raised ? 2 : 1) * (glimpse.staggered ? 0.5 : 1)
      if (glimpse.ward) score *= glimpse.ward.extra === 'reflect' && spell.weight === 'quick' ? 1.5 : 0.4
      if (glimpse.staggered && spell.weight !== 'quick') score *= 3
      if (spell.weight === 'grand' && glimpse.mana < 12 * RATE) score *= 2
      if (foe.health <= spell.power) score *= 3
      if (wisp && done + spell.windup + spell.flight <= wisp.lands + 12) score *= 3
      return score
    })
    let left = random() * scores.reduce((a, b) => a + b, 0)
    const page = scores.findIndex((s) => (left -= s) < 0)
    if (page < 0) restUntil = now + 20
    else start(me, page, now + Math.ceil(waits[page]))
  }

  function start(me: Fighter, page: number, from: number): void {
    rune = { page, from, until: from + around(drawTime(spellOf(me.book[page]))) }
  }

  /** A hex slips past every guard and a grand strike breaks it: better to stop them before they fly. */
  function interrupt(me: Fighter, now: number, until: number): void {
    let best = -1, soonest = until
    me.book.forEach((id, page) => {
      const spell = spellOf(id)
      const lands = now + drawTime(spell) + spell.windup + spell.flight
      if (spell.type !== 'strike' || me.ready[page] > now + drawTime(spell) || me.mana < spell.mana * RATE || lands >= soonest) return
      best = page
      soonest = lands
    })
    if (best >= 0) start(me, best, now)
  }

  /** Decides once, on noticing a strike, whether and when the guard goes up. */
  function meet(me: Fighter, key: number, lands: number, weight: Weight, now: number): void {
    const roll = random()
    // A held guard is broken by a grand strike, so whoever knows better tries to time it.
    const parry = weight === 'grand' ? Math.max(style.parry, (style.parry + style.guard) / 2) : style.parry
    let from = Infinity
    // Seven ticks early is the middle of the throw-back window, counting the tick it takes to act.
    if (roll < parry) from = lands - 7 + Math.round((random() + random() + random() - 1.5) * 2 * style.slop)
    else if (roll < parry + style.guard) from = lands - around(28)
    from = Math.max(now, from)
    // Raising the guard would throw away its own strike, which is worth more.
    const own = me.casting && spellOf(me.casting.spell)
    if (own && from <= me.casting!.until && !(lands < me.casting!.until && (own.type === 'hex' || own.weight === 'grand'))) from = Infinity
    blocks.push({ key, from, until: lands + 2 })
  }

  return (fight, side) => {
    const now = fight.tick, me = fight.fighters[side], foe = fight.fighters[other(side)]

    if (now - recent.at >= style.react) {
      glimpse = recent
      recent = { at: now, raised: foe.raised !== null, staggered: now < foe.staggered, ward: foe.ward && spellOf(foe.ward.spell), mana: foe.mana }
    }

    if (foe.casting && foe.casting.from !== foeCast.from) foeCast = { from: foe.casting.from, noticed: now + around(style.react), answered: false }
    if (!foeCast.answered && now >= foeCast.noticed) {
      foeCast.answered = true
      const spell = foe.casting && spellOf(foe.casting.spell)
      if (spell && (spell.type === 'hex' || spell.weight === 'grand')) {
        if (random() < style.interrupt) interrupt(me, now, foe.casting!.until)
      } else if (spell?.type === 'strike' && !me.casting && random() < style.jumpy) blocks.push({ key: -1, from: now, until: foe.casting!.until + spell.flight })
    }

    for (const shot of fight.shots) {
      if (shot.side === side) continue
      const spell = spellOf(shot.spell)
      const key = shot.id * 100 + shot.rally
      if (spell.type !== 'strike' || blocks.some((b) => b.key === key)) continue
      // It has been watching this one since the rune was finished; a returned strike comes as a surprise.
      if (now >= (shot.rally === 0 ? foeCast.noticed : shot.from + style.react)) meet(me, key, shot.lands, spell.weight, now)
    }
    let guard = now < feintAt + 8 && now >= feintAt
    for (let i = blocks.length - 1; i >= 0; i--) {
      if (now > blocks[i].until) blocks.splice(i, 1)
      else if (now >= blocks[i].from) guard = true
    }
    if (now >= feintAt + 8) feintAt = Infinity
    if (guard) {
      rune = null
      restUntil = Math.max(restUntil, now + 4)
      return { guard: true, drawing: false, cast: null }
    }
    if (me.raised !== null || now < me.staggered) return { guard: false, drawing: false, cast: null }

    if (!rune && now >= restUntil && !me.queued) think(me, foe, fight, side)
    if (!rune || now < rune.from) return { guard: false, drawing: false, cast: null }
    if (now < rune.until) return { guard: false, drawing: true, cast: null }

    const { page } = rune
    const spell = spellOf(me.book[page])
    const due = Math.max(now, me.casting?.until ?? 0)
    if (me.ready[page] > due || me.mana + (due - now) * MANA_RATE < spell.mana * RATE) return { guard: false, drawing: false, cast: null }
    const roll = random()
    const tier: Tier = roll < style.fizzle ? 'fizzle' : roll > 1 - style.perfect ? 'perfect' : 'steady'
    rune = null
    restUntil = now + around(style.pause)
    if (!me.casting && spell.windup >= 0.6 * RATE && random() < style.feint) feintAt = now + around(spell.windup / 2)
    return { guard: false, drawing: false, cast: { page, tier } }
  }
}
