import { expect, test } from 'vitest'
import { FIRE, scoreRune, type Point } from '../src/rules/rune.ts'

const score = (stroke: Point[]) => scoreRune([FIRE], [stroke])
const wobble = (amount: number) =>
  FIRE.map((p, i) => ({ x: p.x + Math.sin(i * 0.9) * amount, y: p.y + Math.cos(i * 0.7) * amount }))

test('a clean trace is perfect, in either direction', () => {
  expect(score(FIRE)).toEqual({ accuracy: 100, tier: 'perfect' })
  expect(score([...FIRE].reverse()).tier).toBe('perfect')
})

test('a small natural wobble can still be perfect', () => {
  expect(score(wobble(25)).tier).toBe('perfect')
})

test('a loose trace is steady', () => {
  expect(score(FIRE.map((p) => ({ x: p.x + 70, y: p.y + 40 }))).tier).toBe('steady')
})

test('nothing, a dot, half a rune, a straight line and a scribble all fizzle', () => {
  const scribble = Array.from({ length: 60 }, (_, i) => ({ x: i % 2 ? 900 : 100, y: 100 + i * 13 }))
  expect(score([]).tier).toBe('fizzle')
  expect(score([{ x: 470, y: 90 }]).tier).toBe('fizzle')
  expect(score(FIRE.slice(0, FIRE.length / 2)).tier).toBe('fizzle')
  expect(score([{ x: 0, y: 500 }, { x: 1000, y: 500 }]).tier).toBe('fizzle')
  expect(score(scribble).tier).toBe('fizzle')
})

test('drawing speed does not change the score', () => {
  const slow = FIRE.flatMap((p, i) => (i ? [{ x: (p.x + FIRE[i - 1].x) / 2, y: (p.y + FIRE[i - 1].y) / 2 }, p] : [p]))
  expect(score(slow).accuracy).toBeGreaterThanOrEqual(99)
})

test('a two-stroke rune averages its strokes, and a missing stroke costs you', () => {
  expect(scoreRune([FIRE, FIRE], [FIRE, FIRE]).tier).toBe('perfect')
  expect(scoreRune([FIRE, FIRE], [FIRE]).accuracy).toBe(50)
})
