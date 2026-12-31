import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { PAGES } from '../src/rules/fight.ts'
import { earn, levelOf, xpFor } from '../src/rules/growth.ts'
import { BATTLES, STARTERS } from '../src/rules/ladder.ts'
import { MAX_RATING, START_RATING } from '../src/rules/rank.ts'
import { SPELLS } from '../src/rules/spells.ts'
import { loadProgress, newName, saveProgress, validName } from '../src/save.ts'
import type { Progress } from '../src/types.ts'

const FRESH: Progress = {
  known: STARTERS, equipped: STARTERS, won: 0, hard: [], xp: 0, points: { health: 0, mana: 0, guard: 0 }, spells: {}, ink: 0,
  rating: START_RATING, winDay: '', giftDay: '', upgradeDay: '', name: expect.any(String),
}
let kept: string | null
const saved = (data: object, version = 2) => (kept = JSON.stringify({ version, ...data }))

beforeEach(() => {
  kept = null
  vi.stubGlobal('localStorage', { getItem: (key: string) => (key === 'runeclash.save' ? kept : null), setItem: (_: string, value: string) => (kept = value) })
})
afterEach(() => vi.unstubAllGlobals())

test('a new player has the starters, all equipped, and a name', () => {
  expect(loadProgress()).toEqual(FRESH)
  expect(validName(loadProgress().name)).not.toBeNull()
})

test('a save from the old place is moved, and an old game that is still open cannot spoil the new one', () => {
  const places = new Map([['runeclash.progress', JSON.stringify({ version: 1, known: ['meteor'], equipped: ['meteor'], beaten: 2 })]])
  vi.stubGlobal('localStorage', { getItem: (key: string) => places.get(key) ?? null, setItem: (key: string, value: string) => places.set(key, value) })
  const progress = loadProgress()
  expect(progress).toMatchObject({ equipped: ['meteor'], won: 9 })
  saveProgress(progress)
  places.set('runeclash.progress', JSON.stringify({ version: 1, known: [], equipped: [], beaten: 0 }))
  expect(loadProgress()).toEqual(progress)
  // The first days of version 2 were kept in the old place too.
  places.set('runeclash.progress', JSON.stringify({ version: 2, ...progress, won: 11 }))
  places.delete('runeclash.save')
  expect(loadProgress()).toEqual({ ...progress, won: 11 })
})

test('progress comes back as it was saved', () => {
  const progress: Progress = {
    known: [...STARTERS, 'meteor'], equipped: ['meteor', STARTERS[0]], won: 12, hard: ['pip', 'marrow'], xp: xpFor(9) + 3, points: { health: 5, mana: 0, guard: 3 },
    spells: { meteor: 5, ember: 2 }, ink: 77, rating: 1234, winDay: '2026-12-27', giftDay: '2026-12-26', upgradeDay: '2026-12-25', name: 'Hazel Thistle',
  }
  saveProgress(progress)
  expect(loadProgress()).toEqual(progress)
})

test.each(['', '{', 'null', '7', '"x"', '[]', '{}', '{"version":99,"known":["meteor"],"won":5}'])('unreadable data %j starts fresh', (text) => {
  kept = text
  expect(loadProgress()).toEqual(FRESH)
})

test('blocked storage neither stops loading nor saving', () => {
  vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } })
  expect(loadProgress()).toEqual(FRESH)
  expect(() => saveProgress(loadProgress())).not.toThrow()
})

test('tampered data is reduced to what the rules allow', () => {
  saved({ known: ['meteor', 'meteor', 'nonsense', null, 5], equipped: ['wisp', 'meteor', 'meteor', 'nonsense', ...STARTERS], won: -2 })
  expect(loadProgress()).toEqual({ ...FRESH, known: [...STARTERS, 'meteor'], equipped: ['meteor', ...STARTERS.slice(0, 5)] })
  saved({ known: SPELLS.map((s) => s.id), equipped: SPELLS.map((s) => s.id), won: 1.5 })
  const all = loadProgress()
  expect([all.known.length, all.equipped.length, all.won]).toEqual([SPELLS.length, PAGES, 0])
  saved({
    known: 'meteor', equipped: {}, won: '9', hard: 'pip', xp: -5, points: [1, 2], spells: { meteor: 3, ember: 1.5, nonsense: 2, fireball: 1, ['__proto__']: 3 },
    ink: null, rating: 'high', winDay: 20261227, giftDay: '<b>', upgradeDay: 7, name: '<img src=x>',
  })
  expect(loadProgress()).toEqual(FRESH)
  expect(validName(loadProgress().name)).not.toBeNull()
  saved({ won: 999, hard: ['last', 'nowhere', 'pip', 'pip'], spells: { ember: 99, fireball: -3 }, rating: 1e9 })
  expect(loadProgress()).toEqual({ ...FRESH, won: BATTLES.length, hard: ['pip', 'last'], spells: { ember: 5 }, rating: MAX_RATING })
  saved({ won: 3, hard: ['pip-1', 'pip'] })
  expect(loadProgress().hard).toEqual(['pip-1'])
})

test('more points than the level gives are taken back, to be spent again', () => {
  const points = (xp: number, health: number, mana: number, guard: number) => {
    saved({ xp, points: { health, mana, guard } })
    return loadProgress().points
  }
  expect(points(xpFor(10), 4, 3, 2)).toEqual({ health: 4, mana: 3, guard: 2 })
  expect(points(xpFor(10), 4, 3, 3)).toEqual(FRESH.points)
  expect(points(xpFor(30), 11, 0, 0)).toEqual(FRESH.points)
  expect(points(xpFor(10), 4, -3, 2)).toEqual({ health: 4, mana: 0, guard: 2 })
})

test('a save from before the story keeps its pages, and its rivals become won battles', () => {
  const old = { known: [...STARTERS, 'wisp', 'meteor'], equipped: ['wisp', 'ember'] }
  saved({ ...old, beaten: 0 }, 1)
  expect(loadProgress()).toEqual({ ...FRESH, ...old })
  saved({ ...old, beaten: 2 }, 1)
  const two = loadProgress()
  expect(two).toMatchObject(old)
  expect(BATTLES[two.won - 1].id).toBe('marrow')
  const wins = BATTLES.slice(0, two.won).map((b) => earn({ mode: 'story', outcome: 'win', level: Math.max(...b.foes.map((f) => f.level)), hard: false }))
  expect([two.xp, two.ink]).toEqual([wins.reduce((n, w) => n + w.xp, 0), wins.reduce((n, w) => n + w.ink, 0)])
  for (const beaten of [8, 50]) {
    saved({ ...old, beaten }, 1)
    expect(BATTLES[loadProgress().won - 1].id).toBe('vesper')
  }
  expect(levelOf(loadProgress().xp)).toBeGreaterThan(15)
  saved({ ...old, beaten: '9' }, 1)
  expect(loadProgress().won).toBe(0)
  saveProgress(two)
  expect(loadProgress()).toEqual(two)
})

test('names are made up from many, short, and safe to show', () => {
  const names = new Set(Array.from({ length: 3000 }, newName))
  expect(names.size).toBeGreaterThan(1200)
  for (const name of names) {
    expect(name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
    expect(validName(name)).toBe(name)
  }
  for (const good of ['a', 'Player.One_2', 'x'.repeat(20)]) expect(validName(good)).toBe(good)
  for (const bad of ['', ' ', '._', 'x'.repeat(21), '<b>', 'a&b', 'a"b', 'a\nb', 'a\n', 'naïve', null, 7, ['a'], {}]) expect(validName(bad)).toBeNull()
})
