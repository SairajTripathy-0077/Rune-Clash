// The six strikes. Every mesh is pooled, and copies share one material: what differs between them lives in userData.
import * as THREE from 'three/webgpu'
import { atan, attribute, float, floor, fract, frontFacing, mix, mx_noise_float, normalView, positionGeometry, positionViewDirection, select, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3 } from 'three/tsl'
import type { Tier } from '../rules/rune.ts'
import type { Spell } from '../rules/spells.ts'
import type { Stage } from '../types.ts'
import { clock, hitStop, tween } from './clock.ts'
import { deeper, DROP, edge, FLAME, hotter, MAGIC, noiseMap, SHARD, SMOKE, SPARK, STAR, type Particles, type Style } from './particles.ts'
import { join, part, toonMaterial } from './toon.ts'

/** Seconds of scene time from strike() to contact, when launched from a charge. */
export const FLIGHT: Record<string, number> = {
  'fireball': 0.55, 'firestorm': 1, 'ice-lance': 0.55, 'sandblast': 0.65, 'meteor': 1.15, 'thunderhead': 1.15,
}
const ONWARD = 0.35

const TAU = Math.PI * 2
const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1)
const { smoothstep: ramp, lerp } = THREE.MathUtils
export const rand = (spread: number) => (Math.random() - 0.5) * 2 * spread

const fire = MAGIC.fire
const ice = new THREE.Color(0.2, 0.7, 1)
const sand = new THREE.Color(0.72, 0.42, 0.1)
const volt = new THREE.Color(0.5, 0.36, 1)
const gold = new THREE.Color(1.1, 0.6, 0.05)
const ash = new THREE.Color(0x6a5a8c)
const rock = new THREE.Color(0x7d6a58)

const s = (shape: number, color: THREE.Color, solid: number, size: number, life: number, rest: Partial<Style>): Style => ({ shape, color, solid, size, life, ...rest })
const TAIL = s(FLAME, fire, 1, 0.72, 0.36, { drag: 2, rise: 1.5, grow: -0.65 })
const BLAZE = s(FLAME, fire, 1, 0.75, 0.5, { drag: 4.5, rise: 3, grow: -0.4 })
const SHED = s(SPARK, fire, 0.4, 0.05, 0.6, { drag: 2.5, rise: -3, grow: -1 })
const SPRAY = s(SPARK, fire, 0.4, 0.085, 0.7, { drag: 3.2, rise: -9, grow: -0.9 })
const PUFF = s(SMOKE, ash, 1, 0.85, 1.5, { drag: 3, rise: 0.9, grow: 0.9, spin: 1.1, ember: fire })
const TRAIL = s(SMOKE, ash, 1, 0.3, 0.7, { drag: 2, rise: 0.7, grow: 0.9, spin: 1, ember: fire })
const STARS = s(STAR, gold, 0.5, 0.3, 0.85, { drag: 3, rise: -2, grow: -1 })
const HELIX = s(STAR, gold, 0.4, 0.17, 0.42, { grow: -1 })

const FROST = s(SMOKE, new THREE.Color(0.42, 0.68, 0.95), 1, 0.7, 1.1, { drag: 3.5, rise: 0.4, grow: 0.8, spin: 0.8 })
const MIST = s(SMOKE, new THREE.Color(0.42, 0.68, 0.95), 1, 0.26, 0.55, { drag: 2, rise: 0.3, grow: 1, spin: 1 })
const CRYSTAL = s(SHARD, new THREE.Color(0.4, 0.85, 1.15), 1, 0.2, 1, { drag: 1.4, rise: -8, grow: -0.6, spin: 9 })
const GLINT = s(STAR, ice, 0.4, 0.2, 0.5, { drag: 2, grow: -1 })
const RIME = s(SPARK, ice, 0.4, 0.07, 0.5, { drag: 3, rise: -4, grow: -1 })

const GRIT = s(SPARK, sand, 0.7, 0.07, 0.45, { drag: 1.5, rise: -3, grow: -0.7 })
const DUST = s(SMOKE, new THREE.Color(0.52, 0.34, 0.14), 1, 0.8, 1.1, { drag: 3, rise: 0.5, grow: 1, spin: 1.6 })
const STONE = s(SHARD, rock, 1, 0.13, 0.95, { drag: 0.9, rise: -8, grow: -0.4, spin: 11 })
const SLAG = s(SHARD, new THREE.Color(0.3, 0.2, 0.2), 1, 0.27, 1.3, { drag: 0.7, rise: -12, grow: -0.4, spin: 8 })

const CLOUD = s(SMOKE, new THREE.Color(0.13, 0.12, 0.27), 1, 1.25, 1.5, { drag: 2, grow: 0.35, spin: 0.5, ember: new THREE.Color(0.5, 0.42, 1.2) })
const ARC = s(SPARK, volt, 0.3, 0.08, 0.4, { drag: 4, rise: -5, grow: -0.9 })
const RAIN = s(DROP, MAGIC.water, 0.9, 0.07, 0.5, { rise: -9 })

// ball: projectile radius against steady. heat shifts every colour band towards white, or towards smoke.
const TIERS = {
  fizzle: { size: 0.38, ball: 0.47, count: 0.3, heat: -0.3, stars: 0, light: 9, shake: 0.18, stop: 0.03 },
  steady: { size: 1, ball: 1, count: 1, heat: 0, stars: 0, light: 22, shake: 0.5, stop: 0.08 },
  perfect: { size: 1.32, ball: 1.33, count: 1.35, heat: 0.3, stars: 34, light: 30, shake: 0.8, stop: 0.14 },
}
type Grade = (typeof TIERS)[Tier]

// ---- the pieces ----

const own = (name: string) => uniform(0).onObjectUpdate(({ object }) => object!.userData[name] as number)
const tint = uniform(new THREE.Color()).onObjectUpdate(({ object }) => object!.userData.color as THREE.Color) as unknown as THREE.Node<'vec3'>
const SOOT = vec3(0.05, 0.018, 0.045)

