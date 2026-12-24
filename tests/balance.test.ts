import { expect, test } from 'vitest'
import { newFight, step } from '../src/rules/fight.ts'
import { RIVALS, STARTERS } from '../src/rules/ladder.ts'
import { createRival, EVEN, type Style } from '../src/rules/rival.ts'
import { RATE, SPELLS, type Spell } from '../src/rules/spells.ts'

let state = 1
const random = () => (state = (state * 48271) % 2147483647) / 2147483647
const pick = (from: Spell[], count: number) => {
  const left = from.map((s) => s.id)
  return Array.from({ length: count }, () => left.splice(Math.floor(random() * left.length), 1)[0])
}
const kind = (type: Spell['type'], weight?: Spell['weight']) => SPELLS.filter((s) => s.type === type && (!weight || s.weight === weight))
/** Something of everything, as a sensible player would pack. */
const mixed = () => [...pick(kind('strike', 'quick'), 2), ...pick(kind('strike', 'normal'), 2), ...pick(kind('ward'), 1), ...pick(kind('hex'), 1)]

type Mage = [book: string[], style: Style]
let seed = 0
function duel(a: Mage, b: Mage) {
  const fight = newFight([a[0], b[0]])
  const [left, right] = [createRival(a[1], ++seed), createRival(b[1], ++seed)]
  while (fight.outcome === null) step(fight, [left(fight, 0), right(fight, 1)])
  return { score: fight.outcome === 'draw' ? 0.5 : 1 - fight.outcome, seconds: fight.tick / RATE }
}
/** Average score of the first mage, and average length. */
function many(count: number, a: () => Mage, b: () => Mage) {
  let score = 0, seconds = 0
  for (let i = 0; i < count; i++) {
    const result = duel(a(), b())
    score += result.score / count
    seconds += result.seconds / count
  }
  return { score, seconds }
}
const even = (): Mage => [mixed(), EVEN]

test('a duel between equals is fair and lasts about a minute', () => {
  const { score, seconds } = many(160, even, even)
  expect(Math.abs(score - 0.5)).toBeLessThan(0.12)
  expect(seconds).toBeGreaterThan(45)
  expect(seconds).toBeLessThan(100)
}, 60_000)

test('every spell is worth bringing', () => {
  // How often a random book wins when it holds the spell, over random tastes. 1200 duels put the error near 1.9 points.
  const tally = new Map(SPELLS.map((s) => [s.id, { games: 0, wins: 0 }]))
  const taste = (): Style => {
    const style = { ...EVEN }
    for (const key of ['guard', 'parry', 'interrupt', 'quick', 'normal', 'grand', 'ward', 'hex'] as const) style[key] *= 0.6 + 0.8 * random()
    return style
  }
  for (let i = 0; i < 1200; i++) {
    const books = [pick(SPELLS, 6), pick(SPELLS, 6)]
    const { score } = duel([books[0], taste()], [books[1], taste()])
    books.forEach((book, side) => book.forEach((id) => {
      const t = tally.get(id)!
      t.games++
      t.wins += side === 0 ? score : 1 - score
    }))
  }
  const rates = [...tally].map(([id, t]) => [id, Math.round((100 * t.wins) / t.games)] as const)
  expect(rates.filter(([, rate]) => rate < 42 || rate > 58)).toEqual([])
}, 60_000)

test('one-sided play loses to mixed play', () => {
  const quick = kind('strike', 'quick').map((s) => s.id)
  expect(many(150, () => [mixed(), { ...EVEN, guard: 1, parry: 0, jumpy: 1 }], even).score, 'always guarding').toBeLessThan(0.42)
  expect(many(150, () => [quick, EVEN], even).score, 'only quick spells').toBeLessThan(0.45)
  expect(many(150, () => [mixed(), { ...EVEN, guard: 0, parry: 0, jumpy: 0 }], even).score, 'never guarding').toBeLessThan(0.3)
}, 60_000)

test('the ladder gets steadily harder for a newcomer', () => {
  const newcomer: Style = { ...EVEN, react: 28, draw: 150, pause: 35, fizzle: 0.3, perfect: 0.05, guard: 0.35, parry: 0.08, slop: 14, jumpy: 0.2, interrupt: 0.2, feint: 0 }
  const scores = RIVALS.map((rival, i) => many(i === 0 || i === 2 ? 200 : 80, () => [STARTERS, newcomer], () => [rival.book, rival.style]).score)
  expect(Math.abs(scores[0] - 0.85)).toBeLessThan(0.08)
  expect(Math.abs(scores[2] - 0.5)).toBeLessThan(0.1)
  expect(scores[7]).toBeLessThan(0.15)
  for (let i = 3; i < scores.length; i++) expect(scores[i], RIVALS[i].name).toBeLessThan(scores[i - 3])
}, 60_000)
