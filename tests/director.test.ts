import { Object3D, PerspectiveCamera, Scene } from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { newFight, step, type Input } from '../src/rules/fight.ts'
import { SPELLS } from '../src/rules/spells.ts'
import { clock, tick } from '../src/scene/clock.ts'
import { createDirector } from '../src/scene/director.ts'
import type { Bolt, Hud, Mage, Sound, Stage, Vfx, Ward } from '../src/types.ts'

vi.stubGlobal('innerWidth', 1280)
vi.stubGlobal('innerHeight', 720)
const quiet = <T,>(known: object = {}) => new Proxy(known, { get: (on, key) => Reflect.get(on, key) ?? (() => {}) }) as T

function theatre() {
  const flying = new Map<Bolt, Object3D>(), standing = new Set<Ward>(), poses = ['idle', 'idle'], up = [false, false]
  let turns = 0
  const mages = [0, 1].map((side) => ({ root: new Object3D(), hand: new Object3D(), chest: new Object3D(), update() {}, pose: (p: string) => { poses[side] = p } })) as unknown as [Mage, Mage]
  const vfx = quiet<Vfx>({
    charge: () => quiet(),
    guard: (mage: Mage) => quiet({ raise: () => { up[mages.indexOf(mage)] = true }, lower: () => { up[mages.indexOf(mage)] = false } }),
    launch(_from: Object3D, _spell: unknown, to: Object3D) {
      const bolt: Bolt = {
        object: new Object3D(),
        burst() { if (!flying.delete(bolt)) throw new Error('burst twice') },
        turn(next) { if (flying.get(bolt) === next) throw new Error('turned towards the same mage'); flying.set(bolt, next); turns++ },
      }
      flying.set(bolt, to)
      return bolt
    },
    ward() {
      const ward: Ward = { struck() { if (!standing.has(ward)) throw new Error('struck a fallen ward') }, end() { if (!standing.delete(ward)) throw new Error('ended twice') } }
      standing.add(ward)
      return ward
    },
  })
  const director = createDirector({ stage: quiet<Stage>({ scene: new Scene(), camera: new PerspectiveCamera() }), hud: quiet<Hud>(), sound: quiet<Sound>(), vfx, mages })
  return { director, flying, standing, poses, up, mages, turns: () => turns }
}

/** Repeatable, busy play: many guards, so that strikes are thrown back often. */
function player(seed: number) {
  let s = seed, guarding = 0
  const next = () => (s = (s * 48271) % 2147483647) / 2147483647
  return (): Input => {
    if (guarding > 0) guarding--
    else if (next() < 0.02) guarding = 8 + Math.floor(next() * 14)
    return { guard: guarding > 0, drawing: next() < 0.5, cast: next() < 0.05 ? { page: Math.floor(next() * 6), tier: 'steady' } : null }
  }
}

test('whatever happens in a fight, the stage shows exactly what is in the air and standing', () => {
  let turns = 0
  for (let seed = 1; seed <= 30; seed++) {
    const { director, flying, standing, up, mages, poses, turns: count } = theatre()
    const book = (n: number) => Array.from({ length: 6 }, (_, i) => SPELLS[(n * 7 + i * 3) % SPELLS.length].id)
    const fight = newFight([book(seed), book(seed + 4)])
    const [a, b] = [player(seed), player(seed + 900)]
    while (fight.outcome === null) {
      tick(1 / 60)
      director.show(fight, step(fight, [a(), b()]))
      director.update(fight, 0.5)
      const where = `seed ${seed}, tick ${fight.tick}`
      if (flying.size !== fight.shots.length) throw new Error(`${flying.size} bolts shown, ${fight.shots.length} in the air: ${where}`)
      for (const side of [0, 1] as const) {
        if ([...flying.values()].filter((to) => to === mages[side].chest).length !== fight.shots.filter((s) => s.side !== side).length) throw new Error(`a bolt flies the wrong way: ${where}`)
        if (up[side] !== (fight.fighters[side].raised !== null)) throw new Error(`guard shown wrongly: ${where}`)
      }
      if (standing.size !== fight.fighters.filter((f) => f.ward).length) throw new Error(`wards shown wrongly: ${where}`)
    }
    void director.finish(fight)
    fight.fighters.forEach((f, side) => { if (f.health === 0) expect(poses[side]).toBe('defeat') })
    clock.scale = 1
    director.clear()
    expect([flying.size, standing.size]).toEqual([0, 0])
    turns += count()
  }
  expect(turns).toBeGreaterThan(20)
})
