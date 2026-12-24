import { expect, test } from 'vitest'
import { legalSpells, MAX_HEALTH, newDuel, resolve, type Cast, type DuelEvent, type DuelState, type MageState, type Side } from '../src/rules/duel.ts'
import { ELEMENTS, SPELLS, type Element } from '../src/rules/spells.ts'
import type { Tier } from '../src/rules/rune.ts'

const cast = (id: string, tier: Tier = 'steady'): Cast => ({ spell: SPELLS.find((s) => s.id === id)!, tier })
const mage = (over: Partial<MageState> = {}): MageState => ({ health: MAX_HEALTH, spent: [], burning: false, jinxed: false, ...over })
const duel = (a: Partial<MageState> = {}, b: Partial<MageState> = {}, turn = 1): DuelState => ({ turn, mages: [mage(a), mage(b)] })
const flip = (side: Side): Side => (side === 0 ? 1 : 0)
const mirrorEvent = (e: DuelEvent): DuelEvent => {
  if (e.type === 'reveal') return { ...e, casts: [e.casts[1], e.casts[0]], power: [e.power[1], e.power[0]] }
  if (e.type === 'clash') return { ...e, absorbed: [e.absorbed[1], e.absorbed[0]], worked: [e.worked[1], e.worked[0]] }
  if (e.type === 'outcome') return typeof e.outcome === 'number' ? { ...e, outcome: flip(e.outcome) } : e
  return { ...e, side: flip(e.side) }
}
const sorted = (events: DuelEvent[]) => events.map((e) => JSON.stringify(e, Object.keys(e).sort())).sort()

/** Resolves in both seat orders, checks they mirror, and returns the run with `a` in seat 0. */
function play(a: Cast, b: Cast, state = duel()) {
  const run = resolve(state, [a, b])
  const swapped = resolve({ turn: state.turn, mages: [state.mages[1], state.mages[0]] }, [b, a])
  expect(swapped.state.mages).toEqual([run.state.mages[1], run.state.mages[0]])
  expect(swapped.outcome).toBe(typeof run.outcome === 'number' ? flip(run.outcome) : run.outcome)
  expect(sorted(swapped.events.map(mirrorEvent))).toEqual(sorted(run.events))
  return { ...run, health: run.state.mages.map((m) => m.health), a: run.state.mages[0], b: run.state.mages[1] }
}

test('a new duel', () => {
  expect(newDuel()).toEqual(duel())
  expect(legalSpells(newDuel(), 0)).toEqual(SPELLS)
})

test('tiers scale power, floored', () => {
  expect(play(cast('firestorm', 'fizzle'), null).health).toEqual([100, 88])
  expect(play(cast('firestorm', 'perfect'), null).health).toEqual([100, 70])
  expect(play(cast('meteor', 'perfect'), null).health).toEqual([100, 58])
})

test('strike vs nothing', () => {
  expect(play(cast('firestorm'), null).health).toEqual([100, 76])
})

test('strike vs hex: strike lands in full, hex does nothing', () => {
  const r = play(cast('firestorm'), cast('quagmire'))
  expect(r.health).toEqual([100, 76])
  expect(r.a.jinxed).toBe(false)
})

test('strike vs strike', () => {
  expect(play(cast('firestorm'), cast('ice-lance')).health).toEqual([100, 86])
  expect(play(cast('sandblast'), cast('ice-lance')).health).toEqual([100, 100])
})

test('strike vs ward: absorbs, rest lands, half reflected', () => {
  const r = play(cast('meteor'), cast('magma-shell'))
  expect(r.health).toEqual([90, 86])
})

test('reflect returns all that was absorbed', () => {
  expect(play(cast('firestorm'), cast('stone-wall')).health).toEqual([84, 92])
  expect(play(cast('firestorm'), cast('obsidian-aegis')).health).toEqual([88, 100])
})

test('hex vs ward, nothing and hex: half power, ward does not stop it', () => {
  expect(play(cast('maelstrom'), cast('obsidian-aegis')).health).toEqual([100, 83])
  expect(play(cast('maelstrom'), null).health).toEqual([100, 83])
  expect(play(cast('maelstrom'), cast('steam-veil')).health).toEqual([90, 83])
})

test('ward vs ward or nothing: no damage', () => {
  expect(play(cast('stone-wall'), cast('magma-shell')).health).toEqual([100, 100])
  expect(play(cast('stone-wall'), null).health).toEqual([100, 100])
  expect(play(null, null).health).toEqual([100, 100])
})

