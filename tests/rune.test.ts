import { expect, test } from 'vitest'
import { GLYPHS, pathLength, scoreRune, type Point } from '../src/rules/rune.ts'
import { ELEMENTS } from '../src/rules/spells.ts'

const FIRE = GLYPHS.fire
const score = (stroke: Point[], glyph = FIRE) => scoreRune([glyph], [stroke])

/** A traced copy by a real hand: the shape drifts, swells, wanders off slowly and jitters. */
function byHand(glyph: Point[], care: number, seed: number): Point[] {
  const about = (salt: number) => Math.sin(seed * 12.9 + salt * 78.2) * care
  const total = pathLength(glyph)
  let far = 0
  return glyph.map((p, i) => {
    if (i) far += pathLength([glyph[i - 1], p])
    const turn = (far / total) * Math.PI * 2
    const wander = (salt: number) => about(salt) * 26 * Math.sin(turn + seed + salt) + about(salt + 1) * 18 * Math.sin(turn * 3 + seed * 2 + salt)
    return {
      x: Math.round(500 + (p.x - 500) * (1 + about(1) * 0.06) + about(2) * 28 + wander(5) + Math.sin(i * 2.1) * 4),
      y: Math.round(500 + (p.y - 500) * (1 + about(3) * 0.06) + about(4) * 28 + wander(7) + Math.cos(i * 1.7) * 4),
    }
  })
}
const tries = Array.from({ length: 60 }, (_, seed) => seed)
const share = (care: number, tier: string, glyph: Point[]) => tries.filter((seed) => score(byHand(glyph, care, seed), glyph).tier === tier).length / tries.length

test.each(ELEMENTS)('%s: a clean trace is perfect, in either direction', (element) => {
  const glyph = GLYPHS[element]
  expect(score(glyph, glyph)).toEqual({ accuracy: 100, tier: 'perfect' })
  expect(score([...glyph].reverse(), glyph).tier).toBe('perfect')
})

test.each(ELEMENTS)('%s: careful hands reach perfect, hurried ones stay steady', (element) => {
  const glyph = GLYPHS[element]
  expect(share(1, 'perfect', glyph)).toBeGreaterThan(0.8)
  expect(share(2.4, 'perfect', glyph)).toBeLessThan(0.5)
  expect(share(2.4, 'fizzle', glyph)).toBeLessThan(0.1)
})

test.each(ELEMENTS.flatMap((a) => ELEMENTS.filter((b) => b !== a).map((b) => [a, b] as const)))('a decent %s traced for %s fizzles', (drawn, asked) => {
  for (const seed of tries) expect(score(byHand(GLYPHS[drawn], 0.8, seed), GLYPHS[asked]).tier).toBe('fizzle')
})

test.each(ELEMENTS)('%s: nothing, a dot, half a rune, a straight line and a scribble all fizzle', (element) => {
  const glyph = GLYPHS[element]
  const scribble = Array.from({ length: 60 }, (_, i) => ({ x: i % 2 ? 900 : 100, y: 100 + i * 13 }))
  expect(score([], glyph).tier).toBe('fizzle')
  expect(score([{ x: 470, y: 90 }], glyph).tier).toBe('fizzle')
  expect(score(glyph.slice(0, glyph.length / 2), glyph).tier).toBe('fizzle')
  expect(score([{ x: 0, y: 500 }, { x: 1000, y: 500 }], glyph).tier).toBe('fizzle')
  expect(score(scribble, glyph).tier).toBe('fizzle')
})

test('drawing speed does not change the score', () => {
  const slow = FIRE.flatMap((p, i) => (i ? [{ x: (p.x + FIRE[i - 1].x) / 2, y: (p.y + FIRE[i - 1].y) / 2 }, p] : [p]))
  expect(score(slow).accuracy).toBeGreaterThanOrEqual(99)
})

test('a two-stroke rune averages its strokes, and a missing stroke costs you', () => {
  const weave = [GLYPHS.fire, GLYPHS.water]
  expect(scoreRune(weave, weave).tier).toBe('perfect')
  expect(scoreRune(weave, [GLYPHS.fire]).accuracy).toBe(50)
})
