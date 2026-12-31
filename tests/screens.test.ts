import { expect, test } from 'vitest'
import { BATTLES } from '../src/rules/ladder.ts'
import { advice, usesLine, winLine } from '../src/ui/screens.ts'

const battle = (id: string) => BATTLES.find((b) => b.id === id)!

test('before a battle: what a win brings', () => {
  expect(winLine(battle('pip'), false, [])).toBe('You win: a new spell, Stone Shot, Firestorm or Stone Wall')
  expect(winLine(battle('pip'), false, ['stone-shot', 'firestorm', 'stone-wall'])).toMatch(/^You win: \d+ ink and \d+ experience$/)
})

test('before a battle: what the rivals use, also two of them or a copy of the player', () => {
  expect(usesLine(battle('pip'))).toMatch(/^Uses \d+ attacks?/)
  const [foe] = battle('pip').foes
  expect(usesLine({ ...battle('pip'), foes: [foe, foe] })).toMatch(/^Between them: \d+ attacks/)
  expect(usesLine({ ...battle('pip'), foes: [{ ...foe, book: null }] })).toBe('Uses your own spells')
})

test('after a duel: advice for a loss, and after a win only what is new', () => {
  const facts = { seconds: 60, parries: 1, perfects: 1 }
  expect(advice('lose', { ...facts, parries: 0 })).toContain('Block just as')
  expect(advice('draw', facts)).toContain('curse')
  expect(advice('win', { ...facts, perfects: 0 })).toContain('clean')
  expect(advice('win', facts)).toBe('')
})
