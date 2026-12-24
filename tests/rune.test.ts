import { expect, test } from 'vitest'
import { GLYPHS, pathLength, recognise, type Point } from '../src/rules/rune.ts'
import { SPELLS } from '../src/rules/spells.ts'

const ids = SPELLS.map((s) => s.id)

let seed = 5
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const spread = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(Math.PI * 2 * random())

/** A stroke by a real hand: tilted, stretched, wandering, trembling, cutting corners, over- or undershooting, at an uneven speed and any size. */
function byHand(glyph: Point[], haste: number): Point[] {
  const path = random() < 0.3 ? [...glyph].reverse() : glyph
  const reach = [0]
  for (let i = 1; i < path.length; i++) reach.push(reach[i - 1] + pathLength([path[i - 1], path[i]]))
  const total = reach[reach.length - 1]
  const on = (d: number): Point => {
    const i = Math.max(1, Math.min(path.length - 1, reach.findIndex((r) => r >= Math.min(total, d))))
    const t = (d - reach[i - 1]) / (reach[i] - reach[i - 1])
    const f = i === 1 || i === path.length - 1 ? t : Math.min(1, t)
    return { x: path[i - 1].x + (path[i].x - path[i - 1].x) * f, y: path[i - 1].y + (path[i].y - path[i - 1].y) * f }
  }
  const cut = 8 + 35 * haste * random()
  const size = 0.12 + random() * 0.6, tilt = spread() * 0.1 * haste, wide = Math.exp(spread() * 0.11 * haste)
  const waves = [0.7, 1.3, 2.1, 3.2].map((f) => ({ f: (f * Math.max(2, total / 500)) / 3, x: (spread() * 30 * haste) / Math.sqrt(f), y: (spread() * 30 * haste) / Math.sqrt(f), at: random() * 7 }))
  const end = total * (1 + spread() * 0.025 * haste), pace = random() * 7, points = 25 + random() * 70
  const out: Point[] = []
  for (let d = total * spread() * 0.02 * haste; d < end; d += (total / points) * (1 + 0.7 * Math.sin((d / total) * 9 + pace))) {
    const near = [-1, -0.5, 0, 0.5, 1].map((k) => on(Math.max(Math.min(0, d), Math.min(Math.max(total, d), d + k * cut))))
    let x = near.reduce((sum, p) => sum + p.x / 5, -500), y = near.reduce((sum, p) => sum + p.y / 5, -500)
    for (const w of waves) {
      x += w.x * Math.sin((d / total) * Math.PI * 2 * w.f + w.at)
      y += w.y * Math.sin((d / total) * Math.PI * 2 * w.f + w.at * 2)
    }
    x *= wide
    y /= wide
    out.push({ x: Math.round((x * Math.cos(tilt) - y * Math.sin(tilt)) * size + 700 + spread() * 1.2), y: Math.round((x * Math.sin(tilt) + y * Math.cos(tilt)) * size + 400 + spread() * 1.2) })
  }
  return out
}

test('every spell has a rune', () => expect(Object.keys(GLYPHS).sort()).toEqual([...ids].sort()))

test.each(ids)('%s: a clean rune is perfect, from either end, at any size and place', (id) => {
  const page = ids.indexOf(id)
  for (const glyph of [GLYPHS[id], [...GLYPHS[id]].reverse(), GLYPHS[id].map((p) => ({ x: p.x * 0.07 + 900, y: p.y * 0.07 - 40 }))])
    expect(recognise(glyph, ids)).toMatchObject({ page, tier: 'perfect' })
})

// All twenty pages at once is harder than any book of six.
test.each(ids)('%s: practised hands are recognised, and sometimes perfect', (id) => {
  const got = Array.from({ length: 300 }, () => recognise(byHand(GLYPHS[id], 1), ids))
  const share = (is: (r: (typeof got)[number]) => boolean) => got.filter(is).length / got.length
  expect(share((r) => r !== null && ids[r.page] === id)).toBeGreaterThan(0.97)
  expect(share((r) => r !== null && ids[r.page] !== id)).toBeLessThan(0.01)
  const perfect = share((r) => r?.tier === 'perfect')
  expect(perfect).toBeGreaterThan(0.01)
  expect(perfect).toBeLessThan(0.45)
  expect(share((r) => r?.tier === 'fizzle')).toBeLessThan(0.05)
})

test('hurried hands are rarely taken for another page of their own book', () => {
  let wrong = 0, right = 0
  const tries = 1500
  for (let i = 0; i < tries; i++) {
    const book = [...ids].map((id) => ({ id, at: random() })).sort((a, b) => a.at - b.at).slice(0, 6).map((p) => p.id)
    const page = Math.floor(random() * 6)
    const got = recognise(byHand(GLYPHS[book[page]], 1.5), book)
    if (got?.page === page) right++
    else if (got) wrong++
  }
  expect(right / tries).toBeGreaterThan(0.97)
  expect(wrong / tries).toBeLessThan(0.01)
})

test('taps, scribbles and an empty book match nothing', () => {
  expect(recognise([], ids)).toBeNull()
  expect(recognise([{ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 }], ids)).toBeNull()
  expect(recognise(Array.from({ length: 80 }, (_, i) => ({ x: i % 2 ? 900 : 100, y: 100 + i * 9 })), ids)).toBeNull()
  expect(recognise(Array.from({ length: 200 }, (_, i) => ({ x: 500 + 300 * Math.sin(i * 0.9), y: 500 + 300 * Math.cos(i * 1.31) })), ids)).toBeNull()
  expect(recognise(GLYPHS.ember, [])).toBeNull()
})

test('a sign turned on its side is not that sign', () => {
  // A star, a spiral and a dome look much the same from every side.
  for (const id of ids.filter((id) => !['meteor', 'maelstrom', 'magma-shell'].includes(id))) {
    const got = recognise(GLYPHS[id].map((p) => ({ x: p.y, y: 1000 - p.x })), [id])
    expect(got?.tier ?? 'fizzle').toBe('fizzle')
  }
})