test('burn from a strike needs damage; from a hex needs to land', () => {
  expect(play(cast('fireball'), null).b.burning).toBe(true)
  expect(play(cast('fireball'), cast('obsidian-aegis')).b.burning).toBe(false)
  expect(play(cast('steam-veil'), null).b.burning).toBe(true)
  expect(play(cast('steam-veil'), cast('firestorm')).b.burning).toBe(false)
})

test('magma shell burns only a striker it absorbed', () => {
  expect(play(cast('magma-shell'), cast('firestorm')).b.burning).toBe(true)
  for (const other of [null, cast('stone-wall'), cast('quagmire')]) expect(play(cast('magma-shell'), other).b.burning).toBe(false)
})

test('heal: unless slipped by a hex, capped, after damage, not when dead', () => {
  const hurt = duel({ health: 50 })
  expect(play(cast('healing-tide'), null, hurt).health[0]).toBe(58)
  expect(play(cast('healing-tide'), cast('quagmire'), hurt).health[0]).toBe(40)
  expect(play(cast('healing-tide'), cast('meteor'), hurt).health[0]).toBe(40)
  expect(play(cast('healing-tide'), null, duel({ health: 97 })).health[0]).toBe(100)
  expect(play(cast('healing-tide'), null).events.some((e) => e.type === 'heal')).toBe(false)
  expect(play(cast('healing-tide'), cast('meteor'), duel({ health: 18 })).health[0]).toBe(0)
})

test('jinx applies only if the spell worked', () => {
  expect(play(cast('ice-lance'), null).b.jinxed).toBe(true)
  expect(play(cast('ice-lance'), cast('obsidian-aegis')).b.jinxed).toBe(false)
  expect(play(cast('quagmire'), cast('stone-wall')).b.jinxed).toBe(true)
  expect(play(cast('quagmire'), cast('firestorm')).b.jinxed).toBe(false)
})

test('jinx cuts the next cast by a quarter and expires either way', () => {
  const jinxed = duel({ jinxed: true })
  const r = play(cast('firestorm', 'perfect'), null, jinxed)
  expect(r.health[1]).toBe(78) // floor(30 * 0.75) = 22
  expect(r.a.jinxed).toBe(false)
  expect(play(null, null, jinxed).a.jinxed).toBe(false)
  expect(play(cast('ice-lance'), null, duel({}, { jinxed: true })).b.jinxed).toBe(true)
})

test('elements used are spent for one turn only', () => {
  const r = play(cast('meteor'), cast('steam-veil'))
  expect(r.a.spent).toEqual(['fire', 'earth', 'air'])
  expect(legalSpells(r.state, 0).map((s) => s.id)).toEqual(['healing-tide'])
  expect(legalSpells(r.state, 1).every((s) => !s.weave.includes('fire') && !s.weave.includes('water'))).toBe(true)
  const next = play(null, null, r.state)
  expect(next.a.spent).toEqual([])
  expect(next.b.spent).toEqual([])
})

test('drain spends one more element, in ELEMENTS order, if the spell worked', () => {
  expect(play(cast('whirlwind'), null).b.spent).toEqual(['fire'])
  expect(play(cast('whirlwind'), cast('healing-tide')).b.spent).toEqual(['fire', 'water'])
  expect(play(cast('whirlwind'), cast('stone-wall')).b.spent).toEqual(['fire', 'earth'])
  expect(play(cast('sandblast'), null).b.spent).toEqual(['fire'])
  expect(play(cast('whirlwind'), cast('firestorm')).b.spent).toEqual(['fire', 'air'])
  expect(play(cast('sandblast'), cast('magma-shell')).b.spent).toEqual(['fire', 'earth'])
})

test('drain never takes the last ready element', () => {
  const r = play(cast('whirlwind'), cast('obsidian-aegis'))
  expect(r.b.spent).toEqual(['fire', 'water', 'earth'])
  expect(r.events.some((e) => e.type === 'drain')).toBe(false)
})

test('burn ticks once, at the end of the next turn', () => {
  const lit = play(cast('fireball'), null)
  expect(lit.health[1]).toBe(84)
  const tick = play(null, null, lit.state)
  expect(tick.health[1]).toBe(80)
  expect(tick.b.burning).toBe(false)
  expect(play(null, null, tick.state).health[1]).toBe(80)
})

test('a new burn refreshes, never stacks', () => {
  const r = play(cast('steam-veil'), null, duel({}, { burning: true }))
  expect(r.health[1]).toBe(86) // 10 from the veil, one tick of 4
  expect(r.b.burning).toBe(true)
  expect(play(null, null, r.state).health[1]).toBe(82)
})