/** Flame: a noise-displaced sphere travelling along its local +z, its back drawn out into tongues. */
function orbPiece() {
  const time = own('time'), tail = own('tail'), heat = own('heat'), erode = own('erode')
  const d = positionGeometry
  const behind = d.z.negate().max(0)
  const n = mx_noise_float(d.mul(vec3(2.3, 2.3, 1.3)).add(vec3(0, 0, time.mul(4))))
  const material = new THREE.MeshBasicNodeMaterial()
  material.positionNode = vec3(d.xy.mul(behind.mul(tail).mul(0.22).min(0.6).oneMinus()), d.z)
    .mul(n.mul(0.28).add(1))
    .sub(vec3(0, 0, behind.mul(behind).mul(tail).mul(n.mul(1.3).add(0.75).max(0.1))))
  const n2 = mx_noise_float(varying(d.mul(vec3(2.6, 2.6, 1.6)).add(vec3(7, 3, time.mul(3)))))
  const facing = normalView.dot(positionViewDirection).max(0)
  const h = facing.add(n2.mul(0.45)).sub(varying(behind).mul(tail.mul(0.3).min(0.6))).add(heat).toVar()
  material.colorNode = mix(mix(mix(SOOT, deeper(tint), edge(h.sub(0.12))), tint, edge(h.sub(0.36))), hotter(tint), edge(h.sub(0.68)))
  material.opacityNode = n2.mul(0.5).add(0.55).sub(erode.mul(1.15)).step(0).oneMinus()
  material.alphaTest = 0.5
  return { geometry: new THREE.IcosahedronGeometry(1, 11), material, data: { time: 0, tail: 0, heat: 0, erode: 0 } }
}

/** The impact frame: a jagged star that flashes white, cools through the bands and dissolves from the middle. */
function burstPiece() {
  const t = own('t'), seed = own('seed'), white = own('white')
  const p = uv().mul(2).sub(1)
  const r = p.length().toVar()
  const angle = atan(p.y, p.x).div(TAU).add(0.5)
  const spikes = (count: number, low: number, high: number) => {
    const a = angle.mul(count)
    const random = fract(sin(floor(a).mul(12.99).add(seed)).mul(437.58))
    const slope = fract(a).sub(0.5).abs().mul(2).oneMinus()
    return slope.pow(1.5).mul(mix(low, high, random)).add(0.2)
  }
  const reach = t.oneMinus().pow(4).oneMinus().mul(0.45).add(0.55)
  const limit = spikes(13, 0.35, 0.8).max(spikes(29, 0.05, 0.4)).mul(reach)
  const n = texture(noiseMap, p.mul(0.45).add(seed)).g
  const hole = r.add(n.mul(0.5)).sub(smoothstep(0.12, 1, t).mul(1.45))
  const q = r.div(limit).add(t.mul(0.75)).add(n.sub(0.5).mul(0.25))
  const bands = mix(mix(mix(hotter(tint), tint, edge(q.sub(0.62))), deeper(tint), edge(q.sub(0.92))), SOOT, edge(q.sub(1.3)))
  const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  material.colorNode = mix(bands, vec3(2.6), white)
  material.opacityNode = edge(limit.sub(r)).mul(edge(hole).max(white))
  return { geometry: null, material, data: { t: 0, seed: 0, white: 0 }, order: 9 }
}

/** A shockwave: a torn ring that thins out as it races to the edge of its plane. */
function ringPiece() {
  const t = own('t'), seed = own('seed')
  const p = uv().mul(2).sub(1)
  const r = p.length()
  const n = texture(noiseMap, vec2(atan(p.y, p.x).div(TAU).mul(4), r.mul(0.35).add(seed))).g
  const out = t.oneMinus().pow(2.6).oneMinus().mul(0.92)
  const field = mix(0.1, 0.035, t).sub(r.sub(out).abs()).sub(n.sub(0.3).mul(0.09)).sub(smoothstep(0.35, 1, t).mul(n).mul(0.16)).toVar()
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
  material.forceSinglePass = true
  material.colorNode = mix(mix(deeper(tint), tint, edge(field.sub(0.012))), hotter(tint), edge(field.sub(0.045)))
  material.opacityNode = edge(field)
  return { geometry: new THREE.PlaneGeometry(2, 2), material, data: { t: 0, seed: 0 }, order: 8 }
}

/** A hollow cone of torn spiral streaks along local +y, from radius thin to wide: a tornado upright, a torrent on its side. */
function funnelPiece() {
  const time = own('time'), thin = own('thin'), wide = own('wide'), tall = own('tall'), cut = own('cut'), rush = own('rush'), sway = own('sway')
  const h = positionGeometry.y.add(0.5)
  const ledges = sin(h.mul(17).sub(time.mul(11))).mul(0.09).add(sin(h.mul(41).sub(time.mul(19))).mul(0.05)).add(1)
  const radius = mix(thin, wide, h.pow(1.35)).mul(ledges)
  const bend = vec2(sin(h.mul(4.2).sub(time.mul(6))), sin(h.mul(3.4).sub(time.mul(5)).add(1.3))).mul(h).mul(sway)
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  material.positionNode = vec3(positionGeometry.x.mul(radius).add(bend.x), h.mul(tall), positionGeometry.z.mul(radius).add(bend.y))
  const u = uv().x, v = uv().y
  const n = texture(noiseMap, vec2(u.mul(2).add(v.mul(1.8)).sub(time.mul(1.1)), v.mul(0.8).sub(time.mul(rush)))).g
  const stripe = sin(u.mul(3).add(v.mul(3.6)).sub(time.mul(2.2)).mul(TAU)).mul(0.2)
  const field = n.add(stripe).sub(cut).sub(smoothstep(0.7, 1, v).mul(0.34)).toVar()
  const paint = mix(mix(deeper(tint), tint, edge(field.sub(0.08))), hotter(tint), edge(field.sub(0.23)))
  material.colorNode = paint.mul(select(frontFacing, float(1), float(0.3)))
  material.opacityNode = field.step(0).oneMinus()
  material.alphaTest = 0.5
  return { geometry: new THREE.CylinderGeometry(1, 1, 1, 30, 22, true), material, data: { time: 0, thin: 0.2, wide: 1, tall: 1, cut: 0.4, rush: 0.6, sway: 0 } }
}

