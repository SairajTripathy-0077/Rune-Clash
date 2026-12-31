import { expect, test } from 'vitest'
import { MAX_POINTS, MAX_SPELL_LEVEL, newFight, NO_POWER, step, type Power } from '../src/rules/fight.ts'
import { earn, firstWin, levelOf, MAX_LEVEL, pointsLeft, powerAt, powerOf, revivePrice, upgradeCost, validPower, xpFor } from '../src/rules/growth.ts'
import { BATTLES, STARTERS } from '../src/rules/ladder.ts'
import { createRival, EVEN } from '../src/rules/rival.ts'
import { SPELLS, type Spell } from '../src/rules/spells.ts'
import type { Progress } from '../src/types.ts'

const LEVELS = Array.from({ length: MAX_LEVEL }, (_, i) => i + 1)
const progress = (more: Partial<Progress>): Progress => ({
  known: STARTERS, equipped: STARTERS, won: 0, hard: [], xp: 0, points: { health: 0, mana: 0, guard: 0 }, spells: {}, ink: 0, rating: 1000, winDay: '', giftDay: '', upgradeDay: '', name: 'Hazel Thistle', ...more,
})

test('levels follow from experience, up to the last', () => {
  for (const level of LEVELS) expect([levelOf(xpFor(level)), levelOf(xpFor(level + 1) - 1)]).toEqual([level, level])
  expect([levelOf(0), levelOf(1e9)]).toEqual([1, MAX_LEVEL])
})

test('one point for every level after the first', () => {
  expect(pointsLeft(progress({}))).toBe(0)
  expect(pointsLeft(progress({ xp: xpFor(8), points: { health: 2, mana: 1, guard: 0 } }))).toBe(4)
})

test('a duel brings more the stronger the opponent, a third when lost, and never fractions', () => {
  for (const mode of ['story', 'ranked', 'friend'] as const) for (const hard of [false, true]) for (const level of LEVELS) {
    const [win, draw, lose] = (['win', 'draw', 'lose'] as const).map((outcome) => earn({ mode, outcome, level, hard }))
    for (const key of ['xp', 'ink'] as const) {
      expect([win, draw, lose].every((e) => Number.isInteger(e[key]) && e[key] > 0)).toBe(true)
      expect(lose[key]).toBeLessThan(draw[key])
      expect(draw[key]).toBeLessThan(win[key])
      expect(Math.abs(lose[key] - win[key] / 3)).toBeLessThanOrEqual(1)
      expect(earn({ mode, outcome: 'win', level: level + 5, hard })[key]).toBeGreaterThan(win[key])
    }
  }
})

test('the story carries a player to about level 22, with ink for a handful of spells', () => {
  let xp = 0, ink = 0
  const add = (outcome: 'win' | 'lose', level: number) => {
    const earned = earn({ mode: 'story', outcome, level, hard: false })
    xp += earned.xp
    ink += earned.ink
  }
  BATTLES.slice(0, -1).forEach(({ foes }, i) => {
    const level = Math.max(...foes.map((f) => f.level))
    if (i % 3 === 0) add('lose', level)
    add('win', level)
  })
  expect(levelOf(xp)).toBeGreaterThanOrEqual(20)
  expect(levelOf(xp)).toBeLessThanOrEqual(24)
  const all = [1, 2, 3, 4].reduce((sum, level) => sum + upgradeCost(level)!, 0)
  expect(upgradeCost(MAX_SPELL_LEVEL)).toBeNull()
  expect(ink / all).toBeGreaterThan(3)
  expect(ink / all).toBeLessThan(6)
  for (const level of LEVELS) expect(Number.isInteger(revivePrice(level)) && revivePrice(level) > 0).toBe(true)
})

test('only the first win of a day is the first', () => {
  expect(firstWin(progress({}), '2026-12-27')).toBe(true)
  expect(firstWin(progress({ winDay: '2026-12-26' }), '2026-12-27')).toBe(true)
  expect(firstWin(progress({ winDay: '2026-12-27' }), '2026-12-27')).toBe(false)
})

