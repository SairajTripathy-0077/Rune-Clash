import { expect, test } from 'vitest'
import { IDLE, newFight, step, type Fight, type FightEvent, type Input, type Side } from '../src/rules/fight.ts'
import { createLockstep, mirror, mirrorEvent, pack, unpack } from '../src/rules/lockstep.ts'
import { createRival, EVEN } from '../src/rules/rival.ts'
import { SPELLS } from '../src/rules/spells.ts'

const random = (seed: number) => () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646
const bookOf = (next: () => number) => SPELLS.map((s) => s.id).sort(() => next() - 0.5).slice(0, 6)

test('every input survives the trip as one number, and nothing else gets in', () => {
  for (const guard of [true, false]) for (const drawing of [true, false]) {
    expect(unpack(pack({ guard, drawing, cast: null }))).toEqual({ guard, drawing, cast: null })
    for (let page = 0; page < 6; page++) for (const tier of ['fizzle', 'steady', 'perfect'] as const) {
      const input: Input = { guard, drawing, cast: { page, tier } }
      expect(unpack(pack(input))).toEqual(input)
    }
  }
  for (const bad of [-1, 76, 1.5, NaN, Infinity, '3', null, undefined, {}, [1]]) expect(() => unpack(bad)).toThrow()
})

test('two computers on a slow, uneven line see the same duel, each from their own side', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const next = random(seed * 7919)
    const books: [string[], string[]] = [bookOf(next), bookOf(next)]
    const delay = 4 + (seed % 9)
    const sides = ([0, 1] as const).map((seat) => {
      const rival = createRival(EVEN, seed * 10 + seat)
      const seen: FightEvent[] = []
      const step = createLockstep(books, seat, delay)
      return { step, seen, read: () => rival(step.fight, 0), post: [] as { at: number; inputs: number[] }[], rate: 0.8 + next() * 0.7 }
    })
    let frames = 0
    for (; sides.some((s) => s.step.fight.outcome === null) && frames < 60_000; frames++) {
      for (const seat of [0, 1] as const) {
        const me = sides[seat], friend = sides[1 - seat]
        // In order, but late by up to a sixth of a second, and now and then one side freezes.
        while (friend.post.length && friend.post[0].at <= frames) me.step.receive(friend.post.shift()!.inputs)
        if (frames % 700 < 40 && seat === seed % 2) continue
        const inputs = me.step.advance(me.rate, me.read, (_, events) => me.seen.push(...structuredClone(events)))
        const last = me.post.at(-1)?.at ?? 0
        if (inputs.length) me.post.push({ at: Math.max(last, frames + 2 + Math.floor(next() * 8)), inputs })
      }
    }
    const [a, b] = sides
    expect(a.step.fight.outcome).not.toBeNull()
    expect(mirror(b.step.fight)).toEqual(a.step.fight)
    expect(b.seen.map(mirrorEvent)).toEqual(a.seen)
  }
})

test('without the friend the fight waits, and nonsense from the friend is refused', () => {
  const duel = createLockstep([['ember'], ['ember']], 0, 5)
  let ticks = 0
  duel.advance(100, () => IDLE, () => ticks++)
  expect(ticks).toBe(5)
  expect(duel.waiting).toBe(true)
  expect(() => duel.receive('1')).toThrow()
  expect(() => duel.receive(Array(31).fill(0))).toThrow()
  duel.receive([0, 99])
  expect(() => duel.advance(3, () => IDLE, () => {})).toThrow()
})

test('mirroring twice changes nothing', () => {
  const fight: Fight = newFight([['ember'], ['fireball']])
  const cast = (page: number): Input => ({ guard: false, drawing: false, cast: { page, tier: 'steady' } })
  for (let i = 0; i < 40; i++) step(fight, [cast(0), cast(0)] as [Input, Input])
  expect(mirror(mirror(fight))).toEqual(fight)
  expect(mirror(fight).shots.map((s) => s.side)).toEqual(fight.shots.map((s) => (1 - s.side) as Side))
})

test('two fights that no longer agree are stopped', () => {
  const books: [string[], string[]] = [['ember'], ['ember']]
  const a = createLockstep(books, 0, 4), b = createLockstep(books, 1, 4)
  const swap = () => {
    const sent = a.advance(1, () => IDLE, () => {})
    a.receive(b.advance(1, () => IDLE, () => {}))
    b.receive(sent)
  }
  for (let i = 0; i < 90; i++) swap()
  a.fight.fighters[0].health--
  expect(() => { for (let i = 0; i < 70; i++) swap() }).toThrow('differ')
})
