// All spell effects behind one door: magic gathering in the hands lives here, the rest is composed.
import * as THREE from 'three/webgpu'
import type { Element } from '../rules/spells.ts'
import type { Charge, Mage, Stage, Vfx } from '../types.ts'
import { createCircle, LAYER, VEIL, type Circle } from './circle.ts'
import { clock, damp } from './clock.ts'
import { createGuards } from './guard.ts'
import { createHexes } from './hexes.ts'
import { createParticles, DROP, FLAME, MAGIC, SHARD, SPARK, STAR, type Style } from './particles.ts'
import { createStatus } from './status.ts'
import { createStrikes, rand, type Strikes } from './strikes.ts'
import { createWards } from './wards.ts'

const TAU = Math.PI * 2
const RADIUS = 0.95
const { lerp, clamp } = THREE.MathUtils
type Kind = Element | 'veil'

// Each element gathers in its own way: sparks, drops, chips of stone, streaks of wind.
const drawn = { solid: 0.6, life: 0.5, drag: 4, pull: 42, grow: -1 }
const GATHER: Record<Kind, Style> = {
  fire: { ...drawn, shape: SPARK, color: MAGIC.fire, size: 0.045 },
  water: { ...drawn, shape: DROP, color: MAGIC.water, size: 0.075, solid: 1 },
  earth: { ...drawn, shape: SHARD, color: MAGIC.earth, size: 0.085, solid: 1, spin: 8 },
  air: { ...drawn, shape: SPARK, color: MAGIC.air, size: 0.035, drag: 3 },
  veil: { ...drawn, shape: STAR, color: MAGIC.veil, size: 0.08 },
}
const LICK: Style = { shape: FLAME, color: MAGIC.fire, solid: 1, size: 0.3, life: 0.3, drag: 1, rise: 2 }
const by = <T>(make: (kind: Kind) => T) => Object.fromEntries((Object.keys(MAGIC) as Kind[]).map((kind) => [kind, make(kind)])) as Record<Kind, T>
const LICKS = by((kind) => ({ ...LICK, color: MAGIC[kind] }))
/** During a windup they fade before they reach the middle, where the rune has to stay readable. */
const WOUND = by((kind) => ({ ...GATHER[kind], pull: 15, life: 0.34 }))
/** Let go: the same bits, thrown instead of drawn in. */
const THROWN = by((kind) => ({ ...GATHER[kind], pull: 0, life: 0.45 }))
const GOLD = new THREE.Color(1.15, 0.66, 0.08)
const SURGE: Style = { ...drawn, pull: 15, life: 0.34, shape: STAR, color: GOLD, size: 0.17 }
const SECRET: Kind[] = ['veil']
/** Weak devices get a share of the particles. */
const DENSITY: Record<string, number> = { low: 0.45, medium: 0.75, high: 1 }

const LEAVE = 0.26, BREAK = 0.38

/** One mage's hand. */
interface Slot {
  mage: Mage
  /** fading: the drawing stopped. leaving: the spell went off. broken: it was lost. */
  state: 'idle' | 'gather' | 'windup' | 'fading' | 'leaving' | 'broken'
  /** Seconds in this state, and how long a windup lasts. */
  age: number
  seconds: number
  surged: boolean
  core: THREE.Vector3
  /** Which way it circles, and faces: 1 or -1 along x. */
  way: number
  kinds: Kind[]
  light: THREE.Color
  circle: Circle
  orbs: ReturnType<Strikes['take']>[]
  wanted: number
  power: number
  opened: number
  flash: number
  spin: number
  ember: number
  lick: number
}

