// The computer opponent. Pure and seedable: all chance comes from `random`.
import { legalSpells, newDuel, resolve, type Cast, type DuelState, type MageState, type Side } from './duel.ts'
import type { Tier } from './rune.ts'
import { ELEMENTS, SPELLS, type Element, type Spell } from './spells.ts'

export type Difficulty = 'apprentice' | 'adept' | 'archmage'

/** noise: how far, in health points, it can over- or underrate a spell. fizzle and perfect: how often it draws them. */
const SKILL: Record<Difficulty, { noise: number; fizzle: number; perfect: number }> = {
  apprentice: { noise: 80, fizzle: 0.6, perfect: 0 },
  adept: { noise: 40, fizzle: 0.2, perfect: 0.1 },
  archmage: { noise: 5, fizzle: 0.05, perfect: 0.45 },
}
const WIN = 200
const BURN = 4
const JINX = 4
/** Regret matching never quite drops a bad option, so anything rarer than this is a leftover, not a choice. */
const LEFTOVER = 0.03

const bits = (spent: Element[]) => spent.reduce((sum, e) => sum | (1 << ELEMENTS.indexOf(e)), 0)
const worth = (m: MageState) => m.health - (m.burning ? BURN : 0) - (m.jinxed ? JINX : 0)

/** What seat 0 stands to gain next turn, by both mages' spent elements: a lone ready element is easy to punish. */
let next = new Float64Array(256)
next = nextTurn()

function nextTurn(): Float64Array<ArrayBuffer> {
  const state = newDuel()
  for (const mage of state.mages) mage.health /= 2 // so that a heal counts
  // Without `next` a spell pair is worth the same whatever else is spent, so play each pair once: this runs at page load.
  const every = payoffs(state, SPELLS, SPELLS)
  const legal = Array.from({ length: 15 }, (_, set) => SPELLS.flatMap((spell, i) => (bits(spell.weave) & set ? [] : [i])))
  const table = new Float64Array(256)
  for (let a = 0; a < 15; a++)
    for (let b = 0; b < a; b++) {
      const { value } = solve(legal[a].map((i) => legal[b].map((j) => every[i][j])), 60)
      table[a * 16 + b] = value
      table[b * 16 + a] = -value
    }
  return table
}

export function chooseCast(state: DuelState, side: Side, difficulty: Difficulty, random: () => number): Cast {
  const { noise, fizzle, perfect } = SKILL[difficulty]
  const roll = random()
  const tier: Tier = roll < fizzle ? 'fizzle' : roll < fizzle + perfect ? 'perfect' : 'steady'

  const seats: DuelState = side === 0 ? state : { turn: state.turn, mages: [state.mages[1], state.mages[0]] }
  const [mine, theirs] = [legalSpells(seats, 0), legalSpells(seats, 1)]
  const game = payoffs(seats, mine, theirs)
  const sure = game.findIndex((row) => row.every((p) => p === WIN))
  if (sure >= 0) return { spell: mine[sure], tier }

  const [overrate, fear] = [mine, theirs].map((spells) => spells.map(() => noise * (random() * 2 - 1)))
  const guess = game.map((row, i) => row.map((p, j) => p + overrate[i] - fear[j]))
  const mix = solve(guess, 150).mix.map((p) => (p < LEFTOVER ? 0 : p))
  let left = random() * mix.reduce((sum, p) => sum + p, 0)
  return { spell: mine[mix.findIndex((p) => (left -= p) < 0)], tier }
}

/** How good each pair of spells is for seat 0, in health points, if both are drawn steadily. */
function payoffs(state: DuelState, mine: Spell[], theirs: Spell[]): number[][] {
  return mine.map((a) =>
    theirs.map((b) => {
      const { state: after, outcome } = resolve(state, [{ spell: a, tier: 'steady' }, { spell: b, tier: 'steady' }])
      if (outcome !== null) return outcome === 'draw' ? 0 : outcome === 0 ? WIN : -WIN
      const [me, foe] = after.mages
      return worth(me) - worth(foe) + next[bits(me.spent) * 16 + bits(foe.spent)]
    }),
  )
}

/** Regret matching for both seats: the average play approaches a mix no opponent can exploit. */
function solve(game: number[][], rounds: number): { mix: number[]; value: number } {
  const seat = (n: number) => ({ regret: new Float64Array(n), play: new Float64Array(n), sum: new Float64Array(n), gain: new Float64Array(n) })
  const [me, foe] = [seat(game.length), seat(game[0].length)]
  let total = 0
  for (let t = 1; t <= rounds; t++) {
    for (const { regret, play, sum, gain } of [me, foe]) {
      let regrets = 0
      for (const r of regret) regrets += r
      for (let i = 0; i < play.length; i++) sum[i] += t * (play[i] = regrets > 0 ? regret[i] / regrets : 1 / play.length)
      gain.fill(0)
    }
    let value = 0
    for (let i = 0; i < game.length; i++)
      for (let j = 0; j < foe.play.length; j++) {
        me.gain[i] += game[i][j] * foe.play[j]
        foe.gain[j] -= game[i][j] * me.play[i]
        value += me.play[i] * foe.play[j] * game[i][j]
      }
    for (let i = 0; i < me.play.length; i++) me.regret[i] = Math.max(0, me.regret[i] + me.gain[i] - value)
    for (let j = 0; j < foe.play.length; j++) foe.regret[j] = Math.max(0, foe.regret[j] + foe.gain[j] + value)
    total += t * value
  }
  // Later rounds count for more: the early ones are still guesses.
  const weight = (rounds * (rounds + 1)) / 2
  return { mix: Array.from(me.sum, (s) => s / weight), value: total / weight }
}
