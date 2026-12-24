// What happens to a mage: one-shot cues (heal, burn, jinx, drain, crumble, focus) and what lingers (burning, jinxed, focused).
import * as THREE from 'three/webgpu'
import { atan, attribute, float, fract, mix, select, uniform, uv, varying, vec2, vec3 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clock, damp } from './clock.ts'
import { DROP, edge, FLAME, SHARD, SMOKE, SPARK, STAR, type Particles, type Style } from './particles.ts'
import type { Mage, Stage, Vfx } from '../types.ts'

const TAU = Math.PI * 2
const rgb = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
const fire = rgb(0.98, 0.25, 0.008), water = rgb(0.04, 0.42, 1), pale = rgb(0.45, 0.75, 1.1)
const violet = rgb(0.32, 0.1, 0.95), rock = new THREE.Color(0x7d6a58), dust = new THREE.Color(0x9a8674), ash = rgb(0.05, 0.035, 0.09), gold = rgb(1, 0.55, 0.08)

const DROPS: Style = { shape: DROP, color: water, solid: 0.6, size: 0.15, life: 0.6, drag: 1, rise: 1.6 }
const MOTES: Style = { shape: STAR, color: pale, solid: 0.3, size: 0.2, life: 0.6, drag: 2, rise: 0.8, grow: -1 }
const FLARE: Style = { shape: FLAME, color: fire, solid: 1, size: 0.46, life: 0.42, drag: 2, rise: 4, grow: -0.4 }
const LICK: Style = { shape: FLAME, color: fire, solid: 1, size: 0.4, life: 0.45, drag: 1, rise: 2.4, grow: -0.4 }
const EMBER: Style = { shape: SPARK, color: fire, solid: 0.4, size: 0.12, life: 0.9, drag: 1.5, rise: 1.1, grow: -0.8 }
const HEX: Style = { shape: SPARK, color: violet, solid: 0.6, size: 0.08, life: 0.45, drag: 4, rise: -3, grow: -0.8 }
const CHUNK: Style = { shape: SHARD, color: rock, solid: 1, size: 0.27, life: 0.95, rise: -13, spin: 6 }
const GRIT: Style = { shape: SHARD, color: rock, solid: 1, size: 0.075, life: 0.7, rise: -11, spin: 9 }
const DUST: Style = { shape: SMOKE, color: dust, solid: 0.85, size: 0.44, life: 0.85, drag: 3.5, rise: 0.5, grow: 0.9, spin: 1 }
const SNUFF: Style = { shape: SMOKE, color: ash, solid: 0.9, size: 0.4, life: 0.6, drag: 3, rise: 0.7, grow: 0.7, spin: 1.5 }

/** Stolen mana, in the blue of the mana bar. */
const MANA: Style = { shape: STAR, color: water, solid: 0.75, size: 0.2, life: 0.46, spin: 4 }
const GLINT: Style = { shape: STAR, color: gold, solid: 0.5, size: 0.16, life: 0.8, drag: 1.5, rise: 0.8, grow: -0.6 }

const HEAL = 0.9, BURN = 0.8, JINX = 1, FOCUS = 0.7
const OFF = 99

/**
 * One draw call per mage: an open band that climbs the body (part 1) and the spiral eye above the head (part 0).
 * Both are placed in world space by uniforms.
 */