test('a computer mage has a build its level allows, and grows with every level', () => {
  const worth = ({ health, mana, guard, spells }: Power) => health + mana + guard + Object.values(spells).reduce((sum, l) => sum + l - 1, 0)
  for (const book of [STARTERS, ['ember'], SPELLS.slice(8, 12).map((s) => s.id)]) for (const level of LEVELS) {
    const power = powerAt(level, book)
    expect(validPower(power, level)).toEqual(power)
    expect(power.health + power.mana + power.guard).toBe(level - 1)
    if (level > 1) expect(worth(power)).toBeGreaterThan(worth(powerAt(level - 1, book)))
  }
  expect(Object.values(powerAt(MAX_LEVEL, STARTERS).spells)).toEqual(STARTERS.map(() => MAX_SPELL_LEVEL))
  expect(powerAt(MAX_LEVEL + 5, STARTERS)).toEqual(powerAt(MAX_LEVEL, STARTERS))
})

test('power from another computer is only accepted when that level can have it', () => {
  const good = powerOf(progress({ points: { health: 5, mana: 4, guard: 0 }, spells: { ember: 5, wisp: 2 } }))
  expect(validPower(good, 10)).toEqual(good)
  expect(validPower({ ...good, extra: 1 }, 10)).toEqual(good)
  expect(validPower(good, 9)).toBeNull()
  for (const level of [0, 31, 10.5, NaN, '10', null] as number[]) expect(validPower(good, level), String(level)).toBeNull()
  for (const bad of [null, undefined, 7, 'x', [], [good], {}, { health: 1, mana: 1, guard: 1 }]) expect(validPower(bad, 30)).toBeNull()
  for (const n of [-1, 1.5, MAX_POINTS + 1, '1', null, NaN, Infinity]) for (const key of ['health', 'mana', 'guard']) expect(validPower({ ...good, [key]: n }, 30)).toBeNull()
  for (const spells of [null, [], ['ember'], { nope: 2 }, { ember: 1 }, { ember: 6 }, { ember: 2.5 }, { ember: '2' }, { constructor: 2 }, JSON.parse('{"__proto__":2}')]) expect(validPower({ ...good, spells }, 30)).toBeNull()
})

test('levels help, but skill still decides, and every attribute is worth the same', () => {
  let state = 7
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647
  const pick = (type: Spell['type'], weight: Spell['weight'], count: number) => {
    const left = SPELLS.filter((s) => s.type === type && s.weight === weight).map((s) => s.id)
    return Array.from({ length: count }, () => left.splice(Math.floor(random() * left.length), 1)[0])
  }
  /** Something of everything, in any order: the order decides what is upgraded first. */
  const mixed = () => {
    const left = [...pick('strike', 'quick', 2), ...pick('strike', 'normal', 2), ...pick('ward', 'normal', 1), ...pick('hex', 'normal', 1)]
    return Array.from({ length: 6 }, () => left.splice(Math.floor(random() * left.length), 1)[0])
  }
  let seed = 0
  /** How often the first of two equally skilled mages wins. */
  const score = (count: number, high: number | Power, low: number) => {
    let wins = 0
    for (let i = 0; i < count; i++) {
      const books: [string[], string[]] = [mixed(), mixed()]
      const fight = newFight(books, { powers: [typeof high === 'number' ? powerAt(high, books[0]) : high, powerAt(low, books[1])] })
      const [a, b] = [createRival(EVEN, ++seed), createRival(EVEN, ++seed)]
      while (fight.outcome === null) step(fight, [a(fight, 0), b(fight, 1)])
      wins += fight.outcome === 'draw' ? 0.5 : 1 - fight.outcome
    }
    return wins / count
  }
  const all = score(1000, MAX_LEVEL, 1)
  expect(all).toBeGreaterThan(0.75)
  expect(all).toBeLessThan(0.85)
  const ten = (score(500, 11, 1) + score(500, 20, 10) + score(500, 30, 20)) / 3
  expect(ten).toBeGreaterThan(0.55)
  expect(ten).toBeLessThanOrEqual(0.65)
  const single = (['health', 'mana', 'guard'] as const).map((key) => score(2500, { ...NO_POWER, [key]: MAX_POINTS }, 1))
  for (const rate of single) {
    expect(rate).toBeGreaterThan(0.57)
    expect(rate).toBeLessThan(0.64)
  }
  expect(Math.max(...single) - Math.min(...single)).toBeLessThan(0.04)
}, 90_000)
