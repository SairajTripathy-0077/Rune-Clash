// Turn resolution. Pure and deterministic: the future server runs this same file.
import { POWER_PERCENT, type Tier } from './rune.ts'
import { ELEMENTS, SPELLS, type Element, type Spell } from './spells.ts'

export type Side = 0 | 1
export type MageState = { health: number; spent: Element[]; burning: boolean; jinxed: boolean }
export type DuelState = { turn: number; mages: [MageState, MageState] }
/** null: ran out of time. */
export type Cast = { spell: Spell; tier: Tier } | null
/** null: still going. */
export type Outcome = Side | 'draw' | null

/** `side` is always the mage it happens to. `health` is what that mage has afterwards. */
export type DuelEvent =
  | { type: 'reveal'; casts: [Cast, Cast]; power: [number, number] }
  | { type: 'clash'; worked: [boolean, boolean]; absorbed: [number, number] }
  | { type: 'damage'; side: Side; amount: number; source: 'spell' | 'reflect' | 'burn' | 'crumble'; health: number }
  | { type: 'heal'; side: Side; amount: number; health: number }
  | { type: 'status'; side: Side; status: 'burn' | 'jinx' }
  | { type: 'drain'; side: Side; element: Element }
  | { type: 'outcome'; outcome: Side | 'draw' }

export const MAX_HEALTH = 100
const HEAL = 8
const BURN = 4
const SIDES = [0, 1] as const

export function newDuel(): DuelState {
  const mage = (): MageState => ({ health: MAX_HEALTH, spent: [], burning: false, jinxed: false })
  return { turn: 1, mages: [mage(), mage()] }
}

export function legalSpells(state: DuelState, side: Side): Spell[] {
  return SPELLS.filter((spell) => spell.weave.every((e) => !state.mages[side].spent.includes(e)))
}

/** Only the id and tier are taken from the caller: a client could forge any other field. */
function checked(state: DuelState, side: Side, cast: Cast): Cast {
  if (cast === null) return null
  const spell = SPELLS.find((s) => s.id === cast?.spell?.id)
  if (!spell) throw new Error(`Side ${side}: unknown spell`)
  if (!Object.hasOwn(POWER_PERCENT, cast.tier)) throw new Error(`Side ${side}: unknown tier ${cast.tier}`)
  if (!legalSpells(state, side).includes(spell)) throw new Error(`Side ${side}: ${spell.name} needs a spent element`)
  return { spell, tier: cast.tier }
}

export function resolve(state: DuelState, casts: [Cast, Cast]): { state: DuelState; events: DuelEvent[]; outcome: Outcome } {
  if (state.mages.some((m) => m.health <= 0)) throw new Error('The duel is already over')
  if (casts.length !== 2) throw new Error('resolve needs two casts')
  const made: [Cast, Cast] = [checked(state, 0, casts[0]), checked(state, 1, casts[1])]

  const power: [number, number] = [0, 0]
  for (const side of SIDES) {
    const cast = made[side]
    if (!cast) continue
    const full = Math.floor((cast.spell.power * POWER_PERCENT[cast.tier]) / 100)
    power[side] = state.mages[side].jinxed ? Math.floor((full * 75) / 100) : full
  }

  const worked: [boolean, boolean] = [false, false]
  const absorbed: [number, number] = [0, 0]
  const hits: { side: Side; amount: number; source: 'spell' | 'reflect' }[] = []
  const late = Math.max(0, state.turn - 9)
  const hit = (side: Side, base: number, source: 'spell' | 'reflect') => {
    const amount = Math.floor((base * (100 + 25 * late)) / 100)
    if (amount > 0) hits.push({ side, amount, source })
    return amount > 0
  }
  for (const side of SIDES) {
    const foe = side === 0 ? 1 : 0
    const mine = made[side]?.spell
    const theirs = made[foe]?.spell
    if (mine?.type === 'ward') worked[side] = theirs?.type !== 'hex'
    if (mine?.type === 'hex' && theirs?.type !== 'strike') worked[side] = hit(foe, Math.floor(power[side] / 2), 'spell')
    if (mine?.type !== 'strike') continue
    let through = power[side]
    if (theirs?.type === 'strike') through = power[side] > power[foe] ? Math.floor(power[side] - power[foe] / 2) : 0
    if (theirs?.type === 'ward') {
      const stopped = Math.min(power[foe], power[side])
      absorbed[foe] = stopped
      through -= stopped
      hit(side, theirs.extra === 'reflect' ? stopped : Math.floor(stopped / 2), 'reflect')
    }
    worked[side] = hit(foe, through, 'spell')
  }

  const events: DuelEvent[] = [
    { type: 'reveal', casts: made, power },
    { type: 'clash', worked, absorbed },
  ]
  // Spent, burn and jinx start fresh each turn: only this turn's casts carry over.
  const after = (side: Side): MageState => ({
    health: state.mages[side].health,
    spent: [...(made[side]?.spell.weave ?? [])],
    burning: false,
    jinxed: false,
  })
  const mages: [MageState, MageState] = [after(0), after(1)]
  const hurt = (side: Side, amount: number, source: 'spell' | 'reflect' | 'burn' | 'crumble') => {
    const mage = mages[side]
    if (amount <= 0 || mage.health === 0) return
    mage.health = Math.max(0, mage.health - amount)
    events.push({ type: 'damage', side, amount, source, health: mage.health })
  }
  for (const h of hits) hurt(h.side, h.amount, h.source)

  for (const side of SIDES) {
    const spell = made[side]?.spell
    if (!spell || !worked[side]) continue
    const foe = side === 0 ? 1 : 0
    const target = mages[foe]
    if (spell.extra === 'heal') {
      const self = mages[side]
      const amount = self.health > 0 ? Math.min(HEAL, MAX_HEALTH - self.health) : 0
      if (amount > 0) events.push({ type: 'heal', side, amount, health: (self.health += amount) })
    } else if (spell.extra === 'jinx' || (spell.extra === 'burn' && (spell.type !== 'ward' || absorbed[side] > 0))) {
      target[spell.extra === 'jinx' ? 'jinxed' : 'burning'] = true
      events.push({ type: 'status', side: foe, status: spell.extra })
    } else if (spell.extra === 'drain') {
      const ready = ELEMENTS.filter((e) => !target.spent.includes(e))
      if (ready.length < 2) continue
      target.spent = ELEMENTS.filter((e) => e === ready[0] || target.spent.includes(e))
      events.push({ type: 'drain', side: foe, element: ready[0] })
    }
  }

  // An older burn still ticks when a new one lands, so repeated burning cannot postpone it forever.
  for (const side of SIDES) if (state.mages[side].burning) hurt(side, BURN, 'burn')
  for (const side of SIDES) hurt(side, 2 * late, 'crumble')

  const [a, b] = [mages[0].health === 0, mages[1].health === 0]
  const outcome: Outcome = a && b ? 'draw' : a ? 1 : b ? 0 : null
  if (outcome !== null) events.push({ type: 'outcome', outcome })

  return { state: { turn: state.turn + 1, mages }, events, outcome }
}
