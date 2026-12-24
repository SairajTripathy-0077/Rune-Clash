// All spell effects behind one door: magic gathering in the hands lives here, the rest is composed.
import * as THREE from 'three/webgpu'
import type { Element } from '../rules/spells.ts'
import { PLAYER_X, RIVAL_X, type Charge, type Stage, type Vfx } from '../types.ts'
import { createCircle } from './circle.ts'
import { clock, damp } from './clock.ts'
import { createHexes } from './hexes.ts'
import { createParticles, DROP, FLAME, MAGIC, SHARD, SPARK, STAR, type Style } from './particles.ts'
import { createStatus } from './status.ts'
import { createStrikes, rand } from './strikes.ts'
import { createWards } from './wards.ts'

export { FLIGHT } from './strikes.ts'

const TAU = Math.PI * 2
type Kind = Element | 'veil'

// Each element gathers in its own way: sparks, drops, chips of stone, streaks of wind.
const drawn = { solid: 0.6, life: 0.6, drag: 4, pull: 42, grow: -1 }
const GATHER: Record<Kind, Style> = {
  fire: { ...drawn, shape: SPARK, color: MAGIC.fire, size: 0.045 },
  water: { ...drawn, shape: DROP, color: MAGIC.water, size: 0.075, solid: 1 },
  earth: { ...drawn, shape: SHARD, color: MAGIC.earth, size: 0.085, solid: 1, spin: 8 },
  air: { ...drawn, shape: SPARK, color: MAGIC.air, size: 0.035, drag: 3 },
  veil: { ...drawn, shape: STAR, color: MAGIC.veil, size: 0.08 },
}
const LICK: Style = { shape: FLAME, color: MAGIC.fire, solid: 1, size: 0.3, life: 0.34, drag: 1, rise: 2 }
const LICKS = Object.fromEntries(Object.entries(MAGIC).map(([kind, color]) => [kind, { ...LICK, color }])) as Record<Kind, Style>

/** One mage's hand. A new charge takes over the slot of the last one. */
interface Slot {
  source: THREE.Object3D | null
  /** The newest charge, so an old handle can't disturb it. */
  charge: Charge | null
  core: THREE.Vector3
  /** Towards the opponent: 1 or -1 along x. */
  way: number
  kinds: Kind[]
  light: THREE.Color
  circle: ReturnType<typeof createCircle>
  orbs: ReturnType<ReturnType<typeof createStrikes>['take']>[]
  wanted: number
  power: number
  pulse: number
  opened: number
  debt: { ember: number; lick: number }
}

