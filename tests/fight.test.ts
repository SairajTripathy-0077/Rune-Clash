import { expect, test } from 'vitest'
import { CRUMBLE, FULL, IDLE, MAX_HEALTH, newFight, PARRY, step, type Fight, type FightEvent, type Input, type Side } from '../src/rules/fight.ts'
import { SPELLS, spellOf } from '../src/rules/spells.ts'

type Plan = Record<number, Partial<Input>>
const hold = (from: number, to: number, input: Partial<Input>): Plan => Object.fromEntries(Array.from({ length: to - from }, (_, i) => [from + i, input]))
const cast = (page = 0, tier: 'fizzle' | 'steady' | 'perfect' = 'steady') => ({ cast: { page, tier } })

function run(books: [string[], string[]], plans: [Plan, Plan], ticks = 400, prepare?: (f: Fight) => void) {
  const fight = newFight(books)
  for (const f of fight.fighters) f.mana = FULL
  prepare?.(fight)
  const log: (FightEvent & { at: number })[] = []
  for (let t = 1; t <= ticks; t++) for (const e of step(fight, [{ ...IDLE, ...plans[0][t] }, { ...IDLE, ...plans[1][t] }])) log.push({ ...structuredClone(e), at: t })
  const find = <T extends FightEvent['type']>(type: T, side?: Side) => log.filter((e) => e.type === type && (side === undefined || ('side' in e && e.side === side))) as (Extract<FightEvent, { type: T }> & { at: number })[]
  return { fight, log, find }
}
const arrival = (id: string) => 1 + spellOf(id).windup + spellOf(id).flight

test('a spell shows itself, flies, and lands when it said it would', () => {
  const { find, fight } = run([['fireball'], ['ember']], [{ 1: cast() }, {}])
  expect(find('windup')[0].at).toBe(1)
  expect(find('hit', 1)[0].at).toBe(arrival('fireball'))
  expect(find('damage', 1)[0].amount).toBe(spellOf('fireball').power)
  expect(find('damage', 1).filter((e) => e.source === 'burn')).toHaveLength(5)
  expect(fight.fighters[0].health).toBe(MAX_HEALTH)
})

test('drawing well hits harder', () => {
  const hit = (tier: 'fizzle' | 'steady' | 'perfect') => run([['firestorm'], ['ember']], [{ 1: cast(0, tier) }, {}]).find('damage', 1)[0].amount
  expect([hit('fizzle'), hit('steady'), hit('perfect')]).toEqual([7, 15, 18])
})

test('a held guard softens a strike and wears down', () => {
  const lands = arrival('firestorm')
  const { find, fight } = run([['firestorm'], ['ember']], [{ 1: cast() }, hold(lands - 60, lands + 1, { guard: true })], lands)
  expect(find('guarded', 1)[0].broken).toBe(false)
  expect(find('damage', 1)[0]).toMatchObject({ amount: 3, source: 'chip' })
  expect(fight.fighters[1].guard).toBeLessThan(FULL * 0.5)
})

test('a last-moment guard throws the strike back, and it can be thrown back again, for less time', () => {
  const lands = arrival('fireball')
  const first = run([['fireball'], ['ember']], [{ 1: cast() }, hold(lands - PARRY + 1, lands + 2, { guard: true })])
  expect(first.find('parry', 1)[0].back).toBe(true)
  expect(first.find('hit', 0)).toHaveLength(1)
  expect(first.find('damage', 1)).toHaveLength(0)

  const back = first.find('hit', 0)[0].at
  const rally = (early: number) => run([['fireball'], ['ember']], [{ 1: cast(), ...hold(back - early, back + 1, { guard: true }) }, hold(lands - 3, lands + 2, { guard: true })])
  expect(rally(PARRY - 2).find('hit', 1)).toHaveLength(1)
  expect(rally(PARRY - 1).find('guarded', 0)).toHaveLength(1)
})

test('mashing the guard does not work: it needs a moment before it rises again', () => {
  const mash: Plan = {}
  for (let t = 1; t < 200; t += 4) Object.assign(mash, hold(t, t + 2, { guard: true }))
  const ups = run([['fireball'], ['ember']], [{}, mash], 200).find('guard', 1).filter((e) => e.up)
  expect(ups.length).toBeLessThan(12)
})

test('a grand strike breaks a held guard, but a last-moment guard still stops it', () => {
  const lands = arrival('meteor')
  const held = run([['meteor'], ['ember']], [{ 1: cast() }, { ...hold(lands - 40, lands + 1, { guard: true }), [lands + 5]: cast() }])
  expect(held.find('guarded', 1)[0].broken).toBe(true)
  expect(held.find('refused', 1)[0].reason).toBe('staggered')
  const timed = run([['meteor'], ['ember']], [{ 1: cast() }, hold(lands - 3, lands + 1, { guard: true })])
  expect(timed.find('parry', 1)[0].back).toBe(false)
  expect(timed.find('damage')).toHaveLength(0)
})

test('hexes slip past guards and wards, but not past the Aegis', () => {
  const lands = arrival('whirlwind')
  expect(run([['whirlwind'], ['ember']], [{ 1: cast() }, hold(lands - 3, lands + 1, { guard: true })]).find('hit', 1)).toHaveLength(1)
  expect(run([['whirlwind'], ['magma-shell']], [{ 1: cast() }, { 1: cast() }]).find('hit', 1)).toHaveLength(1)
  expect(run([['whirlwind'], ['obsidian-aegis']], [{ 1: cast() }, { 1: cast() }]).find('hit', 1)).toHaveLength(0)
})

