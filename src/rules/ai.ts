// The computer opponent. Pure and seedable: all chance comes from `random`.
import { legalSpells, newDuel, resolve, type Cast, type DuelState, type MageState, type Side } from './duel.ts'
import type { Tier } from './rune.ts'
import { ELEMENTS, type Element, type Spell } from './spells.ts'

export type Difficulty = 'apprentice' | 'adept' | 'archmage'

/** noise: how far, in health points, it misjudges each exchange. fizzle and perfect: how often it draws them. */
const SKILL: Record<Difficulty, { noise: number; fizzle: number; perfect: number }> = {
  apprentice: { noise: 30, fizzle: 0.35, perfect: 0.05 },
  adept: { noise: 8, fizzle: 0.1, perfect: 0.3 },
  archmage: { noise: 2, fizzle: 0.03, perfect: 0.6 },
}
const WIN = 200
const BURN = 4
const JINX = 4
const ITERATIONS = 200
/** Regret matching never quite drops a bad option, so anything rarer than this is a leftover, not a choice. */
const LEFTOVER = 0.03

const bits = (spent: Element[]) => spent.reduce((sum, e) => sum | (1 << ELEMENTS.indexOf(e)), 0)
const worth = (m: MageState) => m.health - (m.burning ? BURN : 0) - (m.jinxed ? JINX : 0)

/** What seat 0 stands to gain next turn, by both mages' spent elements: a lone ready element is easy to punish. */
const NEXT = new Float64Array(256)
for (const table of [new Float64Array(256)]) {
  for (let a = 0; a < 15; a++)
    for (let b = 0; b < 15; b++) {
      const state = newDuel()
      state.mages[0].spent = ELEMENTS.filter((_, i) => a & (1 << i))
      state.mages[1].spent = ELEMENTS.filter((_, i) => b & (1 << i))
      table[a * 16 + b] = solve(payoffs(state, legalSpells(state, 0), legalSpells(state, 1))).value
    }
  NEXT.set(table)
}

export function chooseCast(state: DuelState, side: Side, difficulty: Difficulty, random: () => number): Cast {
  const { noise, fizzle, perfect } = SKILL[difficulty]
  const seats: DuelState = side === 0 ? state : { turn: state.turn, mages: [state.mages[1], state.mages[0]] }
  const mine = legalSpells(seats, 0)
  const guess = payoffs(seats, mine, legalSpells(seats, 1)).map((row) => row.map((p) => p + noise * (random() * 2 - 1)))
  const mix = solve(guess).mix.map((p) => (p < LEFTOVER ? 0 : p))

  let left = random() * mix.reduce((sum, p) => sum + p, 0)
  const pick = mix.findIndex((p) => (left -= p) < 0)
  const roll = random()
  const tier: Tier = roll < fizzle ? 'fizzle' : roll < fizzle + perfect ? 'perfect' : 'steady'
  return { spell: mine[pick < 0 ? 0 : pick], tier }
}

/** How good each pair of spells is for seat 0, in health points, if both are drawn steadily. */
function payoffs(state: DuelState, mine: Spell[], theirs: Spell[]): number[][] {
  return mine.map((a) =>
    theirs.map((b) => {
      const { state: after, outcome } = resolve(state, [{ spell: a, tier: 'steady' }, { spell: b, tier: 'steady' }])
      if (outcome !== null) return outcome === 'draw' ? 0 : outcome === 0 ? WIN : -WIN
      const [me, foe] = after.mages
      return worth(me) - worth(foe) + NEXT[bits(me.spent) * 16 + bits(foe.spent)]
    }),
  )
}

/** Regret matching for both seats: the average play approaches a mix no opponent can exploit. */
function solve(game: number[][]): { mix: number[]; value: number } {
  const seat = (n: number) => ({ regret: new Float64Array(n), play: new Float64Array(n), sum: new Float64Array(n), gain: new Float64Array(n) })
  const [me, foe] = [seat(game.length), seat(game[0].length)]
  for (let t = 1; t <= ITERATIONS; t++) {
    for (const s of [me, foe]) {
      const total = s.regret.reduce((sum, r) => sum + r, 0)
      for (let i = 0; i < s.play.length; i++) s.sum[i] += t * (s.play[i] = total > 0 ? s.regret[i] / total : 1 / s.play.length)
      s.gain.fill(0)
    }
    let value = 0
    for (let i = 0; i < game.length; i++)
      for (let j = 0; j < game[0].length; j++) {
        me.gain[i] += game[i][j] * foe.play[j]
        foe.gain[j] -= game[i][j] * me.play[i]
        value += me.play[i] * foe.play[j] * game[i][j]
      }
    for (let i = 0; i < me.play.length; i++) me.regret[i] = Math.max(0, me.regret[i] + me.gain[i] - value)
    for (let j = 0; j < foe.play.length; j++) foe.regret[j] = Math.max(0, foe.regret[j] + foe.gain[j] + value)
  }
  const weight = (ITERATIONS * (ITERATIONS + 1)) / 2
  const [mix, other] = [me.sum, foe.sum].map((sum) => Array.from(sum, (s) => s / weight))
  const value = game.reduce((sum, row, i) => sum + mix[i] * row.reduce((inner, p, j) => inner + p * other[j], 0), 0)
  return { mix, value }
}