test('turn 9 is unscaled; turn 10 scales cast and reflected damage and crumbles', () => {
  expect(play(cast('firestorm'), null, duel({}, {}, 9)).health).toEqual([100, 76])
  expect(play(cast('firestorm'), null, duel({}, {}, 10)).health).toEqual([98, 68])
  expect(play(cast('firestorm'), cast('stone-wall'), duel({}, {}, 11)).health).toEqual([72, 84]) // 16*1.5 + 4, 8*1.5 + 4
  expect(play(null, null, duel({ burning: true }, {}, 10)).health).toEqual([94, 98])
})

test('the crumble ends a duel of nothing but wards', () => {
  let state = newDuel()
  let outcome = null
  while (outcome === null && state.turn < 100) {
    const wards = ([0, 1] as const).map((side) => ({ spell: legalSpells(state, side).find((s) => s.type === 'ward')!, tier: 'perfect' as const }))
    ;({ state, outcome } = resolve(state, [wards[0], wards[1]]))
  }
  expect(outcome).toBe('draw')
  expect(state.mages.map((m) => m.health)).toEqual([0, 0])
})

test('wins and draws', () => {
  expect(play(cast('firestorm'), null, duel({}, { health: 10 })).outcome).toBe(0)
  expect(play(cast('maelstrom'), cast('maelstrom'), duel({ health: 5 }, { health: 5 })).outcome).toBe('draw')
  expect(play(cast('firestorm'), cast('stone-wall'), duel({ health: 16 }, { health: 8 })).outcome).toBe('draw')
  expect(play(cast('firestorm'), null).outcome).toBe(null)
})

test('events come in playing order', () => {
  const r = resolve(duel({ health: 50, burning: true }, { health: 9 }, 10), [cast('healing-tide'), cast('fireball')])
  expect(r.events.map((e) => (e.type === 'damage' ? e.source : e.type))).toEqual(['reveal', 'clash', 'reflect', 'heal', 'burn', 'crumble', 'outcome'])
  const all = resolve(duel({}, { burning: true }, 10), [cast('fireball'), cast('stone-wall')])
  expect(all.events.map((e) => (e.type === 'damage' ? e.source : e.type))).toEqual(['reveal', 'clash', 'reflect', 'burn', 'crumble', 'crumble'])
  expect(resolve(duel({ health: 50 }), [cast('healing-tide'), cast('whirlwind')]).events.map((e) => e.type)).toEqual(['reveal', 'clash', 'damage', 'drain'])
})

test('illegal casts and finished duels throw', () => {
  const spent = duel({ spent: ['fire'] })
  expect(() => resolve(spent, [cast('fireball'), null])).toThrow(/spent/)
  expect(() => resolve(duel(), [null, { spell: { ...SPELLS[0], id: 'nuke' }, tier: 'steady' }])).toThrow(/unknown spell/)
  expect(() => resolve(duel(), [{ spell: SPELLS[0], tier: 'godlike' as Tier }, null])).toThrow(/tier/)
  expect(() => resolve(duel(), [undefined as unknown as Cast, null])).toThrow(/unknown spell/)
  expect(() => resolve(duel(), [null] as unknown as [Cast, Cast])).toThrow(/two casts/)
  expect(() => resolve(duel({ health: 0 }), [null, null])).toThrow(/over/)
})

test('forged spell stats are ignored', () => {
  const forged: Cast = { spell: { ...SPELLS[0], power: 999, weave: ['water'] }, tier: 'steady' }
  expect(resolve(duel(), [forged, null]).state.mages[1].health).toBe(84)
  expect(() => resolve(duel({ spent: ['fire'] }), [forged, null])).toThrow(/spent/)
})

test('resolve does not mutate its input', () => {
  const state = duel({ spent: ['water'], burning: true, jinxed: true }, { health: 40 }, 12)
  const casts: [Cast, Cast] = [cast('sandblast'), cast('healing-tide')]
  const before = JSON.stringify([state, casts])
  resolve(state, casts)
  expect(JSON.stringify([state, casts])).toBe(before)
})

test('any two ready elements offer at least two spell types', () => {
  for (const x of ELEMENTS)
    for (const y of ELEMENTS) {
      if (x === y) continue
      const spent: Element[] = ELEMENTS.filter((e) => e !== x && e !== y)
      expect(new Set(legalSpells(duel({ spent }), 0).map((s) => s.type)).size).toBeGreaterThanOrEqual(2)
    }
})