export function createVfx(stage: Stage): Vfx {
  const particles = createParticles()
  const { emit } = particles
  const strikes = createStrikes(stage, particles)
  const wards = createWards(stage, particles), hexes = createHexes(stage, particles), status = createStatus(stage, particles)
  stage.scene.add(particles.object)

  const v = new THREE.Vector3()
  const slots: Slot[] = [PLAYER_X, RIVAL_X].map((x) => {
    const circle = createCircle(0.95)
    circle.wear(null)
    circle.open(1)
    circle.root.scale.setScalar(1e-4)
    circle.root.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2
    circle.root.traverse((o) => { o.frustumCulled = false })
    stage.scene.add(circle.root)
    return {
      source: null, charge: null, core: new THREE.Vector3(), way: x < 0 ? 1 : -1, kinds: ['veil'], light: new THREE.Color(), circle, orbs: [],
      wanted: 0, power: 0, pulse: 0, opened: 0, debt: { ember: 0, lick: 0 },
    }
  })
  // The circles are drawn invisibly small for a few frames, so their shaders are ready before the first cast.
  let warming = 4

  const due = (slot: Slot, key: keyof Slot['debt'], rate: number) => {
    slot.debt[key] += rate * clock.dt
    const whole = Math.floor(slot.debt[key])
    slot.debt[key] -= whole
    return whole
  }

  /** Where the strand of the kth element is on its way around the core. */
  const angleOf = (slot: Slot, k: number) => clock.time * 3.2 * slot.way + (k / slot.kinds.length) * TAU

  /** Magic on a shell around the core, already circling it. Every element keeps to its own arm of the spiral. */
  function gather(slot: Slot, distance: number) {
    const { core, way, kinds } = slot
    const k = Math.floor(Math.random() * kinds.length)
    const a = kinds.length > 1 ? angleOf(slot, k) - distance * 2.2 * way + rand(0.32) : Math.random() * TAU
    const y = Math.sin(a) * distance, z = Math.cos(a) * distance
    emit(GATHER[kinds[k]], core.x + rand(0.2), core.y + y, core.z + z, 0, z * 6.5 * way, -y * 6.5 * way, 0.8 + slot.power * 0.5, 0, core)
  }

  function weaveInto(slot: Slot, weave: Element[] | null, flourish: boolean) {
    slot.kinds = weave ? [...new Set(weave)] : ['veil']
    slot.light.setRGB(0, 0, 0)
    for (const kind of slot.kinds) slot.light.add(MAGIC[kind])
    slot.light.multiplyScalar(1 / slot.kinds.length)
    slot.circle.wear(weave, flourish)
    for (const orb of slot.orbs) orb.visible = false
    slot.orbs = slot.kinds.map((kind) => {
      const orb = strikes.take(strikes.orbs, MAGIC[kind])
      strikes.flame(orb, 0.01, 0.9, 0)
      return orb
    })
  }

  /** Let the magic go: the circle flares and unravels. */
  function release(charge: Charge) {
    const slot = slots.find((s) => s.charge === charge)
    if (!slot) return
    slot.source = slot.charge = null
  }

  function updateSlot(slot: Slot, flicker: number) {
    const { source, circle, core } = slot
    if (source) source.getWorldPosition(core)
    slot.power += ((source ? slot.wanted : 0) - slot.power) * damp(source ? 9 : 12)
    slot.pulse *= 1 - damp(7)
    const { power, pulse } = slot

    if (circle.root.visible) {
      slot.opened = source ? slot.opened + (0.55 + 0.45 * slot.wanted - slot.opened) * damp(5) : Math.max(0, slot.opened - clock.dt * 2.4)
      if (source) circle.root.position.copy(core).setX(core.x + slot.way * 0.3)
      circle.root.scale.setScalar(source ? 1 + pulse * 0.12 : 1 + (1 - slot.opened) * 0.35)
      circle.open(slot.opened)
      circle.update()
      if (!source && !slot.opened) circle.root.visible = false
    }

    if (!slot.orbs.length) return
    if (source) {
      for (let i = due(slot, 'ember', 26 + 34 * slot.kinds.length * power); i > 0; i--) gather(slot, 0.55 + Math.random() * 0.55)
      for (let i = due(slot, 'lick', 8 + 22 * power); i > 0; i--) {
        const orb = slot.orbs[Math.floor(Math.random() * slot.orbs.length)].position, a = Math.random() * TAU, d = 0.13 * power
        emit(LICKS[slot.kinds[Math.floor(Math.random() * slot.kinds.length)]], orb.x + Math.cos(a) * d, orb.y + rand(d), orb.z + Math.sin(a) * d, Math.cos(a) * 0.35, 0.8, Math.sin(a) * 0.35, 0.35 + power * 0.5)
      }
    }
    const several = slot.orbs.length > 1
    slot.orbs.forEach((orb, k) => {
      const a = angleOf(slot, k), away = several ? 0.09 + 0.15 * power : 0
      orb.position.set(core.x, core.y + Math.sin(a) * away, core.z + Math.cos(a) * away)
      // While gathering, the tongues lick upwards.
      orb.lookAt(v.copy(orb.position).setY(orb.position.y - 1))
      strikes.flame(orb, Math.max(1e-3, (0.04 + 0.19 * power) * (several ? 0.72 : 1) * (1 + flicker + pulse * 0.6)), 0.9, power * 0.25 - 0.1 + pulse * 0.3)
    })
    if (source || power > 0.05) stage.lightUp(core, slot.light, (power * 9 + pulse * 4 * power) * (1 + flicker))
    else {
      for (const orb of slot.orbs) orb.visible = false
      slot.orbs = []
    }
  }

  return {
    charge(at, weave) {
      at.getWorldPosition(v)
      const slot = slots[v.x < 0 ? 0 : 1]
      Object.assign(slot, { source: at, wanted: 0.25, power: 0 })
      slot.core.copy(v)
      slot.circle.root.visible = true
      weaveInto(slot, weave, false)
      const live = () => slot.charge === charge
      const charge: Charge = {
        grow(amount) {
          if (!live()) return
          slot.wanted = 0.25 + 0.75 * amount
          slot.pulse = 1
          for (let i = 0; i < 16; i++) gather(slot, 1.1)
          strikes.ring(slot.core, slot.circle.root.quaternion, slot.light, 1.1, 0.24, true)
        },
        reveal(shown) {
          if (!live()) return
          weaveInto(slot, shown, true)
          slot.pulse = 1
          strikes.ring(slot.circle.root.position, slot.circle.root.quaternion, slot.light, 1.9, 0.45)
          for (const kind of slot.kinds) strikes.spray({ ...GATHER[kind], pull: 0, life: 0.7 }, slot.core, 22, 2, 7, 0.4, 1.4)
        },
        cancel: () => release(charge),
      }
      slot.charge = charge
      return charge
    },

    strike(from, spell, to, tier) {
      if (!('grow' in from)) return strikes.strike(from.getWorldPosition(v), false, spell, to, tier)
      const slot = slots.find((s) => s.charge === from)
      if (!slot) throw new Error('strike: this charge was already used')
      strikes.ring(slot.circle.root.position, slot.circle.root.quaternion, slot.light, 1.6, 0.3)
      release(from)
      slot.power = 0
      return strikes.strike(slot.core, true, spell, to, tier)
    },
    ward(from, ...rest) {
      from.cancel()
      return wards.ward(from, ...rest)
    },
    hex(from, ...rest) {
      from.cancel()
      return hexes.hex(from, ...rest)
    },
    cue: status.cue,
    afflict: status.afflict,

    update() {
      strikes.update()
      if (warming > 0) {
        warming--
        if (!warming) for (const { circle, source } of slots) if (!source) circle.root.visible = false
      } else {
        const flicker = Math.sin(clock.time * 31) * 0.05 + Math.sin(clock.time * 47) * 0.05
        for (const slot of slots) updateSlot(slot, flicker)
      }
      wards.update()
      hexes.update()
      status.update()
      particles.update(stage.camera)
    },
  }
}
