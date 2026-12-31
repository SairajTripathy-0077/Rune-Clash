// The numbers the book shows for a spell's level are the ones a fight really uses.
import { expect, test } from 'vitest'
import { spellOf } from '../src/rules/spells.ts'
import { atLevel, freeToUpgrade, growthWaiting, upgradeText } from '../src/ui/grimoire.ts'
import type { Progress } from '../src/types.ts'

test('a level adds power and shortens the rest, for attacks, volleys and shields', () => {
  for (const id of ['ember', 'ember-volley', 'stone-wall']) {
    const s = spellOf(id)
    expect(atLevel(s, 1)).toEqual({ power: s.power, rest: s.rest })
    expect(atLevel(s, 5).power).toBeGreaterThan(s.power)
    expect(atLevel(s, 5).rest).toBeLessThan(s.rest)
  }
})

test('the sign shows only for points to spend or an upgrade within reach', () => {
  const p = { xp: 0, ink: 0, known: ['ember'], spells: {}, points: { health: 0, mana: 0, guard: 0 } } as unknown as Progress
  expect(growthWaiting(p)).toBe(false)
  expect(growthWaiting({ ...p, ink: 30 })).toBe(true)
  expect(growthWaiting({ ...p, xp: 40 })).toBe(true)
})

test('an improvement says what changes, or that only the wait gets shorter', () => {
  expect(upgradeText(spellOf('fireball'), 2)).toBe('11 to 12 damage')
  expect(upgradeText(spellOf('ember-volley'), 4)).toBe('3 × 5 to 3 × 6 damage')
  expect(upgradeText(spellOf('stone-wall'), 2)).toBe('stops 12 to 13 damage')
  expect(upgradeText(spellOf('ember'), 1)).toBe('ready again after 0.97 s instead of 1 s')
  expect(upgradeText(spellOf('ember'), 5)).toBeNull()
})

test('the free upgrade is for an owned spell below level 3', () => {
  const p = { known: ['ember', 'fireball'], spells: { fireball: 3 } } as unknown as Progress
  expect(freeToUpgrade(p, 'ember')).toBe(true)
  expect(freeToUpgrade({ ...p, spells: { ember: 2 } }, 'ember')).toBe(true)
  expect(freeToUpgrade(p, 'fireball')).toBe(false)
  expect(freeToUpgrade(p, 'meteor')).toBe(false)
})