/** A crystal spear pointing along local +z, one unit long. */
function spearPiece() {
  const crystal = (radius: number, front: number, back: number, hex: number) => part(join([
    part(new THREE.ConeGeometry(radius, front, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, front / 2), hex),
    part(new THREE.ConeGeometry(radius, back, 6, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -back / 2), hex),
  ]), hex)
  const parts = [crystal(0.07, 0.62, 0.38, 0x8fd8ff)]
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU, big = i % 2 ? 0.8 : 1
    parts.push(crystal(0.032 * big, 0.26 * big, 0.12, 0x4f9cf0).rotateY(0.34).translate(0.055, 0, -0.1 - (i % 3) * 0.07).rotateZ(a))
  }
  const material = toonMaterial({ flat: true })
  const glint = edge(normalView.dot(vec3(-0.35, 0.8, 0.5)).sub(0.62))
  material.emissiveNode = mix(vec3(0.06, 0.32, 0.62), vec3(1.1, 1.7, 2), glint)
  return { geometry: join(parts), material, data: {} }
}

/** A burning boulder, radius about one. */
function boulderPiece() {
  const lump = new THREE.IcosahedronGeometry(1, 2)
  const p = lump.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const k = 1 + 0.16 * Math.sin(x * 5.1 + y * 2.3) + 0.13 * Math.sin(y * 6.7 - z * 3.9) + 0.1 * Math.sin(z * 8.3 + x * 4)
    p.setXYZ(i, x * k, y * k, z * k)
  }
  const material = toonMaterial({ flat: true })
  const crack = mx_noise_float(varying(positionGeometry.mul(2.4))).abs()
  material.emissiveNode = mix(vec3(0), mix(vec3(0.9, 0.16, 0.005), vec3(2.1, 1.3, 0.35), edge(float(0.055).sub(crack))), edge(float(0.12).sub(crack)))
  return { geometry: part(lump, 0x4d3a42), material, data: {} }
}

/** Forked lightning in a plane, from (0, 0) to (0, 1). Its width is set apart from its length. */
function boltPiece() {
  const t = own('t'), long = own('long'), wide = own('wide'), seed = own('seed')
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  const v = attribute<'vec3'>('across', 'vec3')
  material.positionNode = positionGeometry.mul(long).add(vec3(v.xy.mul(wide).mul(t.oneMinus()), 0))
  const across = varying(v.z).abs()
  material.colorNode = mix(mix(vec3(2.2, 2.2, 2.4), tint.mul(1.25), edge(across.sub(0.4))), deeper(tint), edge(across.sub(0.8)))
  // It breaks into dashes as it dies.
  const crumble = fract(sin(floor(varying(positionGeometry.y).mul(26)).mul(12.99).add(seed)).mul(437.58))
  material.opacityNode = crumble.add(1.02).sub(t.mul(1.7)).min(1)
  material.alphaTest = 0.5
  return { geometry: null, material, data: { t: 0, long: 1, wide: 0.1, seed: 0 } }
}

