import { Object3D, PerspectiveCamera, Scene } from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { newDuel, resolve, type Cast, type DuelEvent, type DuelState } from '../src/rules/duel.ts'
import type { Tier } from '../src/rules/rune.ts'
import { SPELLS } from '../src/rules/spells.ts'
import { clock, tick, wait } from '../src/scene/clock.ts'
import { createDirector, type Charges } from '../src/scene/director.ts'
import type { Charge, Hud, Mage, Pose, Sound, Stage, Vfx } from '../src/types.ts'

vi.mock('../src/scene/vfx.ts', async () => {
  const { SPELLS } = await import('../src/rules/spells.ts')
  return { FLIGHT: Object.fromEntries(SPELLS.map((s, i) => [s.id, 0.45 + i * 0.05])) }
})
vi.stubGlobal('innerWidth', 1280)
vi.stubGlobal('innerHeight', 720)

/** Plays one turn against stand-ins and records what the player would see. */
async function show(state: DuelState, casts: [Cast, Cast]) {
  const seen: DuelEvent[] = []
  const open = new Set<string>()
  const poses: Pose[] = ['idle', 'idle']
  const quiet = (known: object) => new Proxy(known, { get: (on, key) => Reflect.get(on, key) ?? (() => {}) })

  const mages = [0, 1].map((side) => ({ root: new Object3D(), hand: new Object3D(), chest: new Object3D(), update() {}, pose: (p: Pose) => { poses[side] = p } })) as unknown as [Mage, Mage]
  const charges = casts.map((cast, side) => {
    if (!cast) return null
    open.add(`charge ${side}`)
    return { grow() {}, reveal() {}, cancel: () => { open.delete(`charge ${side}`) } }
  }) as Charges
  const use = (from: Charge | Object3D) => {
    if (from instanceof Object3D) return
    const name = `charge ${charges.indexOf(from)}`
    if (!open.delete(name)) throw new Error(`${name} was used twice`)
  }
  let wards = 0
  const vfx = quiet({
    strike: (from: Charge | Object3D) => { use(from); return wait(0.6) },
    hex: (from: Charge) => { use(from); return wait(0.9) },
    ward: (from: Charge) => {
      use(from)
      const name = `ward ${wards++}`
      open.add(name)
      return { face: new Object3D(), struck() {}, slipped() {}, drop: () => { open.delete(name) } }
    },
  }) as Vfx
  const play = createDirector({
    stage: quiet({ scene: new Scene(), camera: new PerspectiveCamera() }) as Stage,
    hud: quiet({ play: (event: DuelEvent) => seen.push(event) }) as Hud,
    sound: quiet({}) as Sound,
    vfx, mages,
  })

  const { events } = resolve(state, casts)
  let finished = false
  let failure: unknown = null
  play(events, charges).then(() => { finished = true }, (error) => { failure = error })
  let seconds = 0
  for (; !finished && !failure && seconds < 20; seconds += 0.05) {
    tick(0.05)
    for (let i = 0; i < 12; i++) await Promise.resolve()
  }
  if (failure) throw failure
  return { seconds, finished, seen, open: [...open], poses, events }
}

const CASTS: Cast[] = [null, ...SPELLS.flatMap((spell) => (['fizzle', 'perfect'] as Tier[]).map((tier) => ({ spell, tier })))]

test('every pairing plays to the end and shows each event once', { timeout: 60_000 }, async () => {
  for (const a of CASTS) {
    for (const b of CASTS) {
      const name = `${a?.tier} ${a?.spell.name} against ${b?.tier} ${b?.spell.name}`
      const turn = await show(newDuel(), [a, b])
      expect(turn.finished, name).toBe(true)
      expect(turn.seconds, name).toBeLessThan(9)
      expect(turn.open, name).toEqual([])
      expect(clock.scale, name).toBe(1)
      const expected = turn.events.filter((e) => 'side' in e)
      expect(new Set(turn.seen), name).toEqual(new Set(expected))
      expect(turn.seen.length, name).toBe(expected.length)
    }
  }
})

test('a beaten mage stays down', async () => {
  const state = newDuel()
  state.mages[1].health = 5
  const turn = await show(state, [{ spell: SPELLS.find((s) => s.id === 'fireball')!, tier: 'perfect' }, null])
  expect(turn.poses[1]).toBe('defeat')
})