test('a strike knocks a hex or a grand spell out of the hand, but not an ordinary strike', () => {
  const against = (id: string) => run([['frost-shard'], [id]], [{ 1: cast() }, { 1: cast() }])
  expect(against('whirlwind').find('drop', 1)[0].reason).toBe('hit')
  expect(against('meteor').find('launch', 1)).toHaveLength(0)
  expect(against('firestorm').find('drop')).toHaveLength(0)
})

test('strikes that meet collide, and the stronger flies on weaker', () => {
  const { find } = run([['firestorm'], ['ember']], [{ 1: cast() }, { 34: cast() }])
  expect(find('clash')[0].winner).toBe(find('launch', 0)[0].shot.id)
  expect(find('hit', 1)[0].shot.power).toBe(15 - 2)
  expect(find('hit', 0)).toHaveLength(0)
  expect(run([['ember'], ['ember']], [{ 1: cast() }, { 1: cast() }]).find('clash')[0].winner).toBeNull()
})

test('wards: the wall returns, the shell burns, the tide heals, and each runs out', () => {
  const wall = run([['ember'], ['stone-wall']], [{ 20: cast() }, { 1: cast() }])
  expect(wall.find('absorb', 1)[0].back).toBe(true)
  expect(wall.find('hit', 0)).toHaveLength(1)
  const shell = run([['ember'], ['magma-shell']], [{ 20: cast() }, { 1: cast() }])
  expect(shell.find('status', 0)[0].status).toBe('burn')
  const tide = run([['ember'], ['healing-tide']], [{}, { 1: cast() }], 400, (f) => { f.fighters[1].health = 50 })
  expect(tide.fight.fighters[1].health).toBe(62)
  expect(tide.find('wardEnd', 1)[0]).toMatchObject({ broken: false })
})

test('raising the guard drops the spell, for half its mana', () => {
  const { find, fight } = run([['meteor'], ['ember']], [{ 1: cast(), 30: { guard: true } }, {}], 30, (f) => { f.fighters[0].mana = 60 * 60 })
  expect(find('drop', 0)[0].reason).toBe('guard')
  expect(fight.fighters[0].mana).toBeLessThan(60 * 60 - 20 * 60 + 40 * 11)
})

test('no mana, a resting page: refused, and a rune finished early waits its turn', () => {
  const poor = run([['fireball'], ['ember']], [{ 1: cast() }, {}], 5, (f) => { f.fighters[0].mana = 0 })
  expect(poor.find('refused', 0)[0].reason).toBe('mana')
  const again = run([['fireball'], ['ember']], [{ 1: cast(), 60: cast() }, {}])
  expect(again.find('refused', 0)[0].reason).toBe('rest')
  const chain = run([['fireball', 'ember'], ['ember']], [{ 1: cast(0), 5: cast(1) }, {}])
  expect(chain.find('windup', 0).map((e) => e.at)).toEqual([1, 1 + spellOf('fireball').windup])
})

test('full focus surges the next big spell', () => {
  const { find } = run([['ember', 'firestorm'], ['ember']], [{ 1: cast(0), 60: cast(1) }, {}], 400, (f) => { f.fighters[0].focus = FULL })
  expect(find('windup', 0).map((e) => e.surged)).toEqual([false, true])
  expect(find('hit', 1)[1].shot.power).toBe(22)
})

test('nonsense from the other computer is ignored', () => {
  const bad = [{ page: 'length', tier: 'steady' }, { page: 9, tier: 'steady' }, { page: 0, tier: 'godlike' }, { page: -1, tier: 'steady' }, { page: 0.5, tier: 'steady' }] as unknown as Input['cast'][]
  for (const c of bad) expect(run([['ember'], ['ember']], [{ 1: { cast: c } }, {}], 60).find('windup')).toHaveLength(0)
  expect(() => newFight([['ember', 'ember'], ['ember']])).toThrow()
  expect(() => newFight([['nope'], ['ember']])).toThrow()
})

test('an idle duel still ends', () => {
  const { fight } = run([['ember'], ['ember']], [{}, {}], CRUMBLE + 60 * 60)
  expect(fight.outcome).toBe('draw')
})

/** Small repeatable stream of random player input. */
function player(seed: number) {
  let s = seed
  const next = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648
  let guarding = 0
  return (): Input => {
    if (guarding > 0) guarding--
    else if (next() < 0.012) guarding = 5 + Math.floor(next() * 40)
    return { guard: guarding > 0, drawing: next() < 0.5, cast: next() < 0.03 ? { page: Math.floor(next() * 6), tier: (['fizzle', 'steady', 'perfect'] as const)[Math.floor(next() * 3)] } : null }
  }
}
const book = (n: number) => Array.from({ length: 6 }, (_, i) => SPELLS[(n * 7 + i * 3) % SPELLS.length].id)

test('two computers that exchange only inputs see the same fight, and neither seat has an edge', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const books: [string[], string[]] = [book(seed), book(seed + 5)]
    const here = newFight(books), there = newFight(books), swapped = newFight([books[1], books[0]])
    const [a, b] = [player(seed), player(seed * 31)]
    for (let t = 0; t < 9000 && here.outcome === null; t++) {
      const inputs: [Input, Input] = [a(), b()]
      step(here, inputs)
      step(there, JSON.parse(JSON.stringify(inputs)))
      step(swapped, [inputs[1], inputs[0]])
      if (here.fighters.some((f) => [f.health, f.mana, f.guard, f.focus].some((n) => !Number.isInteger(n) || n < 0))) throw new Error(`bad number, seed ${seed}`)
    }
    expect(JSON.stringify(there)).toBe(JSON.stringify(here))
    expect(here.outcome).not.toBeNull()
    expect(swapped.outcome).toBe(here.outcome === 'draw' ? 'draw' : here.outcome === 0 ? 1 : 0)
    expect(swapped.fighters.map((f) => f.health)).toEqual(here.fighters.map((f) => f.health).reverse())
  }
})