function boltGeometry(): THREE.BufferGeometry {
  const position: number[] = [], across: number[] = [], index: number[] = []
  const ribbon = (points: number[][], from: number, to: number) => {
    points.forEach(([x, y], i) => {
      const [ax, ay] = points[Math.max(0, i - 1)], [bx, by] = points[Math.min(points.length - 1, i + 1)]
      const length = Math.hypot(bx - ax, by - ay), w = lerp(from, to, i / (points.length - 1))
      const nx = (-(by - ay) / length) * w, ny = ((bx - ax) / length) * w
      const first = position.length / 3
      position.push(x, y, 0, x, y, 0)
      across.push(nx, ny, 1, -nx, -ny, -1)
      if (i) index.push(first - 2, first - 1, first, first - 1, first + 1, first)
    })
  }
  const trunk = Array.from({ length: 12 }, (_, i) => [i % 11 ? (i % 2 ? 1 : -1) * (0.02 + Math.random() * 0.065) : 0, (i + (i % 11 ? rand(0.3) : 0)) / 11])
  ribbon(trunk, 0.75, 1)
  for (const i of [2, 4, 5, 7, 8]) {
    let [x, y] = trunk[i]
    const way = x < 0 ? -1 : 1
    const fork = [[x, y]]
    for (let k = 0; k < 4; k++) fork.push([(x += way * (k % 2 ? 0.015 : 0.07) * (0.7 + Math.random())), (y += 0.03 + Math.random() * 0.04)])
    ribbon(fork, 0.6, 0.05)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('across', new THREE.Float32BufferAttribute(across, 3))
  geometry.setIndex(index)
  return geometry
}

type Piece = THREE.Mesh | THREE.Sprite

export function createStrikes(stage: Stage, { emit }: Particles) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)')

  function pool({ geometry, material, data, order = 0 }: { geometry: THREE.BufferGeometry | null; material: THREE.Material; data: object; order?: number }, count: number, shapes?: THREE.BufferGeometry[]): Piece[] {
    return Array.from({ length: count }, (_, i) => {
      const shape = geometry ?? shapes?.[i % shapes.length]
      const piece = shape ? new THREE.Mesh(shape, material) : new THREE.Sprite(material as never)
      Object.assign(piece.userData, data, { color: fire })
      piece.frustumCulled = false
      piece.renderOrder = order
      piece.scale.setScalar(1e-4)
      stage.scene.add(piece)
      return piece
    })
  }
  const orbs = pool(orbPiece(), 13), bursts = pool(burstPiece(), 3), rings = pool(ringPiece(), 9), funnels = pool(funnelPiece(), 3)
  const spears = pool(spearPiece(), 3), boulders = pool(boulderPiece(), 3)
  const bolts = pool(boltPiece(), 8, [boltGeometry(), boltGeometry(), boltGeometry(), boltGeometry()])
  // Everything is drawn invisibly small for a few frames, so its shaders are ready before the first cast.
  let warming = 4

  /** Show a free piece. Never fails: a crowded pool gives up its first one. */
  function take(pieces: Piece[], color = fire): Piece {
    const free = pieces.find((p) => !p.visible || p.scale.x === 1e-4) ?? pieces[0]
    free.visible = true
    free.userData.color = color
    return free
  }

  function ring(at: THREE.Vector3, facing: THREE.Quaternion, color: THREE.Color, size: number, seconds: number, inward = false) {
    const piece = take(rings, color)
    piece.position.copy(at)
    piece.quaternion.copy(facing)
    piece.scale.setScalar(size)
    piece.userData.seed = Math.random()
    void tween(seconds, (t) => {
      piece.userData.t = inward ? 1 - t : t
      if (t === 1) piece.visible = false
    })
  }

  // ---- what every burst is made of ----

  const v = new THREE.Vector3(), w = new THREE.Vector3(), basis = new THREE.Matrix4(), q = new THREE.Quaternion()
  const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2)
  const eye = () => stage.camera.matrixWorld.elements
  const towardsEye = (at: THREE.Vector3) => v.fromArray(eye(), 12).sub(at).normalize()

  function flash(at: THREE.Vector3, color: THREE.Color, size: number, seconds = 0.3) {
    const piece = take(bursts, color)
    piece.position.copy(at).addScaledVector(towardsEye(at), 0.7)
    piece.scale.setScalar(size)
    piece.userData.seed = Math.random() * 50
    // hitStop slows this clock too, so the white lasts one or two real frames.
    piece.userData.white = calm.matches ? 0 : 1
    let shown = 0
    void tween(seconds, (t) => {
      if (shown++) piece.userData.white = 0
      piece.userData.t = t
      if (t === 1) piece.visible = false
    })
  }

  function dome(at: THREE.Vector3, color: THREE.Color, size: number, heat: number, seconds = 0.6) {
    const piece = take(orbs, color)
    piece.position.copy(at)
    piece.quaternion.copy(stage.camera.quaternion)
    piece.userData.tail = 0
    void tween(seconds, (t) => {
      piece.scale.setScalar(size * (0.35 + 0.65 * (1 - (1 - t) ** 3)))
      piece.userData.time = 20 + t * 0.7
      piece.userData.heat = heat + 0.4 - t * 1.3
      piece.userData.erode = ramp(t, 0.3, 1)
      if (t === 1) piece.visible = false
    })
  }

  /** Particles leave along eight spokes as the camera sees them, so the spray reads as a star. */
  function spray(style: Style, at: THREE.Vector3, count: number, slow: number, fast: number, jitter: number, scale = 1, lift = 1) {
    const turn = Math.random() * TAU, e = eye()
    for (let i = 0; i < count; i++) {
      const a = turn + ((i % 8) / 8) * TAU + rand(jitter)
      const speed = (slow + Math.random() * (fast - slow)) * (i % 2 ? 1 : 0.75)
      const x = Math.cos(a) * speed, y = Math.sin(a) * speed, z = rand(2)
      emit(style, at.x, at.y, at.z, e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z + lift, e[2] * x + e[6] * y + e[10] * z, scale)
    }
  }

  /** Puffs rolling out along the ground, late enough for the flash to be seen first. */
  function billow(style: Style, at: THREE.Vector3, count: number, speed: number, scale: number) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU * 3 + rand(0.3), out = speed * (0.3 + Math.random() * 0.7)
      emit(style, at.x + rand(0.2), at.y + rand(0.3), at.z + rand(0.2), Math.cos(a) * out, rand(2) + 0.6, Math.sin(a) * out, scale, 0.05 + Math.random() * 0.16)
    }
  }

  function bolt(a: THREE.Vector3, b: THREE.Vector3, wide: number, seconds: number, color = volt) {
    const piece = take(bolts, color)
    v.subVectors(b, a)
    piece.userData.long = v.length()
    v.normalize()
    w.fromArray(eye(), 12).sub(a).cross(v).normalize()
    if (Math.random() < 0.5) w.negate()
    basis.makeBasis(w, v, w.clone().cross(v))
    piece.quaternion.setFromRotationMatrix(basis)
    piece.position.copy(a)
    piece.scale.setScalar(1)
    piece.userData.wide = wide
    piece.userData.seed = Math.random() * 50
    void tween(seconds, (t) => {
      piece.userData.t = t * t
      if (t === 1) piece.visible = false
    })
  }

  /** What all six share at contact: freeze, shake, light, shockwaves, and golden stars for a perfect rune. */
  function strikeHome(f: Flight, reach: number, weight = 1) {
    const { grade, color } = f
    const at = f.core.clone()
    hitStop(Math.min(0.15, grade.stop * weight))
    stage.shake(Math.min(1, grade.shake * weight))
    void tween(0.7, (t) => stage.lightUp(at, color, grade.light * (1 - t) ** 2))
    ring(w.set(at.x, 0.06, at.z).clone(), FLAT, color, reach * grade.size, 0.55)
    ring(at.clone().addScaledVector(towardsEye(at), 0.6), stage.camera.quaternion, color, reach * grade.size * 0.75, 0.42)
    spray(STARS, at, grade.stars, 3, 11, 0.4)
    if (grade.heat < 0) billow(PUFF, at, 5, 2, 0.5)
    return at
  }

  // ---- flights ----

  interface Flight {
    busy: boolean
    grade: Grade
    color: THREE.Color
    to: THREE.Object3D
    /** From a hand, not flying on from a collision. */
    launched: boolean
    core: THREE.Object3D['position']
    /** Moves with core, for the camera to follow. */
    mark: THREE.Object3D
    previous: THREE.Vector3
    from: THREE.Vector3
    target: THREE.Vector3
    aim: THREE.Vector3
    side: THREE.Vector3
    up: THREE.Vector3
    travelled: number
    stage: number
    body: Piece | null
    aura: Piece | null
    debt: Record<string, number>
  }
  const vector = () => new THREE.Vector3()
  const flights: Flight[] = Array.from({ length: 3 }, () => {
    const mark = new THREE.Object3D()
    stage.scene.add(mark)
    return {
      busy: false, grade: TIERS.steady, color: fire, to: mark, launched: true, core: mark.position, mark, previous: vector(), from: vector(), target: vector(),
      aim: vector(), side: vector(), up: vector(), travelled: 0, stage: 0, body: null, aura: null, debt: {},
    }
  })

  const due = (f: Flight, key: string, rate: number) => {
    const total = (f.debt[key] ?? 0) + rate * clock.dt
    f.debt[key] = total % 1
    return Math.floor(total)
  }

  function face(f: Flight, direction: THREE.Vector3) {
    f.aim.copy(direction).normalize()
    f.side.crossVectors(Y, f.aim)
    if (f.side.lengthSq() < 1e-4) f.side.set(1, 0, 0)
    f.side.normalize()
    f.up.crossVectors(f.aim, f.side)
  }

  /** Shed particles along the stretch just flown, drifting back at the given speed (negative runs ahead). */
  function shed(f: Flight, key: string, rate: number, style: Style, scale: number, spread: number, back: number, wild = 0.7) {
    for (let i = due(f, key, rate); i > 0; i--) {
      v.lerpVectors(f.previous, f.core, Math.random())
      emit(style, v.x + rand(spread), v.y + rand(spread), v.z + rand(spread), -f.aim.x * back + rand(wild), -f.aim.y * back + rand(wild), -f.aim.z * back + rand(wild), scale)
    }
  }

  /** The mark of a perfect rune on every strike: two golden threads winding around its path. */
  function threads(f: Flight, radius: number) {
    if (!f.grade.stars) return
    const length = f.previous.distanceTo(f.core), steps = Math.ceil(length / 0.08)
    for (let i = 0; i < steps * 2; i++) {
      const k = (i >> 1) / steps
      v.lerpVectors(f.previous, f.core, k)
      const a = (f.travelled + length * k) * 3.6 + (i % 2) * Math.PI
      v.addScaledVector(f.side, Math.cos(a) * radius).addScaledVector(f.up, Math.sin(a) * radius)
      emit(HELIX, v.x, v.y, v.z, 0, 0, 0)
    }
  }

  function flame(piece: Piece, size: number, tail: number, heat: number) {
    piece.scale.setScalar(size)
    Object.assign(piece.userData, { time: clock.time, tail, heat, erode: 0 })
  }

  /** Shrink and tear a funnel until it is gone. */
  function unwind(piece: Piece, seconds: number, step: (t: number) => void) {
    const { cut } = piece.userData
    void tween(seconds, (t) => {
      piece.userData.time = clock.time
      piece.userData.cut = cut + t * 0.75
      step(t)
      if (t === 1) piece.visible = false
    })
  }

  const sky = new THREE.Vector3()

  interface Move {
    color: THREE.Color
    begin?(f: Flight): void
    /** t runs 0-1 over the flight and must leave core at the target. */
    fly(f: Flight, t: number): void
    land(f: Flight): void
  }

  const MOVES: Record<string, Move> = {
    'fireball': {
      color: fire,
      begin(f) { f.body = take(orbs) },
      fly(f, t) {
        const { grade } = f, weak = grade.heat < 0, radius = 0.36 * grade.ball
        const along = 0.35 * t + 0.65 * t ** 2.3
        const wobble = weak ? Math.sin(t * 19) * 0.09 * (1 - t) : 0
        f.core.lerpVectors(f.from, f.target, along).addScaledVector(f.side, Math.sin(Math.PI * along) * 0.25 + wobble)
        f.core.y += Math.sin(Math.PI * along) * 0.42 + wobble
        const speed = f.previous.distanceTo(f.core) / Math.max(clock.dt, 1e-3)
        shed(f, 'smoke', weak ? 60 : 40, TRAIL, grade.ball * (weak ? 1.7 : 1), radius * 0.5, 0.6)
        shed(f, 'flame', 150 * grade.ball, TAIL, grade.ball, radius * 0.55, 1.6 + speed * 0.05)
        shed(f, 'spark', 120 * grade.count, SHED, grade.ball, radius * 0.8, 1)
        threads(f, 0.62)
        const body = f.body!
        body.position.copy(f.core)
        body.lookAt(v.copy(f.core).multiplyScalar(2).sub(f.previous))
        flame(body, radius * (weak ? 0.8 + 0.3 * Math.sin(clock.time * 60) : 1), lerp(0.9, weak ? 0.9 : 1.7 + grade.heat, Math.min(1, t * 4)), grade.heat + 0.1)
      },
      land(f) {
        const { grade } = f, at = strikeHome(f, 4)
        f.body!.visible = false
        flash(at, fire, 4.2 * grade.size)
        dome(at, fire, 1.05 * grade.size, grade.heat)
        const reach = 0.45 + grade.size * 0.55
        billow(PUFF, at, 21 * grade.count, 5 * reach, reach)
        spray(BLAZE, at, 18 * grade.count, 2 * reach, 7 * reach, 0.5, reach)
        spray(SPRAY, at, 92 * grade.count, 4 * reach, 17 * reach, 0.13, reach)
      },
    },

    'firestorm': {
      color: fire,
      begin(f) {
        f.body = take(funnels)
        Object.assign(f.body.userData, { rush: 0.7, cut: f.grade.heat < 0 ? 0.52 : 0.4 })
      },
      fly(f, t) {
        const { grade } = f, body = f.body!, size = grade.size * (f.launched ? 0.18 + 0.82 * ramp(t, 0, 0.45) : 1)
        const along = 0.25 * t + 0.75 * t ** 1.7
        f.core.lerpVectors(f.from, f.target, along).addScaledVector(f.side, Math.sin(t * TAU) * 0.9 * (1 - t))
        const height = 3.7 * size, wide = 1.15 * size
        body.position.set(f.core.x, 0, f.core.z)
        body.quaternion.setFromUnitVectors(Y, v.copy(f.aim).setY(0).multiplyScalar(-0.22 * (1 - t)).add(Y).normalize())
        body.scale.setScalar(1)
        Object.assign(body.userData, { time: clock.time, thin: 0.22 * size, wide, tall: height, sway: 0.28 * size })
        // Flames thrown off the rim, sparks climbing, stones dragged round the foot.
        const swirl = (key: string, rate: number, style: Style, low: number, high: number, spin: number, climb: number, scale: number) => {
          for (let i = due(f, key, rate); i > 0; i--) {
            const h = low + Math.random() * (high - low), a = Math.random() * TAU, r = lerp(0.22 * size, wide, h ** 1.35) * 1.08
            const x = Math.cos(a), z = Math.sin(a)
            emit(style, f.core.x + x * r, h * height, f.core.z + z * r, -z * spin + x + f.aim.x * 3, climb, x * spin + z, scale)
          }
        }
        swirl('flame', 95 * grade.count, BLAZE, 0.1, 1, 5, 2, 0.95 * size)
        swirl('spark', 130 * grade.count, SPRAY, 0, 1, 8, 6, 0.8)
        swirl('stone', 26 * grade.count, STONE, 0, 0.25, 5, 4, 1.1)
        swirl('smoke', grade.heat < 0 ? 40 : 22, PUFF, 0, 0.1, 3, 0.5, 0.55 * size)
        threads(f, 1.3)
      },
      land(f) {
        const { grade } = f, body = f.body!, at = strikeHome(f, 4.6, 1.1)
        flash(at, fire, 3.2 * grade.size)
        const { wide, tall } = body.userData
        // The column swells, tears open and blows upwards.
        unwind(body, 0.6, (t) => {
          const out = 1 - (1 - t) ** 3
          body.userData.wide = wide * (1 + 1.1 * out)
          body.userData.thin = grade.size * (0.22 + 1.2 * out)
          body.userData.tall = tall * (1 + 0.35 * out)
        })
        for (let i = 0; i < 46 * grade.count; i++) {
          const a = Math.random() * TAU, r = Math.random() * 0.8 * grade.size, out = 2 + Math.random() * 3
          emit(BLAZE, at.x + Math.cos(a) * r, Math.random() * 1.6, at.z + Math.sin(a) * r, Math.cos(a) * out, 5 + Math.random() * 9 * grade.size, Math.sin(a) * out, 1.35 * grade.size)
        }
        spray(SPRAY, at, 100 * grade.count, 5, 17 * grade.size, 0.2, 1, 5)
        billow(PUFF, at, 20 * grade.count, 6 * grade.size, 0.4 + 0.6 * grade.size)
      },
    },

    'ice-lance': {
      color: ice,
      begin(f) { f.body = take(spears, ice) },
      fly(f, t) {
        const { grade } = f, body = f.body!, long = 2.6 * grade.ball
        const poise = f.launched ? 0.34 : 0
        const formed = poise ? ramp(t, 0, poise) : 1, u = Math.max(0, (t - poise) / (1 - poise))
        w.copy(f.target).addScaledVector(f.aim, -long * 0.45)
        f.core.lerpVectors(f.from, w, u ** 1.25).addScaledVector(f.aim, -0.35 * formed * (1 - u) ** 6)
        body.position.copy(f.core)
        body.quaternion.setFromUnitVectors(Z, f.aim).multiply(q.setFromAxisAngle(Z, u * 7))
        body.scale.setScalar(long * Math.max(0.05, formed))
        shed(f, 'glint', 40 * grade.count, GLINT, grade.ball, 0.3 * grade.ball, 0.5)
        if (u) {
          shed(f, 'mist', 75 * grade.count + 20, MIST, 0.6 + grade.ball * 0.6, 0.12, 0.5)
          shed(f, 'rime', 170 * grade.count, RIME, 1, 0.2 * grade.ball, 6)
          // Hoops of broken air mark how fast it goes.
          if (u > f.stage * 0.3 && f.stage < 3) {
            f.stage++
            ring(f.core, q.setFromUnitVectors(Z, f.aim), ice, (0.55 + f.stage * 0.15) * grade.ball, 0.3)
          }
          threads(f, 0.45)
        }
      },
      land(f) {
        const { grade } = f
        f.core.copy(f.target)
        f.body!.visible = false
        const at = strikeHome(f, 3.6)
        flash(at, ice, 4.4 * grade.size)
        // Splinters keep some of the spear's speed.
        for (let i = 0; i < 44 * grade.count; i++) {
          const out = 5.5 * (0.5 + grade.size * 0.5)
          v.set(rand(1), rand(1) + 0.35, rand(1)).normalize().multiplyScalar(out * (0.4 + Math.random())).addScaledVector(f.aim, 2.5)
          emit(CRYSTAL, at.x, at.y, at.z, v.x, v.y, v.z, (0.6 + Math.random() * 0.9) * (0.45 + grade.size * 0.55))
        }
        spray(GLINT, at, 26 * grade.count, 2, 9, 0.5, 1.5)
        spray(RIME, at, 60 * grade.count, 5, 15 * grade.size, 0.1, 1.2)
        billow(FROST, at, 18 * grade.count, 5 * grade.size, 0.4 + 0.6 * grade.size)
      },
    },

    'sandblast': {
      color: sand,
      begin(f) {
        f.body = take(funnels, sand)
        Object.assign(f.body.userData, { rush: 2.6, sway: 0.1, cut: f.grade.heat < 0 ? 0.5 : 0.36 })
      },
      fly(f, t) {
        const { grade } = f, body = f.body!, big = grade.size
        f.core.lerpVectors(f.from, f.target, t ** 1.3)
        body.position.copy(f.from)
        body.quaternion.setFromUnitVectors(Y, f.aim)
        body.scale.setScalar(1)
        const length = f.from.distanceTo(f.core)
        Object.assign(body.userData, { time: clock.time, tall: Math.max(0.05, length), thin: 0.1 * big, wide: Math.min(0.75, 0.15 + length * 0.12) * big })
        // Grit and stones run the whole length of the torrent, faster than its front.
        const along = (key: string, rate: number, style: Style, spread: number, speed: number, scale: number) => {
          for (let i = due(f, key, rate); i > 0; i--) {
            const k = Math.random(), r = spread * big * (0.25 + k)
            v.lerpVectors(f.from, f.core, k)
            emit(style, v.x + rand(r), v.y + rand(r), v.z + rand(r), f.aim.x * speed + rand(1), f.aim.y * speed + rand(1) + 0.4, f.aim.z * speed + rand(1), scale)
          }
        }
        along('grit', 300 * grade.count, GRIT, 0.55, 15, 1)
        along('stone', 75 * grade.count, STONE, 0.5, 9, 0.7 + big * 0.5)
        shed(f, 'dust', 60 * grade.count + 12, DUST, 0.75 * big, 0.35 * big, -2.5, 1.5)
        threads(f, 0.95)
      },
      land(f) {
        const { grade } = f, body = f.body!, big = grade.size, at = strikeHome(f, 3.8)
        flash(at, sand, 2.6 * big)
        // The rest of the torrent piles in after its front.
        const start = f.from.clone(), end = at.clone(), { wide } = body.userData
        unwind(body, 0.32, (t) => {
          body.position.lerpVectors(start, end, t)
          body.userData.tall = Math.max(0.05, body.position.distanceTo(end))
          body.userData.wide = wide * (1 + t * 0.7)
        })
        const blow = (style: Style, count: number, speed: number, scale: number) => {
          for (let i = 0; i < count; i++) {
            const a = Math.random() * TAU, open = Math.random() * 0.75, go = speed * (0.35 + Math.random() * 0.65)
            v.copy(f.aim).addScaledVector(f.side, Math.cos(a) * open).addScaledVector(f.up, Math.sin(a) * open + 0.15).multiplyScalar(go)
            emit(style, at.x + rand(0.3), at.y + rand(0.4), at.z + rand(0.3), v.x, v.y, v.z, scale * (0.7 + Math.random() * 0.6))
          }
        }
        blow(DUST, 26 * grade.count, 9 * big, 0.5 + 0.7 * big)
        blow(GRIT, 110 * grade.count, 20 * big, 1.2)
        blow(STONE, 34 * grade.count, 11, 0.8 + big * 0.6)
        spray(GRIT, at, 50 * grade.count, 4, 13 * big, 0.3, 1.2)
        billow(DUST, at, 10 * grade.count, 4 * big, 0.4 + 0.5 * big)
      },
    },

    'meteor': {
      color: fire,
      begin(f) {
        f.aura = take(orbs)
        if (!f.launched) f.body = take(boulders)
      },
      fly(f, t) {
        const { grade } = f, aura = f.aura!, radius = 0.78 * grade.ball
        const climb = f.launched ? 0.3 : 0, u = climb ? Math.max(0, (t - climb) / (1 - climb)) : t
        if (f.launched) sky.copy(f.target).addScaledVector(f.aim, -4.6).add(w.set(0, 8, -2.4))
        else sky.copy(f.from)
        if (t < climb) {
          // The call: a spark thrown straight up from the hand.
          const k = t / climb
          f.core.copy(f.from).addScaledVector(f.aim, k * 0.8)
          f.core.y += k * k * 8
          aura.position.copy(f.core)
          aura.lookAt(v.copy(f.core).add(Y))
          flame(aura, 0.2 * grade.ball, 2, grade.heat + 0.2)
          shed(f, 'spark', 200 * grade.count, SHED, 1.2, 0.15, 1)
          shed(f, 'flame', 90, TAIL, 0.5 * grade.ball, 0.1, 0.5)
          return
        }
        if (!f.stage) {
          f.stage = 1
          f.body ??= take(boulders)
          f.previous.copy(sky)
          if (f.launched) ring(w.set(f.target.x, 0.07, f.target.z).clone(), FLAT, fire, 2.6 * grade.size, 0.8, true)
        }
        const body = f.body!
        f.core.lerpVectors(sky, f.target, u ** 1.6)
        if (!f.launched) f.core.y += Math.sin(Math.PI * u) * 0.7
        w.subVectors(f.target, sky).normalize()
        body.position.copy(f.core)
        body.rotation.set(clock.time * 5, clock.time * 3, 0)
        body.scale.setScalar(radius)
        // The fire sits behind the rock, so its dark face stays in front.
        aura.position.copy(f.core).addScaledVector(w, -radius * 0.55)
        aura.lookAt(v.copy(aura.position).add(w))
        flame(aura, radius * 1.18, 2.6, grade.heat + 0.05)
        face(f, w)
        shed(f, 'flame', 170 * grade.count + 20, TAIL, 1.5 * grade.ball, radius * 0.8, 5)
        shed(f, 'smoke', 60, TRAIL, 2.6 * grade.ball, radius * 0.7, 1)
        shed(f, 'spark', 150 * grade.count, SHED, 1.6, radius, 3)
        shed(f, 'slag', 26 * grade.count, STONE, 1.2, radius, 3)
        threads(f, radius * 1.6)
      },
      land(f) {
        const { grade } = f, big = grade.size, at = strikeHome(f, 6, 1.3)
        f.body!.visible = f.aura!.visible = false
        flash(at, fire, 6.4 * big, 0.36)
        dome(at, fire, 1.9 * big, grade.heat + 0.1, 0.75)
        void tween(0.13, (t) => { if (t === 1) ring(w.set(at.x, 0.08, at.z).clone(), FLAT, fire, 4.2 * big, 0.6) })
        const foot = at.clone().setY(Math.min(at.y, 0.35))
        for (let i = 0; i < 52 * grade.count; i++) {
          const a = Math.random() * TAU, out = 1.5 + Math.random() * 6 * big
          emit(SLAG, foot.x + rand(0.4), foot.y + 0.2, foot.z + rand(0.4), Math.cos(a) * out, 3 + Math.random() * 9 * big, Math.sin(a) * out, (0.4 + Math.random() * 1.1) * big)
        }
        billow(PUFF, foot, 34 * grade.count, 9.5 * big, 0.5 + 0.95 * big)
        spray(BLAZE, at, 34 * grade.count, 3, 11 * big, 0.5, 0.4 + 1.2 * big, 3)
        spray(SPRAY, at, 130 * grade.count, 6, 22 * big, 0.13, 1.4, 3)
      },
    },

    'thunderhead': {
      color: volt,
      begin(f) { f.aura = take(orbs, volt) },
      fly(f, t) {
        const { grade } = f, aura = f.aura!, big = grade.size, rise = f.launched ? 0.3 : 1
        // The spark leaves the hand and feeds the cloud. Flying on from a collision, it leaps across as ball lightning.
        const k = Math.min(1, t / rise)
        const goal = f.launched ? sky.set(f.target.x, 4.75, f.target.z) : f.target
        f.core.lerpVectors(f.from, goal, k)
        f.core.y += Math.sin(Math.PI * k) * (f.launched ? 0.9 : 0.3)
        aura.visible = k < 1
        aura.position.copy(f.core)
        aura.lookAt(v.copy(f.core).multiplyScalar(2).sub(f.previous))
        flame(aura, 0.24 * grade.ball, 1.8, grade.heat + 0.3)
        if (k < 1) {
          shed(f, 'arc', 220 * grade.count, ARC, 1, 0.15, 1, 2.5)
          threads(f, 0.4)
        }
        if (!f.launched) return
        if (t > 0.12 && t < 0.8) for (let i = due(f, 'cloud', 46 * (0.45 + 0.55 * big)); i > 0; i--) {
          const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 2 * big
          emit(CLOUD, sky.x + Math.cos(a) * r, sky.y + rand(0.3) * big + (1 - r / (2 * big)) * 0.35, sky.z + Math.sin(a) * r * 0.6, -Math.cos(a) * 0.6, 0, -Math.sin(a) * 0.6, 0.35 + 0.65 * big)
        }
        if (t > 0.4) {
          // Rain and flickers under the belly of the cloud.
          for (let i = due(f, 'rain', 70 * grade.count); i > 0; i--) emit(RAIN, sky.x + rand(1.7 * big), sky.y - 0.4, sky.z + rand(1), rand(0.2), -6, 0)
          if (t > 0.5 + f.stage * 0.17) {
            f.stage++
            const x = rand(0.7) * big
            bolt(w.set(sky.x - 1.3 * big + x, sky.y - 0.1, sky.z + 0.7).clone(), new THREE.Vector3(sky.x + 0.9 * big + x, sky.y - 0.55 * big, sky.z + 0.7), 0.05, 0.12)
          }
        }
      },
      land(f) {
        const { grade } = f, big = grade.size, launched = f.launched
        f.aura!.visible = false
        const top = launched ? new THREE.Vector3(f.target.x + rand(0.4), 4.6, f.target.z) : f.from.clone()
        f.core.copy(f.target)
        const at = strikeHome(f, launched ? 5 : 3.4, 1.25)
        const foot = launched ? new THREE.Vector3(at.x, 0.05, at.z) : at
        bolt(top, foot, 0.2 * big, 0.42)
        flash(at, volt, 4.6 * big, 0.32)
        const lash = (count: number) => {
          for (let i = 0; i < count; i++) {
            const way = i % 2 ? 1 : -1
            bolt(w.set(top.x + way * 0.7 * big, top.y, top.z).clone(), new THREE.Vector3(foot.x + way * (0.9 + Math.random() * 1.1) * big, 0.05, foot.z + rand(0.9)), 0.1 * big, 0.34)
          }
        }
        if (launched && grade.heat >= 0) {
          lash(2)
          // One more stroke while the first still hangs in the air.
          void tween(0.16, (t) => { if (t === 1) { bolt(top, foot, 0.13 * big, 0.3); lash(grade.stars ? 2 : 1) } })
        }
        // Charge crawling away over the ground.
        for (let i = 0; i < 90 * grade.count; i++) {
          const a = Math.random() * TAU, out = (4 + Math.random() * 11) * big
          emit(ARC, foot.x, foot.y + 0.08, foot.z, Math.cos(a) * out, Math.random() * 2.5, Math.sin(a) * out, 1.4)
        }
        spray(ARC, at, 70 * grade.count, 5, 18 * big, 0.12, 1.5)
        billow(CLOUD, foot, 12 * grade.count, 6 * big, 0.3 + 0.35 * big)
      },
    },
  }

  return {
    orbs, rings, take, ring, flame, spray,
    /** From a point: the hand when launched, or wherever an earlier collision left it. */
    strike(start: THREE.Vector3, launched: boolean, spell: Spell, to: THREE.Object3D, tier: Tier): Promise<void> {
      const move = MOVES[spell.id]
      const f = flights.find((other) => !other.busy) ?? flights[0]
      const alone = !flights.some((other) => other.busy)
      Object.assign(f, { busy: true, grade: TIERS[tier], color: move.color, to, launched, travelled: 0, stage: 0, body: null, aura: null })
      f.from.copy(start)
      f.core.copy(start)
      to.getWorldPosition(f.target)
      face(f, v.subVectors(f.target, start))
      if (launched) spray({ ...SHED, color: move.color, life: 0.4 }, start, 40 * f.grade.count, 2, 8, 1, 1.3)
      move.begin?.(f)
      stage.track(alone ? f.mark : null)
      return tween(launched ? FLIGHT[spell.id] : ONWARD, (t) => {
        f.previous.copy(f.core)
        // Stop short of the middle of the body, on the side facing the spell.
        to.getWorldPosition(f.target)
        f.target.addScaledVector(w.subVectors(f.target, f.from).normalize(), -0.3)
        move.fly(f, t)
        f.travelled += f.previous.distanceTo(f.core)
        stage.lightUp(f.core, f.color, f.grade.light * 0.65)
        if (t < 1) return
        stage.track(null)
        f.busy = false
        move.land(f)
      })
    },
    update() {
      if (warming === 0 || --warming > 0) return
      for (const piece of [...orbs, ...bursts, ...rings, ...funnels, ...spears, ...boulders, ...bolts]) if (piece.scale.x === 1e-4) piece.visible = false
    },
  }
}
export type Strikes = ReturnType<typeof createStrikes>
