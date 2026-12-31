import { expect, test } from 'vitest'
import { cleanProgress, nextSpells, withLoan } from '../src/progress.ts'
import { BATTLES, STARTERS } from '../src/rules/ladder.ts'
import { SPELLS, spellOf } from '../src/rules/spells.ts'
import { STORY } from '../src/story.ts'
import { kindOf, kinds, prize, weakness } from '../src/ui/words.ts'

test('spells are named by what they do', () => {
  expect([kindOf(spellOf('ember')), kindOf(spellOf('stone-wall')), kindOf(spellOf('maelstrom'))]).toEqual(['Quick attack', 'Shield', 'Big curse'])
  expect(kinds(['ember', 'fireball', 'stone-wall', 'whirlwind'])).toBe('2 attacks, 1 shield, 1 curse')
  expect(kinds(['ember'])).toBe('1 attack')
})

test('nothing a player reads uses the old words', () => {
  const read = [...SPELLS.map((s) => s.text), ...BATTLES.map((b) => b.line), ...Object.values(STORY).flatMap(({ before, after }) => [...before, ...after].map((l) => l.text))]
  expect(read.filter((text) => /\b(hex(es)?|wards?|grand)\b/i.test(text))).toEqual([])
})

test('a set of six is told what it lacks', () => {
  expect(weakness(['fireball'])).toMatch(/breaks a curse/)
  expect(weakness(['ember'])).toMatch(/No shield/)
  expect(weakness(['ember', 'stone-wall'])).toBe('Room for 4 more.')
})

test('a battle says which new spells it brings', () => {
  const pip = BATTLES.find((b) => b.id === 'pip')!
  expect(prize(pip, STARTERS)).toBe('Stone Shot, Firestorm or Stone Wall')
  expect(prize(pip, ['stone-shot', 'firestorm'])).toBe('Stone Wall')
  expect(prize(pip, pip.pages)).toBe('')
})

test('the spells to borrow are the next ones to win, and never one already owned', () => {
  const fresh = cleanProgress(null)
  expect(nextSpells(fresh)).toEqual(['stone-shot', 'firestorm', 'stone-wall'])
  const later = { ...fresh, won: BATTLES.length, known: [...fresh.known, 'stone-shot'] }
  expect(nextSpells(later)).toEqual(['firestorm', 'stone-wall', 'healing-tide'])
  expect(nextSpells({ ...fresh, known: SPELLS.map((s) => s.id) })).toEqual([])
})

test('a borrowed spell stands in for one, and the player’s own six stay as they are', () => {
  const own = ['ember', 'fireball']
  expect(withLoan(own, { spell: 'meteor', slot: 0 })).toEqual(['ember', 'fireball', 'meteor']) // there is room
  const six = SPELLS.slice(0, 6).map((s) => s.id)
  expect(withLoan(six, { spell: 'meteor', slot: 0 })).toEqual(['meteor', ...six.slice(1)])
  expect(withLoan(own, null)).toBe(own)
  expect(withLoan(own, { spell: 'fireball', slot: 0 })).toEqual(own) // won and taken into the six since
  expect(own).toEqual(['ember', 'fireball'])
})