function createSigil() {
  const at = uniform(new THREE.Vector3()), size = uniform(1e-4), turn = uniform(0), crack = uniform(0), flash = uniform(0)
  const ringAt = uniform(new THREE.Vector3()), ringSize = uniform(1e-4), ringFade = uniform(0), ringTint = uniform(new THREE.Vector3())
  const right = uniform(new THREE.Vector3(1, 0, 0)), up = uniform(new THREE.Vector3(0, 1, 0))

  const tag = (geometry: THREE.BufferGeometry, part: number) =>
    geometry.setAttribute('part', new THREE.Float32BufferAttribute(new Array(geometry.attributes.position.count).fill(part), 1))
  const geometry = mergeGeometries([tag(new THREE.PlaneGeometry(2, 2), 0), tag(new THREE.CylinderGeometry(1, 1, 1, 40, 1, true), 1)])

  const local = attribute<'vec3'>('position', 'vec3')
  const isRing = attribute<'float'>('part', 'float').greaterThan(0.5)
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
  material.forceSinglePass = true
  material.positionNode = select(isRing,
    ringAt.add(local.mul(vec3(ringSize, 0.3, ringSize))),
    at.add(right.mul(local.x).add(up.mul(local.y)).mul(size)))

  // The eye, in halves that slide apart along a jagged crack.
  const p = uv().mul(2).sub(1)
  const zig = (y: THREE.Node<'float'>) => fract(y.mul(2.3)).sub(0.5).abs().mul(0.44).sub(0.11).add(y.mul(0.16))
  const half = p.x.greaterThan(zig(p.y)).select(float(1), float(-1))
  const q = p.sub(vec2(0.09, 0.07).mul(half).mul(crack))
  const kept = edge(q.x.sub(zig(q.y)).mul(half).add(crack.equal(0).select(float(1), float(-0.015))))
  const r = q.length()
  const angle = atan(q.y, q.x).div(TAU)
  const lids = float(0.52).mul(float(1).sub(q.x.mul(q.x).div(0.5))).sub(q.y.abs())
  const eye = lids.min(float(0.72).sub(q.x.abs()))
  // Three broken arcs turning around it.
  const arcs = float(0.065).sub(r.sub(0.84).abs()).min(float(0.34).sub(fract(angle.mul(3).add(turn)).sub(0.5).abs()).mul(0.3))
  const shape = eye.max(arcs)
  const spiral = fract(angle.add(r.mul(3.4)).sub(turn.mul(2))).sub(0.5).abs()
  const iris = edge(float(0.34).sub(r)).mul(edge(float(0.24).sub(spiral)).max(edge(float(0.075).sub(r))))
  const BRIGHT = vec3(0.72, 0.42, 1.7), BODY = vec3(0.36, 0.13, 0.95), INK = vec3(0.012, 0.006, 0.05)
  const lidLine = edge(float(0.13).sub(eye)).mul(edge(eye))
  const inside = mix(mix(INK, BODY, lidLine), BRIGHT, iris)
  const paint = mix(mix(INK, BODY, edge(arcs)), inside, edge(eye))
  const sigil = mix(paint, vec3(1.7, 1.3, 2.4), flash.mul(edge(shape)))
  const sigilAlpha = edge(shape.add(0.075)).mul(kept)

  // The band: a hard bright lip with a soft wake below it.
  const h = uv().y
  const wave = fract(uv().x.mul(6).add(ringAt.y.mul(1.7))).sub(0.5).abs().mul(0.16)
  const lip = edge(h.add(wave).sub(0.82)).mul(edge(float(0.97).sub(h.add(wave))))
  const wake = h.add(wave).min(1).pow(3).mul(0.4).mul(edge(float(0.9).sub(h.add(wave))))

  const ringPart = varying(attribute<'float'>('part', 'float')).greaterThan(0.5)
  material.colorNode = select(ringPart, mix(ringTint, ringTint.add(0.9), lip), sigil)
  material.opacityNode = select(ringPart, lip.mul(0.9).add(wake).mul(ringFade), sigilAlpha)

  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 11
  return { mesh, at, size, turn, crack, flash, ringAt, ringSize, ringFade, ringTint, right, up }
}

