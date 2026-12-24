import { expect, test } from 'vitest'
import { FULL, IDLE, newFight, PAGES, step, type Fight, type FightEvent, type Input } from '../src/rules/fight.ts'
import { RIVALS, STARTERS } from '../src/rules/ladder.ts'
import { createRival, EVEN, type Style } from '../src/rules/rival.ts'
import { SPELLS, spellOf } from '../src/rules/spells.ts'

/** The rival sits in seat 1, against a scripted player. */
function watch(style: Partial<Style>, seed: number, books: [string[], string[]], plan: Record<number, Partial<Input>>, ticks = 300, prepare?: (f: Fight) => void) {
  const fight = newFight(books), rival = createRival({ ...EVEN, ...style }, seed)
  prepare?.(fight)
  const inputs: Input[] = [IDLE], events: (FightEvent & { at: number })[] = []
  for (let t = 1; t <= ticks; t++) {
    inputs[t] = rival(fight, 1)
    for (const e of step(fight, [{ ...IDLE, ...plan[t] }, inputs[t]])) events.push({ ...e, at: t })
  }
  return { inputs, events, first: (type: FightEvent['type'], side: number) => events.find((e) => e.type === type && 'side' in e && e.side === side) }
}
const cast = (page = 0): Partial<Input> => ({ cast: { page, tier: 'steady' } })
const seeds = Array.from({ length: 60 }, (_, i) => i + 1)
/** Too poor to cast, so all it can do is defend. */
const broke = (f: Fight) => { f.fighters[1].mana = -100 * FULL }

test('the same seed plays the same duel, another seed another one', () => {
  const play = (seed: number) => JSON.stringify(watch({}, seed, [STARTERS, STARTERS], { 40: cast(2) }).inputs)
  expect(play(7)).toBe(play(7))
  expect(play(7)).not.toBe(play(8))
})

test('every cast follows a visible drawing, longer for bigger runes', () => {
  for (const [id, least] of [['ember', 18], ['fireball', 36], ['meteor', 63]] as const) {
    const { inputs } = watch({}, 3, [['ember'], [id]], {}, 900, (f) => { f.fighters[1].mana = FULL })
    const at = inputs.findIndex((i) => i.cast)
    expect(at).toBeGreaterThan(least)
    expect(inputs.slice(at - least, at).every((i) => i.drawing)).toBe(true)
  }
})

test('it needs a moment to see a strike coming', () => {
  for (const seed of seeds) {
    const { inputs } = watch({ react: 32, jumpy: 1, guard: 1, parry: 0 }, seed, [['fireball'], ['ember']], { 10: cast() }, 120, broke)
    expect(inputs.findIndex((i) => i.guard)).toBeGreaterThanOrEqual(10 + 24)
  }
})

test('it cannot see what a player could not: a rune waiting in line', () => {
  const run = (plan: Record<number, Partial<Input>>) => watch({}, 5, [['fireball', 'meteor'], STARTERS], plan, 38).inputs
  expect(run({ 10: cast(), 14: cast(1) })).toEqual(run({ 10: cast() }))
})

test('skill shows in throwing strikes back', () => {
  const returned = (style: Partial<Style>) => seeds.filter((seed) => watch(style, seed, [['fireball'], ['ember']], { 10: cast() }, 120, broke).first('parry', 1)).length / seeds.length
  expect(returned({ parry: 1, guard: 0, jumpy: 0, slop: 2 })).toBeGreaterThan(0.9)
  const clumsy = returned({ parry: 1, guard: 0, jumpy: 0, slop: 25 })
  expect(clumsy).toBeGreaterThan(0.1)
  expect(clumsy).toBeLessThan(0.6)
})

test('a jumpy rival falls for a feint', () => {
  const { first, inputs } = watch({ jumpy: 1 }, 4, [['firestorm'], ['ember']], { 10: cast(), 40: { guard: true } }, 70, broke)
  expect(first('drop', 0)?.at).toBe(40)
  expect(inputs[50].guard).toBe(true)
})

test('it answers a grand windup with a quick strike', () => {
  const stopped = seeds.filter((seed) => {
    const { first } = watch({ interrupt: 1, react: 12 }, seed, [['meteor'], ['frost-shard', 'firestorm']], { 10: cast() }, 110, (f) => { f.fighters[0].mana = FULL })
    return first('drop', 0)
  })
  expect(stopped.length / seeds.length).toBeGreaterThan(0.6)
})

test('it feints: a heavy rune dropped to raise the guard', () => {
  const { first } = watch({ feint: 1 }, 2, [['ember'], ['firestorm']], {}, 400)
  expect(first('drop', 1)).toMatchObject({ reason: 'guard' })
})

test('it is cheap to run, and hardly ever casts what it cannot afford', () => {
  let ticks = 0, refused = 0, spent = 0
  for (const rival of RIVALS) {
    const fight = newFight([STARTERS, rival.book]), player = createRival(EVEN, 1), foe = createRival(rival.style, 2)
    while (fight.outcome === null) {
      const a = player(fight, 0), from = performance.now(), b = foe(fight, 1)
      spent += performance.now() - from
      ticks++
      refused += step(fight, [a, b]).filter((e) => e.type === 'refused').length
    }
  }
  expect(spent / ticks).toBeLessThan(0.05)
  expect(refused).toBeLessThan(RIVALS.length * 2)
})

test('the ladder: real books, and a real choice after every win, whatever was taken before', () => {
  expect(RIVALS).toHaveLength(8)
  expect(new Set(RIVALS.map((r) => r.id)).size).toBe(8)
  for (const book of [STARTERS, ...RIVALS.map((r) => r.book)]) expect(() => newFight([book, book])).not.toThrow()
  expect(STARTERS).toHaveLength(PAGES)
  expect(STARTERS.map((id) => spellOf(id).type).sort()).toEqual(['hex', 'strike', 'strike', 'strike', 'strike', 'ward'])

  const climb = (place: number, owned: string[]): void => {
    const rival = RIVALS[place]
    if (!rival) return
    const fresh = rival.pages.filter((id) => !owned.includes(id))
    if (new Set(rival.pages).size !== 3 || fresh.length < 2) throw new Error(`${rival.name} leaves ${fresh} to someone with ${owned}`)
    for (const id of fresh) climb(place + 1, [...owned, id])
  }
  climb(0, STARTERS)
  for (const rival of RIVALS) for (const id of rival.pages) expect(rival.book).toContain(id)
  expect(new Set([...STARTERS, ...RIVALS.flatMap((r) => r.pages)]).size).toBe(SPELLS.length)
})