export function createVfx(stage: Stage): Vfx {
  const particles = createParticles()
  const { emit } = particles
  const strikes = createStrikes(stage, particles)
  const wards = createWards(stage, particles), hexes = createHexes(stage, particles), status = createStatus(stage, particles), guards = createGuards(stage, particles)
  stage.scene.add(particles.object)

  const v = new THREE.Vector3()
  // The circles are drawn invisibly small for a few frames, so their shaders are ready before the first cast.
  let warming = 4
  let nextLook = 0
  const slots: Slot[] = [0, 1].map((i) => {
    const circle = createCircle(RADIUS)
    // Both face the player, so that every rune reads the right way round, the player's own too.
    circle.mesh.rotation.y = -Math.PI / 2
    circle.mesh.scale.setScalar(1e-4)
    stage.scene.add(circle.mesh)
    return {
      mage: null as unknown as Mage, state: 'idle', age: 0, seconds: 1, surged: false, core: new THREE.Vector3(), way: i ? -1 : 1, kinds: SECRET, light: new THREE.Color(), circle,
      orbs: strikes.embers.slice(i * 3, i * 3 + 3), wanted: 0, power: 0, opened: 0, flash: 0, spin: 0, ember: 0, lick: 0,
    }
  })

  /** Where the strand of the kth element is on its way around the core. */
  const angleOf = (slot: Slot, k: number) => (clock.time * 3.2 + slot.spin * 0.6) * slot.way + (k / slot.kinds.length) * TAU

  /** Magic on a shell around the core, already circling it. Every element keeps to its own arm of the spiral. */
  function gather(slot: Slot, distance: number) {
    const { core, way, kinds } = slot
    const k = Math.floor(Math.random() * kinds.length)
    const a = kinds.length > 1 ? angleOf(slot, k) - distance * 2.2 * way + rand(0.32) : Math.random() * TAU
    const y = Math.sin(a) * distance, z = Math.cos(a) * distance
    emit(slot.surged && Math.random() < 0.4 ? SURGE : (kinds === SECRET ? GATHER : WOUND)[kinds[k]], core.x + rand(0.2), core.y + y, core.z + z, 0, z * 6.5 * way, -y * 6.5 * way, 0.8 + slot.power * 0.5, 0, core)
  }

  function enter(slot: Slot, state: Slot['state']) {
    slot.state = state
    slot.age = 0
  }

  function wear(slot: Slot, kinds: Kind[]) {
    slot.kinds = kinds
    slot.light.setRGB(0, 0, 0)
    for (const kind of kinds) slot.light.add(MAGIC[kind])
    slot.light.multiplyScalar(1 / kinds.length)
    slot.orbs.forEach((orb, k) => { orb.userData.color = MAGIC[kinds[k % kinds.length]] })
  }

  const paint = (slot: Slot, layer: number, color: THREE.Color, glow: number) => slot.circle.paints[layer].set(color.r, color.g, color.b, glow)

  function updateSlot(slot: Slot, flicker: number) {
    const { circle, core, way, kinds, state, surged } = slot
    if (state === 'idle') return
    slot.age += clock.dt
    const live = state === 'gather' || state === 'windup'
    if (live) slot.mage.hand.getWorldPosition(core)
    slot.flash *= 1 - damp(9)

    // w: how far the windup is. out: how far the end of it is.
    const w = state === 'windup' ? Math.min(1, slot.age / slot.seconds) : 0
    const out = state === 'leaving' ? slot.age / LEAVE : state === 'broken' ? slot.age / BREAK : state === 'fading' ? slot.age / 0.3 : 0
    if (out >= 1) {
      enter(slot, 'idle')
      slot.power = slot.opened = 0
      circle.mesh.visible = false
      for (const orb of slot.orbs) orb.visible = false
      return
    }
    const veiled = kinds === SECRET
    slot.power += ((live ? (veiled ? slot.wanted : 0.55 + 0.45 * w) : 0) - slot.power) * damp(live ? 11 : 14)
    if (live) slot.opened += ((veiled ? 0.45 + 0.55 * slot.wanted : 1) - slot.opened) * damp(veiled ? 6 : 20)
    slot.spin += clock.dt * (1 + 7 * w * w + (state === 'leaving' ? 10 : 0))
    const { power, opened, flash, spin } = slot
    const tight = w * w
    const fade = state === 'leaving' ? (1 - out) ** 2 : 1 - out

    // The circle starts wide and is drawn tight like a bowstring. It is smallest and brightest as the spell leaves.
    const size = (veiled ? 0.72 : lerp(1.12, 0.86, tight)) * (surged ? 1.2 : 1) * (state === 'leaving' ? 1 + 0.75 * (1 - (1 - out) ** 3) : 1)
    circle.mesh.visible = true
    circle.mesh.scale.setScalar(RADIUS * size)
    circle.mesh.position.copy(core)
    circle.mesh.position.x += way * 0.3
    if (state === 'broken') circle.mesh.position.y -= out * out * 0.5
    circle.crack.value = state === 'broken' ? 1 - (1 - out) ** 2 : 0
    const glow = ((veiled ? 0.75 + 0.35 * power : 0.95 + 0.55 * tight) + flash * 0.6) * fade
    const { shapes, paints } = circle
    const part = (i: number, from: number) => clamp((opened - from) / 0.55, 0, 1) * (state === 'leaving' && i !== LAYER.RUNE ? 1 - out : 1)
    const first = MAGIC[kinds[0]], second = MAGIC[kinds[1 % kinds.length]], third = MAGIC[kinds[2 % kinds.length]]
    shapes[LAYER.OUTER].set(spin * 0.22, 1, 0.08, part(LAYER.OUTER, 0))
    shapes[LAYER.SCRIPT].set(-spin * 0.34, 1, 0, part(LAYER.SCRIPT, 0.2))
    paint(slot, LAYER.OUTER, first, 1.35 * glow)
    paint(slot, LAYER.SCRIPT, second, 1.2 * glow)
    // The star of secrets makes room for the rune.
    const star = veiled ? 1 : Math.max(0, 1 - slot.age / 0.12) * (state === 'windup' ? 1 : 0)
    shapes[LAYER.FIGURE].set(spin * 0.16, 1 + (1 - star) * 0.25, -0.05, star * part(LAYER.FIGURE, 0.4))
    paint(slot, LAYER.FIGURE, third, 1.2 * glow * star)
    const pulse = 1 + 0.25 * flash + 0.06 * Math.sin(clock.time * 9) * w
    shapes[LAYER.RUNE].set(veiled ? Math.sin(clock.time * 1.3) * 0.05 : 0, veiled ? 0.44 * part(LAYER.RUNE, 0.45) : pulse, -0.12, 1)
    paint(slot, LAYER.RUNE, first, (veiled ? 1.1 : 1.45) * glow)
    // The hoop falls onto the circle and touches it exactly when the spell leaves.
    const closing = state === 'windup' ? 1 : 0
    shapes[LAYER.HOOP].set(0, 1 + 0.85 * (1 - w), 0.02, closing)
    paint(slot, LAYER.HOOP, surged ? GOLD : first, closing * (0.5 + 1.1 * w))
    const crowned = surged && !veiled ? opened : 0
    shapes[LAYER.CROWN].set(-spin * 0.5, 1.27 + 0.04 * Math.sin(clock.time * 12), 0.12, crowned)
    paint(slot, LAYER.CROWN, GOLD, crowned * 1.5 * glow)
    if (!crowned) paints[LAYER.CROWN].w = 0

    if (live) {
      slot.ember += clock.dt * (veiled ? 14 + 14 * power : 16 * kinds.length + (surged ? 30 : 0))
      for (; slot.ember >= 1; slot.ember--) gather(slot, (veiled ? 0.55 : 0.9) + Math.random() * 0.55)
      slot.lick += clock.dt * (veiled ? 16 : 10) * power
      for (; slot.lick >= 1; slot.lick--) {
        const k = Math.floor(Math.random() * kinds.length), { x, y, z } = slot.orbs[k].position, a = Math.random() * TAU, d = 0.1 * power
        emit(LICKS[kinds[k]], x + Math.cos(a) * d, y + rand(d), z + Math.sin(a) * d, Math.cos(a) * 0.35, 0.8, Math.sin(a) * 0.35, 0.26 + power * 0.2)
      }
    }
    // The elements ride around the rune, and spiral into the hand just before the spell leaves.
    const away = veiled ? 0 : 0.6 * RADIUS * size * Math.min(1, opened) * (1 - w ** 4)
    for (let k = 0; k < slot.orbs.length; k++) {
      const orb = slot.orbs[k], a = angleOf(slot, k)
      orb.visible = k < kinds.length && power > 0.03 && state !== 'leaving'
      if (!orb.visible) continue
      orb.position.set(core.x, core.y + Math.sin(a) * away, core.z + Math.cos(a) * away)
      // While gathering, the tongues lick upwards.
      orb.lookAt(v.copy(orb.position).setY(orb.position.y - 1))
      strikes.flame(orb, (0.03 + (veiled ? 0.15 : 0.1) * power) * (1 + flicker + flash * 0.5) * (surged ? 1.4 : 1), 0.9, power * 0.25 - 0.1 + flash * 0.3)
    }
    stage.lightUp(core, surged ? GOLD : slot.light, (power * (surged ? 11 : 8) + flash * 5) * (1 + flicker) * fade)
  }

  return {
    charge(mage) {
      mage.root.getWorldPosition(v)
      const slot = slots[v.x < 0 ? 0 : 1]
      slot.mage = mage
      const charge: Charge = {
        gather(amount) {
          slot.wanted = amount
          if (amount > 0) {
            if (slot.state === 'gather') return
            slot.power = slot.opened = slot.flash = 0
            slot.surged = false
            wear(slot, SECRET)
            slot.circle.show(VEIL)
            enter(slot, 'gather')
          } else if (slot.state === 'gather' || slot.state === 'windup') enter(slot, 'fading')
        },
        windup(spell, seconds, surged) {
          mage.hand.getWorldPosition(slot.core)
          slot.seconds = Math.max(seconds, 1e-3)
          slot.surged = surged
          slot.opened = Math.max(slot.opened, 0.5)
          slot.flash = 1
          wear(slot, [...new Set(spell.weave)])
          slot.circle.show(spell.id)
          enter(slot, 'windup')
          for (const kind of slot.kinds) strikes.spray(THROWN[kind], slot.core, 9, 2, 6, 0.4, 1.2)
          if (surged) for (const [size, delay] of [[2.6, 0], [2.1, 0.12]]) strikes.ring(slot.core, slot.circle.mesh.quaternion, GOLD, size, 0.4, true, delay)
        },
        release() {
          if (slot.state === 'idle') return
          enter(slot, 'leaving')
          slot.flash = 1
          strikes.ring(slot.circle.mesh.position, slot.circle.mesh.quaternion, slot.surged ? GOLD : slot.light, slot.surged ? 2 : 1.35, 0.26)
          for (const kind of slot.kinds) strikes.spray(THROWN[kind], slot.core, slot.surged ? 20 : 9, 2, 8, 0.6, 1.2)
        },
        fail() {
          if (slot.state !== 'gather' && slot.state !== 'windup') return
          enter(slot, 'broken')
          slot.flash = 0.5
          for (const kind of slot.kinds) strikes.spray(THROWN[kind], slot.core, 12, 1, 4.5, 0.8, 1.1, -0.5)
        },
      }
      return charge
    },

    launch: (from, spell, to, tier, seconds) => (spell.type === 'hex' ? hexes.launch(spell, to, tier, seconds) : strikes.launch(from, spell, to, tier, seconds)),
    guard: guards.guard,
    ward: wards.ward,
    cue: status.cue,
    afflict: status.afflict,

    update() {
      if ((nextLook -= clock.realDt) <= 0) {
        nextLook = 1
        particles.density = DENSITY[stage.stats().quality] ?? 1
      }
      strikes.update()
      if (warming > 0) {
        if (--warming === 0) for (const { circle } of slots) circle.mesh.visible = false
      } else {
        const flicker = Math.sin(clock.time * 31) * 0.05 + Math.sin(clock.time * 47) * 0.05
        for (const slot of slots) updateSlot(slot, flicker)
      }
      wards.update()
      hexes.update()
      guards.update()
      status.update()
      particles.update(stage.camera)
    },
  }
}