export function createStatus(stage: Stage, particles: Particles): { cue: Vfx['cue']; afflict: Vfx['afflict']; update(): void } {
  const { emit } = particles
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const slots = [0, 1].map(() => ({
    mage: null as Mage | null,
    ...createSigil(),
    heal: OFF, burn: OFF, jinx: OFF, quake: OFF, focus: OFF,
    burning: false, jinxed: false, focused: false, shown: 0, nextLick: 0,
    debt: { drop: 0, mote: 0, flare: 0, ember: 0, glint: 0 },
  }))
  type Slot = (typeof slots)[number]
  stage.scene.add(...slots.map((s) => s.mesh))
  // Drawn invisibly small for a few frames, so the shader is ready before the first cue.
  let warming = 4

  const chest = new THREE.Vector3(), root = new THREE.Vector3(), v = new THREE.Vector3()
  const BLUE = new THREE.Color(0x3aa8ff), ORANGE = new THREE.Color(0xff7a26), VIOLET = new THREE.Color(0x9a5cff), GOLD = new THREE.Color(0xffc24a)
  const rand = (spread: number) => (Math.random() - 0.5) * 2 * spread

  const slotFor = (mage: Mage) => {
    const slot = slots.find((s) => s.mage === mage) ?? slots.find((s) => !s.mage?.root.parent) ?? slots[0]
    if (slot.mage !== mage) Object.assign(slot, { mage, heal: OFF, burn: OFF, jinx: OFF, quake: OFF, focus: OFF, burning: false, jinxed: false, focused: false, shown: 0 })
    return slot
  }
  const locate = (mage: Mage) => {
    mage.chest.getWorldPosition(chest)
    mage.root.getWorldPosition(root)
  }
  const due = (slot: Slot, key: keyof Slot['debt'], rate: number) => {
    slot.debt[key] += rate * clock.dt
    const whole = Math.floor(slot.debt[key])
    slot.debt[key] -= whole
    return whole
  }
  /** Emit from a random point on a cylinder around the mage, drifting outwards. */
  const around = (style: Style, radius: number, low: number, high: number, vy: number, scale = 1, out = 0.15) => {
    const a = Math.random() * TAU, x = Math.cos(a), z = Math.sin(a)
    emit(style, chest.x + x * radius, root.y + low + Math.random() * (high - low), chest.z + z * radius, x * out, vy, z * out, scale)
  }

  function drain(mage: Mage) {
    // Out through the front of the chest, to a point where it gathers and dies.
    mage.root.getWorldDirection(v)
    const tx = chest.x + v.x * 0.95, ty = chest.y + 0.75, tz = chest.z + v.z * 0.95
    for (let i = 0; i < 22; i++) {
      const x = chest.x + v.x * 0.25 + rand(0.16), y = chest.y + rand(0.2), z = chest.z + v.z * 0.25 + rand(0.16)
      const bow = rand(1.3), lift = rand(1.1), t = MANA.life
      emit(MANA, x, y, z, (tx - x) / t - v.z * bow, (ty - y) / t + lift, (tz - z) / t + v.x * bow, 1, i * 0.016)
    }
    for (let i = 0; i < 7; i++) emit(SNUFF, tx + rand(0.15), ty + rand(0.15), tz + rand(0.15), rand(0.6), rand(0.4), rand(0.6), 1, 0.5 + i * 0.025)
  }

  function crumble() {
    for (let i = 0; i < 9; i++) {
      // The first few fall close, the rest scatter around the feet.
      const a = (i / 9) * TAU + rand(0.3), d = 0.25 + Math.random() * 0.6
      emit(CHUNK, chest.x + Math.cos(a) * d, root.y + 2.7 + rand(0.4), chest.z + Math.sin(a) * d, rand(0.4), -1.5, rand(0.4), i < 3 ? 1.4 : 1, i * 0.035)
    }
    for (let i = 0; i < 24; i++) emit(GRIT, chest.x + rand(0.8), root.y + 2.6 + rand(0.7), chest.z + rand(0.8), rand(0.3), -1 - Math.random() * 2, rand(0.3), 1, Math.random() * 0.35)
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU, speed = 1.4 + Math.random() * 1.2
      emit(DUST, chest.x + Math.cos(a) * 0.3, root.y + 0.15, chest.z + Math.sin(a) * 0.3, Math.cos(a) * speed, 0.2, Math.sin(a) * speed, 1, 0.38 + Math.random() * 0.08)
    }
    // A little grit still sifting from above.
    for (let i = 0; i < 4; i++) emit(DUST, chest.x + rand(0.4), root.y + 2.3 + rand(0.2), chest.z + rand(0.4), rand(0.3), -0.8, rand(0.3), 0.5, i * 0.05)
  }

  function step(slot: Slot, mage: Mage) {
    const { dt } = clock
    locate(mage)
    const head = chest.y + 1.3

    let light = 0, color = BLUE
    if (slot.heal < HEAL) {
      const t = slot.heal / HEAL
      for (let i = t < 0.65 ? due(slot, 'drop', 34) : 0; i > 0; i--) around(DROPS, 0.32 + rand(0.12), 0.1, 0.4 + t * 1.3, 1.3)
      for (let i = t < 0.75 ? due(slot, 'mote', 30) : 0; i > 0; i--) around(MOTES, 0.45 + rand(0.15), 0.2, 0.6 + t * 1.8, 0.7)
      const climb = 1 - (1 - t) ** 1.7
      slot.ringAt.value.set(chest.x, root.y + 0.05 + climb * (chest.y - root.y + 0.75), chest.z)
      slot.ringSize.value = 0.62 - 0.2 * climb
      slot.ringFade.value = Math.min(1, t * 8, (1 - t) * 3)
      slot.ringTint.value.set(0.12, 0.45, 1)
      light = 7 * Math.sin(Math.PI * t)
      slot.heal += dt
    } else if (slot.focus < FOCUS) {
      // Gathers inwards and upwards, the opposite of a hit.
      const t = slot.focus / FOCUS
      slot.ringAt.value.set(chest.x, root.y + 0.1 + t * t * (chest.y - root.y + 0.9), chest.z)
      slot.ringSize.value = 1 - 0.7 * t
      slot.ringFade.value = Math.min(1, t * 6, (1 - t) * 4)
      slot.ringTint.value.set(1, 0.5, 0.06)
      color = GOLD
      light = 9 * Math.sin(Math.PI * t)
      slot.focus += dt
    } else slot.ringFade.value = 0
    for (let i = slot.focused ? due(slot, 'glint', slot.focus < FOCUS ? 40 : 9) : 0; i > 0; i--) around(GLINT, 0.42 + rand(0.12), 0.1, 1.5, 0.9, 1, -0.1)

    if (slot.burn < BURN) {
      const t = slot.burn / BURN
      // The flare runs up the coat.
      for (let i = t < 0.6 ? due(slot, 'flare', 85 * (1 - t)) : 0; i > 0; i--) {
        around(FLARE, 0.27 + rand(0.07), 0.15 + t, 0.55 + t * 1.5, 0.7, 1 - t * 0.5)
        if (i % 2) around(EMBER, 0.35, 0.3, 1.5, 1.4, 1.2, 0.8)
      }
      color = ORANGE
      light = 11 * (1 - t)
      slot.burn += dt
    }

    if (slot.burning && slot.burn >= BURN) {
      for (let i = due(slot, 'ember', 16); i > 0; i--) around(EMBER, 0.28 + rand(0.08), 0.3, 1.3, 0.5)
      slot.nextLick -= dt
      if (slot.nextLick <= 0) {
        slot.nextLick = 0.16 + Math.random() * 0.2
        const a = Math.random() * TAU, x = chest.x + Math.cos(a) * 0.29, z = chest.z + Math.sin(a) * 0.29, y = root.y + 0.35 + Math.random() * 0.8
        for (let i = 0; i < 3; i++) emit(LICK, x + rand(0.06), y + rand(0.05), z + rand(0.06), rand(0.15), 0.5, rand(0.15), 1, i * 0.07)
      }
    }

    // The eye: stamped large by the cue, cracked, then small and quiet while the jinx lasts.
    slot.shown += ((slot.jinxed && slot.jinx >= JINX ? 1 : 0) - slot.shown) * damp(8)
    const spin = calm.matches ? 0 : clock.time
    if (slot.jinx < JINX) {
      const age = slot.jinx, stamp = Math.min(1, age / 0.14), broke = age > 0.52
      const size = 0.5 * (calm.matches ? 1 : 1 + (1 - stamp) ** 2 * 1.1) * Math.min(1, age / 0.04, (JINX - age) / 0.2)
      slot.size.value = Math.max(1e-4, size)
      slot.at.value.set(chest.x, head + 0.12, chest.z)
      slot.turn.value = age * 0.5
      slot.crack.value = broke ? 0.35 + 0.65 * Math.min(1, (age - 0.52) / 0.3) : 0
      slot.flash.value = !calm.matches && ((age > 0.11 && age < 0.19) || (age > 0.52 && age < 0.59)) ? 1 : 0
      color = VIOLET
      light = 8 * (1 - age / JINX)
      slot.jinx += dt
      if (broke && slot.jinx - dt <= 0.52) {
        for (let i = 0; i < 22; i++) {
          const a = (i / 22) * TAU, speed = 2 + Math.random() * 3
          v.setFromMatrixColumn(stage.camera.matrixWorld, 0).multiplyScalar(Math.cos(a) * speed)
          emit(HEX, chest.x, head + 0.12, chest.z, v.x, Math.sin(a) * speed, v.z)
        }
      }
    } else {
      slot.size.value = Math.max(1e-4, 0.25 * slot.shown)
      slot.at.value.set(chest.x, head + (calm.matches ? 0 : Math.sin(clock.time * 2) * 0.025), chest.z)
      slot.turn.value = spin * 0.13
      slot.crack.value = 0.5
      slot.flash.value = 0
    }

    if (slot.quake < OFF && (slot.quake += dt) > 0.4) {
      stage.shake(0.3)
      slot.quake = OFF
    }

    if (light > 0.1) stage.lightUp(chest, color, light)
    const sigil = slot.jinx < JINX || slot.shown > 0.02
    if (!sigil) slot.size.value = 1e-4
    slot.mesh.visible = sigil || slot.ringFade.value > 0
    if (slot.mesh.visible) {
      slot.right.value.setFromMatrixColumn(stage.camera.matrixWorld, 0)
      slot.up.value.setFromMatrixColumn(stage.camera.matrixWorld, 1)
    }
  }

  return {
    cue(kind, mage) {
      const slot = slotFor(mage)
      locate(mage)
      if (kind === 'heal') slot.heal = 0
      else if (kind === 'burn') slot.burn = 0
      else if (kind === 'jinx') slot.jinx = 0
      else if (kind === 'focus') slot.focus = 0
      else if (kind === 'drain') drain(mage)
      else {
        crumble()
        slot.quake = 0
      }
    },
    afflict(mage, { burning, jinxed, focused }) {
      const slot = slotFor(mage)
      slot.burning = burning
      slot.jinxed = jinxed
      slot.focused = focused
    },
    update() {
      if (warming > 0) {
        warming--
        return
      }
      for (const slot of slots) {
        if (slot.mage) step(slot, slot.mage)
        else slot.mesh.visible = false
      }
    },
  }
}
