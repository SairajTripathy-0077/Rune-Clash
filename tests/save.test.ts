import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { STARTERS } from '../src/rules/ladder.ts'
import { SPELLS } from '../src/rules/spells.ts'
import { loadProgress, saveProgress } from '../src/save.ts'

const FRESH = { known: STARTERS, equipped: STARTERS, beaten: 0 }
let kept: string | null
const saved = (data: object) => (kept = JSON.stringify({ version: 1, ...data }))

beforeEach(() => {
  kept = null
  vi.stubGlobal('localStorage', { getItem: () => kept, setItem: (_: string, value: string) => (kept = value) })
})
afterEach(() => vi.unstubAllGlobals())

test('a new player has the starters, all equipped', () => expect(loadProgress()).toEqual(FRESH))

test('progress comes back as it was saved', () => {
  const progress = { known: [...STARTERS, 'meteor'], equipped: ['meteor', STARTERS[0]], beaten: 3 }
  saveProgress(progress)
  expect(loadProgress()).toEqual(progress)
})

test.each(['', '{', 'null', '7', '"x"', '[]', '{}', '{"version":99,"known":["meteor"]}'])('unreadable data %j starts fresh', (text) => {
  kept = text
  expect(loadProgress()).toEqual(FRESH)
})

test('blocked storage neither stops loading nor saving', () => {
  vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } })
  expect(loadProgress()).toEqual(FRESH)
  expect(() => saveProgress(loadProgress())).not.toThrow()
})

test('tampered data is reduced to what the rules allow', () => {
  saved({ known: ['meteor', 'meteor', 'nonsense', null, 5], equipped: ['wisp', 'meteor', 'meteor', 'nonsense', ...STARTERS], beaten: -2 })
  expect(loadProgress()).toEqual({ known: [...STARTERS, 'meteor'], equipped: ['meteor', ...STARTERS.slice(0, 5)], beaten: 0 })
  saved({ known: SPELLS.map((s) => s.id), equipped: SPELLS.map((s) => s.id), beaten: 1.5 })
  const all = loadProgress()
  expect([all.known.length, all.equipped.length, all.beaten]).toEqual([SPELLS.length, 6, 0])
  saved({ known: 'meteor', equipped: {}, beaten: '9' })
  expect(loadProgress()).toEqual(FRESH)
})
