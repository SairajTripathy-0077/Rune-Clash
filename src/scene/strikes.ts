// The twelve strikes. Every mesh is pooled, and copies share one material: what differs between them lives in userData.
import * as THREE from 'three/webgpu'
import { atan, attribute, float, floor, fract, frontFacing, mix, mx_noise_float, normalView, positionGeometry, positionViewDirection, select, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3 } from 'three/tsl'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Tier } from '../rules/rune.ts'
import type { Spell } from '../rules/spells.ts'
import type { Bolt, Stage } from '../types.ts'
import { clock } from './clock.ts'
import { deeper, DROP, edge, FLAME, hotter, MAGIC, noiseMap, SHARD, SMOKE, SPARK, STAR, type Particles, type Style } from './particles.ts'
import { join, part, toonMaterial } from './toon.ts'

const TAU = Math.PI * 2
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1)
const { smoothstep: ramp, lerp } = THREE.MathUtils
export const rand = (spread: number) => (Math.random() - 0.5) * 2 * spread

const fire = MAGIC.fire
const ice = new THREE.Color(0.2, 0.7, 1)
const sand = new THREE.Color(0.72, 0.42, 0.1)
const volt = new THREE.Color(0.5, 0.36, 1)
const gold = new THREE.Color(1.1, 0.6, 0.05)
const ash = new THREE.Color(0x6a5a8c)
const rock = new THREE.Color(0x7d6a58)
const wind = MAGIC.air
const ghost = new THREE.Color(0.27, 0.22, 1)

const s = (shape: number, color: THREE.Color, solid: number, size: number, life: number, rest: Partial<Style>): Style => ({ shape, color, solid, size, life, ...rest })
// Lives are short on purpose: a burst must be gone before the next spell has to be read.
const TAIL = s(FLAME, fire, 1, 0.72, 0.36, { drag: 2, rise: 1.5, grow: -0.65 })
const BLAZE = s(FLAME, fire, 1, 0.75, 0.38, { drag: 4.5, rise: 3, grow: -0.5 })
const SHED = s(SPARK, fire, 0.4, 0.05, 0.5, { drag: 2.5, rise: -3, grow: -1 })
const SPRAY = s(SPARK, fire, 0.4, 0.085, 0.45, { drag: 3.2, rise: -9, grow: -0.9 })
const PUFF = s(SMOKE, ash, 1, 0.62, 0.5, { drag: 4, rise: 1.2, grow: 0.7, spin: 1.1, ember: fire })
const TRAIL = s(SMOKE, ash, 1, 0.3, 0.45, { drag: 2, rise: 0.7, grow: 0.7, spin: 1, ember: fire })
const STARS = s(STAR, gold, 0.5, 0.3, 0.6, { drag: 3, rise: -2, grow: -1 })
const HELIX = s(STAR, gold, 0.4, 0.17, 0.36, { grow: -1 })

const FROST = s(SMOKE, new THREE.Color(0.42, 0.68, 0.95), 1, 0.55, 0.48, { drag: 4, rise: 0.4, grow: 0.7, spin: 0.8 })
const MIST = s(SMOKE, new THREE.Color(0.42, 0.68, 0.95), 1, 0.26, 0.4, { drag: 2, rise: 0.3, grow: 0.8, spin: 1 })
const CRYSTAL = s(SHARD, new THREE.Color(0.4, 0.85, 1.15), 1, 0.2, 0.6, { drag: 1.4, rise: -8, grow: -0.8, spin: 9 })
const GLINT = s(STAR, ice, 0.4, 0.2, 0.4, { drag: 2, grow: -1 })
const RIME = s(SPARK, ice, 0.4, 0.07, 0.42, { drag: 3, rise: -4, grow: -1 })

const GRIT = s(SPARK, sand, 0.7, 0.07, 0.4, { drag: 1.5, rise: -3, grow: -0.7 })
const DUST = s(SMOKE, new THREE.Color(0.46, 0.27, 0.1), 1, 0.62, 0.48, { drag: 4, rise: 0.5, grow: 0.8, spin: 1.6 })
const STONE = s(SHARD, rock, 1, 0.18, 0.65, { drag: 0.9, rise: -8, grow: -0.6, spin: 11 })
const SLAG = s(SHARD, new THREE.Color(0.3, 0.2, 0.2), 1, 0.27, 0.75, { drag: 0.7, rise: -12, grow: -0.6, spin: 8 })

const CLOUD = s(SMOKE, new THREE.Color(0.1, 0.09, 0.23), 1, 1.25, 0.75, { drag: 2, grow: 0.35, spin: 0.5, ember: new THREE.Color(0.15, 0.1, 0.6) })
const ARC = s(SPARK, volt, 0.3, 0.08, 0.36, { drag: 4, rise: -5, grow: -0.9 })
const RAIN = s(DROP, MAGIC.water, 0.9, 0.07, 0.4, { rise: -9 })

const GALE = s(SPARK, wind, 0.4, 0.05, 0.4, { drag: 3, grow: -1 })
const VEER = s(STAR, wind, 0.4, 0.2, 0.35, { drag: 2, grow: -1 })
const VIOLET = s(FLAME, ghost, 0.55, 0.46, 0.75, { drag: 1.2, rise: 1.1, grow: -0.8 })
const PETAL = s(FLAME, ghost, 0.8, 0.6, 0.42, { drag: 4, rise: 1.5, grow: -0.7 })
const MOTE = s(STAR, new THREE.Color(0.55, 0.5, 1.25), 0.3, 0.15, 0.6, { drag: 1, rise: 0.25, grow: -1 })

// ball: projectile radius against steady. heat shifts every colour band towards white, or towards smoke.
const TIERS = {
  fizzle: { size: 0.45, ball: 0.55, count: 0.4, heat: -0.3, stars: 0, light: 9 },
  steady: { size: 1, ball: 1, count: 1, heat: 0, stars: 0, light: 20 },
  perfect: { size: 1.25, ball: 1.28, count: 1.3, heat: 0.3, stars: 22, light: 26 },
}
type Grade = (typeof TIERS)[Tier]

// ---- the pieces ----

const own = (name: string) => uniform(0).onObjectUpdate(({ object }) => object!.userData[name] as number)
const tint = uniform(new THREE.Color()).onObjectUpdate(({ object }) => object!.userData.color as THREE.Color) as unknown as THREE.Node<'vec3'>
const visibleWhere = (field: THREE.Node<'float'>) => select(field.greaterThan(0), float(1), float(0))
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
  // One texture read per pixel instead of computed noise.
  const n2 = texture(noiseMap, varying(vec2(d.x.add(d.z.mul(0.5)), d.y.add(d.z.mul(0.5)).add(time.mul(0.9))).mul(0.3))).g.sub(0.5).mul(2.4)
  const facing = normalView.dot(positionViewDirection).max(0)
  const h = facing.add(n2.mul(0.45)).sub(varying(behind).mul(tail.mul(0.3).min(0.6))).add(heat).toVar()
  material.colorNode = mix(mix(mix(SOOT, deeper(tint), edge(h.sub(0.12))), tint, edge(h.sub(0.36))), hotter(tint), edge(h.sub(0.8)))
  material.opacityNode = visibleWhere(n2.mul(0.5).add(0.55).sub(erode.mul(1.15)))
  material.alphaTest = 0.5
  const ball = new THREE.IcosahedronGeometry(1, 8)
  ball.deleteAttribute('uv') // its seam would keep the corners from welding
  return { geometry: mergeVertices(ball), material, data: { time: 0, tail: 0, heat: 0, erode: 0 } }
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

/** A shockwave: a torn ring that thins out as it races outwards. Only its band is drawn, never the empty middle. */
function ringPiece() {
  const t = own('t'), seed = own('seed')
  const geometry = new THREE.RingGeometry(0.72, 1, 40, 1)
  const at = geometry.attributes.uv
  for (let i = 0; i < at.count; i++) at.setXY(i, (i % 41) / 40, i > 40 ? 1 : 0)
  const n = texture(noiseMap, vec2(uv().x.mul(4), uv().y.mul(0.1).add(seed))).g
  const field = mix(0.13, 0.05, t).sub(uv().y.sub(0.5).abs().mul(0.28)).sub(n.sub(0.3).mul(0.1)).sub(smoothstep(0.35, 1, t).mul(n).mul(0.16)).toVar()
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
  material.forceSinglePass = true
  material.colorNode = mix(mix(deeper(tint), tint, edge(field.sub(0.012))), hotter(tint), edge(field.sub(0.045)))
  material.opacityNode = edge(field)
  return { geometry, material, data: { t: 0, seed: 0, size: 1, inward: false }, order: 8 }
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
  material.opacityNode = visibleWhere(field)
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

/** A boulder, radius about one, magic glowing in its cracks. pale turns the burnt rock into plain stone with a lit rim. */
function boulderPiece() {
  const pale = own('pale')
  const lump = new THREE.IcosahedronGeometry(1, 2)
  const p = lump.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const k = 1 + 0.16 * Math.sin(x * 5.1 + y * 2.3) + 0.13 * Math.sin(y * 6.7 - z * 3.9) + 0.1 * Math.sin(z * 8.3 + x * 4)
    p.setXYZ(i, x * k, y * k, z * k)
  }
  const material = toonMaterial({ flat: true })
  const crack = mx_noise_float(varying(positionGeometry.mul(1.5))).abs()
  const rim = edge(float(0.42).sub(normalView.dot(positionViewDirection))).mul(pale).mul(0.55)
  material.colorNode = attribute<'vec3'>('color', 'vec3').mul(mix(vec3(1), vec3(5.2, 6.2, 3.6), pale))
  // Plain stone has no fire of its own, so it gets some light from above, or it would be a black ball against the night.
  const face = vec3(0.2, 0.14, 0.085).mul(normalView.y.mul(0.6).add(0.7)).mul(pale)
  material.emissiveNode = mix(tint.mul(rim).add(face), mix(tint.mul(0.9), hotter(tint).mul(1.1), edge(float(0.02).sub(crack))), edge(mix(0.055, 0.028, pale).sub(crack)))
  return { geometry: part(lump, 0x4d3a42), material, data: { pale: 0 } }
}

/** A crescent of air with two torn echoes behind it, spinning in the plane across its path: it reads from the front. */
function bladePiece() {
  const position: number[] = [], shape: number[] = [], index: number[] = []
  for (let k = 0; k < 3; k++) for (let i = 0; i <= 20; i++) {
    const along = i / 10 - 1, a = along * (1.25 - k * 0.15) - k * 0.95
    const thick = (0.5 - k * 0.15) * Math.cos(along * Math.PI / 2) ** 0.8, back = along * along * 0.22 + k * 0.16
    const first = position.length / 3
    for (const r of [1 - k * 0.06, 1 - k * 0.06 - thick]) position.push(Math.cos(a) * r, Math.sin(a) * r, -back)
    shape.push(1, k, 0, k)
    if (i) index.push(first - 2, first - 1, first, first - 1, first + 1, first)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('shape', new THREE.Float32BufferAttribute(shape, 2))
  geometry.setIndex(index)
  const at = attribute<'vec2'>('shape', 'vec2')
  const heat = at.x.sub(at.y.mul(0.38))
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  material.colorNode = mix(mix(deeper(tint), tint, edge(heat.sub(0.22))), hotter(tint), edge(heat.sub(0.55)))
  return { geometry, material, data: {} }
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
/** How an effect piece looks t (0-1) into its short life. */
type Play = (piece: Piece, t: number) => void

const ROOM = 10

export function createStrikes(stage: Stage, { emit }: Particles) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const pools: Piece[][] = []

  function pool({ geometry, material, data, order = 0 }: { geometry: THREE.BufferGeometry | null; material: THREE.Material; data: object; order?: number }, count: number, shapes?: THREE.BufferGeometry[]): Piece[] {
    const pieces = Array.from({ length: count }, (_, i) => {
      const shape = geometry ?? shapes?.[i % shapes.length]
      const piece = shape ? new THREE.Mesh(shape, material) : new THREE.Sprite(material as never)
      Object.assign(piece.userData, data, { color: fire, play: null, age: 0, seconds: 1 })
      piece.frustumCulled = false
      piece.renderOrder = order
      piece.scale.setScalar(1e-4)
      stage.scene.add(piece)
      return piece
    })
    pools.push(pieces)
    return pieces
  }
  const orb = orbPiece()
  const orbs = pool(orb, 14), embers = pool(orb, 6), domes = pool(orb, 3)
  const bursts = pool(burstPiece(), 5), rings = pool(ringPiece(), 12), funnels = pool(funnelPiece(), 6)
  const spears = pool(spearPiece(), 8), boulders = pool(boulderPiece(), 8), blades = pool(bladePiece(), 6)
  const bolts = pool(boltPiece(), 10, [boltGeometry(), boltGeometry(), boltGeometry(), boltGeometry()])
  // Everything is drawn invisibly small for a few frames, so its shaders are ready before the first cast.
  let warming = 4

  // ---- flights ----

  interface Flight {
    busy: boolean
    /** Which launch this is. Outdated handles do nothing, and the lowest is the oldest. */
    serial: number
    move: Move
    grade: Grade
    to: THREE.Object3D
    /** From a hand, not thrown back. */
    launched: boolean
    /** Moves with the spell. Its position is the centre of the effect. */
    mark: THREE.Object3D
    core: THREE.Vector3
    previous: THREE.Vector3
    from: THREE.Vector3
    target: THREE.Vector3
    /** Straight to the target, with two directions across it. */
    aim: THREE.Vector3
    side: THREE.Vector3
    up: THREE.Vector3
    /** Where it is really going right now. */
    heading: THREE.Vector3
    age: number
    seconds: number
    travelled: number
    stage: number
    /** 1 as it is thrown back, 0 once it has turned round. */
    flip: number
    /** How large it may get at the target: less when that is close to the camera, so the view stays clear. */
    near: number
    body: Piece | null
    aura: Piece | null
    debt: number[]
  }

  interface Move {
    color: THREE.Color
    begin(f: Flight): void
    /** t runs 0-1 over the flight, stays 1 while the spell waits, and must leave core at the target. */
    fly(f: Flight, t: number): void
    /** The burst, wherever it is by now. */
    land(f: Flight, at: THREE.Vector3): void
    /** Just before it is thrown back. */
    turn?(f: Flight): void
  }

  const vector = () => new THREE.Vector3()
  const sky = vector(), v = vector(), w = vector(), u = vector(), across = vector()
  const basis = new THREE.Matrix4(), q = new THREE.Quaternion()
  const FLAT = new THREE.Quaternion().setFromAxisAngle(X, -Math.PI / 2)
  const eye = () => stage.camera.matrixWorld.elements
  const towardsEye = (at: THREE.Vector3) => v.fromArray(eye(), 12).sub(at).normalize()
  const nearness = (at: THREE.Vector3) => Math.min(1, Math.max(0.5, v.fromArray(eye(), 12).distanceTo(at) / 9))

  /** A free piece, visible from now on. A crowded pool gives up a fading effect first, then bursts its oldest flight. */
  function take(pieces: Piece[], color = fire): Piece {
    let piece = pieces.find((p) => !p.visible || p.scale.x === 1e-4) ?? pieces.find((p) => p.userData.play)
    if (!piece) {
      const [oldest] = flights.filter((f) => f.busy && (pieces.includes(f.body!) || pieces.includes(f.aura!))).sort((a, b) => a.serial - b.serial)
      if (!oldest) return pieces[0]
      end(oldest)
      piece = pieces.find((p) => !p.visible || p.userData.play)!
    }
    piece.visible = true
    piece.userData.color = color
    piece.userData.play = null
    return piece
  }

  function animate(piece: Piece, seconds: number, play: Play, delay = 0) {
    const d = piece.userData
    d.age = -delay
    d.seconds = seconds
    d.play = play
    if (delay) piece.scale.setScalar(1e-5)
  }

  // ---- what every burst is made of ----

  const ringPlay: Play = ({ userData: d, scale }, t) => {
    d.t = d.inward ? 1 - t : t
    scale.setScalar(d.size * Math.max(0.04, 1 - (1 - d.t) ** 2.6))
  }
  function ring(at: THREE.Vector3, facing: THREE.Quaternion, color: THREE.Color, size: number, seconds: number, inward = false, delay = 0) {
    const piece = take(rings, color), d = piece.userData
    piece.position.copy(at)
    piece.quaternion.copy(facing)
    d.seed = Math.random()
    d.size = size
    d.inward = inward
    d.t = inward ? 1 : 0
    animate(piece, seconds, ringPlay, delay)
  }

  let whiteUntil = 0
  const flashPlay: Play = ({ userData: d }, t) => {
    if (d.shown++) d.white = 0
    d.t = t
  }
  function flash(at: THREE.Vector3, color: THREE.Color, size: number, seconds = 0.28) {
    const piece = take(bursts, color), d = piece.userData, now = performance.now()
    piece.position.copy(at).addScaledVector(towardsEye(at), 0.7)
    piece.scale.setScalar(size)
    d.seed = Math.random() * 50
    d.shown = d.t = 0
    // One white frame, on big bursts only, and never more than three a second.
    d.white = !calm.matches && size > 1.4 && now > whiteUntil ? 1 : 0
    if (d.white) whiteUntil = now + 340
    animate(piece, seconds, flashPlay)
  }

  const domePlay: Play = ({ userData: d, scale }, t) => {
    scale.setScalar(d.size * (0.35 + 0.65 * (1 - (1 - t) ** 3)))
    d.time = 20 + t * 0.7
    d.heat = d.warmth * 0.3 + 0.08 - t * 1.05
    d.erode = ramp(t, 0.12, 0.95)
  }
  function dome(at: THREE.Vector3, color: THREE.Color, size: number, heat: number, seconds = 0.45) {
    const piece = take(domes, color), d = piece.userData
    piece.position.copy(at)
    piece.quaternion.copy(stage.camera.quaternion)
    d.tail = 0
    d.size = size
    d.warmth = heat
    animate(piece, seconds, domePlay)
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
      const a = (i / count) * TAU * 3 + rand(0.3), out = speed * (0.45 + Math.random() * 0.55)
      emit(style, at.x + rand(0.2), at.y + rand(0.3), at.z + rand(0.2), Math.cos(a) * out, rand(1.5) + 0.4, Math.sin(a) * out, scale, 0.03 + Math.random() * 0.08)
    }
  }

  const boltPlay: Play = ({ userData: d }, t) => { d.t = t * t }
  function bolt(ax: number, ay: number, az: number, bx: number, by: number, bz: number, wide: number, seconds: number, delay = 0) {
    const piece = take(bolts, volt), d = piece.userData
    u.set(ax, ay, az)
    v.set(bx, by, bz).sub(u)
    d.long = v.length()
    v.normalize()
    w.fromArray(eye(), 12).sub(u).cross(v).normalize()
    if (Math.random() < 0.5) w.negate()
    basis.makeBasis(w, v, across.crossVectors(w, v))
    piece.quaternion.setFromRotationMatrix(basis)
    piece.position.copy(u)
    piece.scale.setScalar(1)
    d.wide = wide
    d.seed = Math.random() * 50
    animate(piece, seconds, delay ? lateBolt : boltPlay, delay)
  }
  const lateBolt: Play = (piece, t) => {
    piece.scale.setScalar(1)
    boltPlay(piece, t)
  }

  // The light of a burst outlives its flight.
  const glows = Array.from({ length: 4 }, () => ({ at: vector(), color: fire, power: 0, age: 1 }))
  let nextGlow = 0

  /** What the larger strikes share: light, shockwaves, and golden stars for a perfect rune. Returns the size of the burst. */
  function impact(f: Flight, at: THREE.Vector3, reach: number): number {
    const { grade, move: { color } } = f, size = grade.size * nearness(at)
    const glow = glows[nextGlow++ % glows.length]
    glow.at.copy(at)
    glow.color = color
    glow.power = grade.light * Math.min(1, reach / 2)
    glow.age = 0
    if (reach > 1.5 && at.y < 2) ring(u.set(at.x, 0.06, at.z), FLAT, color, reach * size, 0.45)
    ring(u.copy(at).addScaledVector(towardsEye(at), 0.6), stage.camera.quaternion, color, reach * size * 0.6, 0.32)
    spray(STARS, at, grade.stars * Math.min(1, reach / 2), 2, 8 * size, 0.4, nearness(at))
    return size
  }

  // ---- what the flights are made of ----

  const enum Shed { flame, spark, smoke, chip, extra }
  const due = (f: Flight, key: Shed, rate: number) => {
    const total = f.debt[key] + rate * clock.dt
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

  /** Move core along the line to the target, bowed out sideways and up in between. */
  function arc(f: Flight, along: number, side: number, up: number) {
    const bow = Math.sin(Math.PI * along)
    f.core.lerpVectors(f.from, f.target, along).addScaledVector(f.side, bow * side)
    f.core.y += bow * up
  }

  /** Point a piece where it is going. Thrown back, it tumbles round first. */
  function orient(piece: Piece, f: Flight, direction = f.heading, roll = 0) {
    piece.position.copy(f.core)
    piece.quaternion.setFromUnitVectors(Z, direction)
    if (f.flip > 0) piece.quaternion.multiply(q.setFromAxisAngle(X, f.flip * Math.PI))
    if (roll) piece.quaternion.multiply(q.setFromAxisAngle(Z, roll))
  }

  /** Shed particles along the stretch just flown, drifting back at the given speed (negative runs ahead). */
  function shed(f: Flight, key: Shed, rate: number, style: Style, scale: number, spread: number, back: number, wild = 0.7) {
    for (let i = due(f, key, rate); i > 0; i--) {
      v.lerpVectors(f.previous, f.core, Math.random())
      emit(style, v.x + rand(spread), v.y + rand(spread), v.z + rand(spread), -f.heading.x * back + rand(wild), -f.heading.y * back + rand(wild), -f.heading.z * back + rand(wild), scale)
    }
  }

  /** The mark of a perfect rune on every strike: two golden threads winding around its path. */
  function threads(f: Flight, radius: number) {
    if (!f.grade.stars) return
    const length = f.previous.distanceTo(f.core), steps = Math.min(12, Math.ceil(length / 0.12))
    for (let i = 0; i < steps * 2; i++) {
      const k = (i >> 1) / steps
      v.lerpVectors(f.previous, f.core, k)
      const a = (f.travelled + length * k) * 3.6 + (i % 2) * Math.PI
      v.addScaledVector(f.side, Math.cos(a) * radius).addScaledVector(f.up, Math.sin(a) * radius)
      emit(HELIX, v.x, v.y, v.z, 0, 0, 0)
    }
  }

  function flame(piece: Piece, size: number, tail: number, heat: number) {
    const d = piece.userData
    piece.scale.setScalar(size)
    d.time = clock.time
    d.tail = tail
    d.heat = heat
    d.erode = 0
  }

  /** The end of a funnel: it opens out, tears and is gone. */
  const unwind: Play = ({ userData: d }, t) => {
    const out = 1 - (1 - t) ** 3
    d.time = clock.time
    d.cut = d.cut0 + t * 0.75
    d.wide = d.wide0 * (1 + 1.1 * out)
    d.thin = d.thin0 + d.wide0 * out
    d.tall = d.tall0 * (1 + 0.35 * out)
  }
  function letGo(piece: Piece, seconds: number) {
    const d = piece.userData
    d.cut0 = d.cut
    d.wide0 = d.wide
    d.thin0 = d.thin
    d.tall0 = d.tall
    piece.visible = true
    animate(piece, seconds, unwind)
  }

  /** Ember and each spark of a volley: a fireball small enough to be thrown all the time. */
  function spark(f: Flight, t: number, radius: number, side: number, up: number) {
    const { ball, count, heat } = f.grade
    arc(f, 0.5 * t + 0.5 * t * t, side, up)
    orient(f.body!, f)
    flame(f.body!, radius * ball, 1.7, heat + 0.12)
    shed(f, Shed.flame, 55 * count, TAIL, 0.55 * ball, radius * 0.5, 1.5)
    shed(f, Shed.spark, 30 * count, SHED, 1, radius, 1)
    threads(f, 0.34)
  }
  function pop(f: Flight, at: THREE.Vector3, size: number) {
    const { count } = f.grade, big = impact(f, at, 1.4 * size)
    flash(at, fire, 1.9 * size * big, 0.22)
    spray(BLAZE, at, 6 * count, 1.5, 5 * big, 0.5, 0.6 * big)
    spray(SPRAY, at, 24 * count, 3, 11 * big, 0.15, 0.85)
  }
  const holdOrb = (f: Flight) => { f.body = take(orbs) }

  /** Things flung round the foot and rim of the firestorm. */
  function swirl(f: Flight, key: Shed, rate: number, style: Style, low: number, high: number, spin: number, climb: number, scale: number) {
    const { thin, wide, tall } = f.body!.userData
    for (let i = due(f, key, rate); i > 0; i--) {
      const h = low + Math.random() * (high - low), a = Math.random() * TAU, r = lerp(thin, wide, h ** 1.35) * 1.08
      const x = Math.cos(a), z = Math.sin(a)
      emit(style, f.core.x + x * r, h * tall, f.core.z + z * r, -z * spin + x + f.aim.x * 3, climb, x * spin + z, scale)
    }
  }

  /** Grit and stones that run the whole length of the sandblast, faster than its front. */
  function stream(f: Flight, key: Shed, rate: number, style: Style, spread: number, speed: number, scale: number) {
    for (let i = due(f, key, rate); i > 0; i--) {
      const k = Math.random(), r = spread * f.grade.size * (0.25 + k)
      v.lerpVectors(f.from, f.core, k)
      emit(style, v.x + rand(r), v.y + rand(r), v.z + rand(r), f.aim.x * speed + rand(1), f.aim.y * speed + rand(1) + 0.4, f.aim.z * speed + rand(1), scale)
    }
  }

  /** Blown on past the target in a cone. */
  function blow(f: Flight, at: THREE.Vector3, style: Style, count: number, speed: number, scale: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU, open = Math.random() * 0.75, go = speed * (0.35 + Math.random() * 0.65)
      v.copy(f.aim).addScaledVector(f.side, Math.cos(a) * open).addScaledVector(f.up, Math.sin(a) * open + 0.15).multiplyScalar(go)
      emit(style, at.x + rand(0.3), at.y + rand(0.4), at.z + rand(0.3), v.x, v.y, v.z, scale * (0.7 + Math.random() * 0.6))
    }
  }

  const shatter = (f: Flight, at: THREE.Vector3, count: number, speed: number, scale: number) => {
    // Splinters keep some of the spear's speed.
    for (let i = 0; i < count; i++) {
      v.set(rand(1), rand(1) + 0.35, rand(1)).normalize().multiplyScalar(speed * (0.4 + Math.random())).addScaledVector(f.aim, 2)
      emit(CRYSTAL, at.x, at.y, at.z, v.x, v.y, v.z, (0.6 + Math.random() * 0.9) * scale)
    }
  }

  /** Where a spell from above starts. Above the player it hangs further out and lower, or the camera would never see it. */
  function overhead(f: Flight, out: number, high: number) {
    const close = f.near < 0.8 ? 1 : 0
    sky.subVectors(f.from, f.target).setY(0).setLength(out + close * 1.9).add(f.target)
    sky.y = high - close * 1.1
  }

  const MOVES: Record<string, Move> = {
    'ember': {
      color: fire,
      begin: holdOrb,
      fly: (f, t) => spark(f, t, 0.2, 0.15, 0.28),
      land: (f, at) => pop(f, at, 1),
    },

    'ember-volley': {
      color: fire,
      begin: holdOrb,
      // Left, right and over the top.
      fly: (f, t) => spark(f, t, 0.22, f.serial % 3 - 1, f.serial % 3 === 1 ? 1.1 : 0.3),
      land: (f, at) => pop(f, at, 1.1),
    },

    'frost-shard': {
      color: ice,
      begin(f) { f.body = take(spears, ice) },
      fly(f, t) {
        const { ball, count } = f.grade, body = f.body!
        arc(f, t, -0.12, 0.1)
        orient(body, f, f.heading, clock.time * 14)
        // Stout, so that it still shows a shape when it comes straight at the camera.
        body.scale.set(2.1 * ball, 2.1 * ball, 0.95 * ball)
        shed(f, Shed.spark, 45 * count, RIME, 0.9, 0.08, 4)
        shed(f, Shed.extra, 26, GLINT, 0.9 * ball, 0.06, 0.5)
        threads(f, 0.3)
      },
      land(f, at) {
        const { count } = f.grade, big = impact(f, at, 1.3)
        flash(at, ice, 1.7 * big, 0.2)
        shatter(f, at, 13 * count, 4.5, 0.75 * big)
        spray(RIME, at, 18 * count, 3, 10 * big, 0.12)
      },
    },

    'stone-shot': {
      color: MAGIC.earth,
      begin(f) {
        f.body = take(boulders, MAGIC.earth)
        f.body.userData.pale = 1
      },
      fly(f, t) {
        const { ball, count } = f.grade, body = f.body!
        arc(f, t, 0.1, 0.55)
        body.position.copy(f.core)
        body.rotation.set(clock.time * 9, clock.time * 4, f.flip * 3)
        body.scale.setScalar(0.25 * ball)
        shed(f, Shed.smoke, 24 * count, DUST, 0.5 * ball, 0.12, 0.8)
        shed(f, Shed.chip, 12 * count, STONE, 0.5, 0.15, 1.5)
        shed(f, Shed.spark, 26 * count, GRIT, 0.8, 0.2, 2)
        threads(f, 0.42)
      },
      land(f, at) {
        const { count } = f.grade, big = impact(f, at, 1.6)
        flash(at, sand, 1.8 * big, 0.2)
        blow(f, at, STONE, 14 * count, 7, 0.95 * big)
        spray(GRIT, at, 18 * count, 3, 9 * big, 0.3)
        billow(DUST, at, 6 * count, 3.4 * big, 0.7 * big)
      },
    },

    'gust-blade': {
      color: wind,
      begin(f) { f.body = take(blades, wind) },
      fly(f, t) {
        const { ball, count } = f.grade, body = f.body!, spin = clock.time * 21
        arc(f, t, 0.45, 0.12)
        orient(body, f, f.heading, spin)
        body.scale.setScalar(0.46 * ball * Math.min(1, 0.35 + t * 4))
        // Streaks thrown from the tip of the blade, so its path is a corkscrew.
        for (let i = due(f, Shed.spark, 48 * count); i > 0; i--) {
          v.lerpVectors(f.previous, f.core, Math.random()).addScaledVector(f.side, Math.cos(spin) * 0.42 * ball).addScaledVector(f.up, Math.sin(spin) * 0.42 * ball)
          emit(GALE, v.x, v.y, v.z, -f.aim.x * 3, -Math.sin(spin) * 2, -f.aim.z * 3)
        }
        threads(f, 0.55)
      },
      land(f, at) {
        const { count } = f.grade, big = impact(f, at, 1.5)
        flash(at, wind, 1.7 * big, 0.2)
        spray(GALE, at, 26 * count, 4, 13 * big, 0.1, 1.5)
        spray(VEER, at, 7 * count, 2, 6 * big, 0.4)
      },
    },

    'wisp': {
      color: ghost,
      begin(f) { f.body = take(orbs, ghost) },
      fly(f, t) {
        const { ball, count, heat } = f.grade, now = clock.time, body = f.body!
        const loose = Math.sin(Math.PI * t)
        // It strays from side to side and bobs, but always ends up where it was sent.
        f.core.lerpVectors(f.from, f.target, t * 0.8 + t * t * 0.2).addScaledVector(f.side, Math.sin(t * TAU * 1.4) * 0.62 * loose)
        f.core.y += (0.3 + Math.sin(t * TAU * 2.3) * 0.2) * loose + Math.sin(now * 2.6) * 0.03
        // Its flame trails upwards and behind, like a lantern being carried.
        orient(body, f, w.copy(f.heading).multiplyScalar(0.75).addScaledVector(Y, -0.65).normalize())
        flame(body, 0.27 * ball * (1 + 0.07 * Math.sin(now * 5.3)), 1.6, heat - 0.2 + 0.08 * Math.sin(now * 3.7))
        shed(f, Shed.flame, 34 * count, VIOLET, 1.15 * ball, 0.12, 0.5, 0.22)
        // Three motes keep it company, each leaving a dotted line.
        for (let i = due(f, Shed.extra, 54); i > 0; i--) {
          const k = i + Math.floor(now * 54) % 3, a = now * 2.8 + k * TAU / 3, r = (0.46 + 0.08 * Math.sin(now * 2 + k)) * ball
          v.copy(f.core).addScaledVector(f.side, Math.cos(a) * r).addScaledVector(f.up, Math.sin(a) * r * 0.8).addScaledVector(f.aim, Math.sin(a) * 0.2)
          emit(MOTE, v.x, v.y, v.z, 0, 0, 0)
        }
        threads(f, 0.7)
      },
      land(f, at) {
        const { count, heat } = f.grade, big = impact(f, at, 2.4)
        flash(at, ghost, 2.6 * big)
        dome(at, ghost, 0.62 * big, heat + 0.1)
        spray(PETAL, at, 14 * count, 1.5, 5.5 * big, 0.25, big)
        spray(MOTE, at, 26 * count, 2, 9 * big, 0.3, 1.5)
      },
    },

    'fireball': {
      color: fire,
      begin: holdOrb,
      fly(f, t) {
        const { grade } = f, weak = grade.heat < 0, radius = 0.36 * grade.ball
        const wobble = weak ? Math.sin(t * 19) * 0.09 * (1 - t) : 0
        arc(f, 0.35 * t + 0.65 * t ** 2.3, 0.25, 0.42)
        f.core.addScaledVector(f.side, wobble)
        f.core.y += wobble
        shed(f, Shed.smoke, weak ? 34 : 20, TRAIL, grade.ball * (weak ? 1.7 : 1), radius * 0.5, 0.6)
        shed(f, Shed.flame, 95 * grade.ball, TAIL, grade.ball, radius * 0.55, 2)
        shed(f, Shed.spark, 70 * grade.count, SHED, grade.ball, radius * 0.8, 1)
        threads(f, 0.62)
        orient(f.body!, f)
        flame(f.body!, radius * (weak ? 0.8 + 0.3 * Math.sin(clock.time * 60) : 1), lerp(0.9, weak ? 0.9 : 1.7 + grade.heat, Math.min(1, t * 4)), grade.heat)
      },
      land(f, at) {
        const { heat, count } = f.grade, big = impact(f, at, 2.9)
        flash(at, fire, 3.3 * big)
        dome(at, fire, 0.8 * big, heat)
        billow(PUFF, at, 8 * count, 5 * big, big)
        spray(BLAZE, at, 14 * count, 2 * big, 7 * big, 0.5, big)
        spray(SPRAY, at, 56 * count, 4 * big, 16 * big, 0.13, big)
      },
    },

    'firestorm': {
      color: fire,
      begin(f) {
        f.body = take(funnels)
        f.body.userData.rush = 0.7
        f.body.userData.cut = f.grade.heat < 0 ? 0.52 : 0.4
      },
      fly(f, t) {
        const { grade } = f, body = f.body!, d = body.userData
        const size = grade.size * lerp(1, f.near, t) * (f.launched ? 0.18 + 0.82 * ramp(t, 0, 0.45) : 1)
        f.core.lerpVectors(f.from, f.target, 0.25 * t + 0.75 * t ** 1.7).addScaledVector(f.side, Math.sin(t * TAU) * 0.9 * (1 - t))
        body.position.set(f.core.x, 0, f.core.z)
        body.quaternion.setFromUnitVectors(Y, v.copy(f.aim).setY(0).multiplyScalar(-0.22 * (1 - t)).add(Y).normalize())
        body.scale.setScalar(1)
        d.time = clock.time
        d.thin = 0.22 * size
        d.wide = 1.15 * size
        d.tall = 3.7 * size
        d.sway = 0.28 * size
        swirl(f, Shed.flame, 60 * grade.count, BLAZE, 0.1, 1, 5, 2, 0.95 * size)
        swirl(f, Shed.spark, 85 * grade.count, SPRAY, 0, 1, 8, 6, 0.8)
        swirl(f, Shed.chip, 20 * grade.count, STONE, 0, 0.25, 5, 4, 1.1 * size)
        swirl(f, Shed.smoke, grade.heat < 0 ? 26 : 12, PUFF, 0, 0.1, 3, 0.5, 0.7 * size)
        threads(f, 1.3 * size)
      },
      land(f, at) {
        const { count } = f.grade, big = impact(f, at, 3.4)
        flash(at, fire, 2.8 * big)
        letGo(f.body!, 0.45)
        for (let i = 0; i < 26 * count; i++) {
          const a = Math.random() * TAU, r = Math.random() * 0.8 * big, out = 2 + Math.random() * 3
          emit(BLAZE, at.x + Math.cos(a) * r, Math.random() * 1.6, at.z + Math.sin(a) * r, Math.cos(a) * out, 5 + Math.random() * 9 * big, Math.sin(a) * out, 1.25 * big)
        }
        spray(SPRAY, at, 60 * count, 5, 17 * big, 0.2, 1, 5)
        billow(PUFF, at, 8 * count, 6 * big, big)
      },
    },

    'ice-lance': {
      color: ice,
      begin(f) { f.body = take(spears, ice) },
      fly(f, t) {
        const { ball, count } = f.grade, body = f.body!, long = 2.6 * ball
        // The windup has formed it: a breath of recoil, then it is gone. Core is its middle, and its tip does the hitting.
        w.copy(f.target).addScaledVector(f.aim, -long * 0.45)
        f.core.lerpVectors(f.from, w, t ** 1.35).addScaledVector(f.aim, -0.4 * Math.sin(Math.PI * Math.min(1, t * 3)) * (1 - t))
        orient(body, f, f.aim, t * 7 + clock.time * 2)
        body.scale.set(long * 1.25, long * 1.25, long * (f.launched ? 0.5 + 0.5 * ramp(t, 0, 0.2) : 1))
        shed(f, Shed.extra, 34 * count, GLINT, ball, 0.3 * ball, 0.5)
        shed(f, Shed.smoke, 28 * count + 12, MIST, 0.5 + ball * 0.4, 0.08, 0.5)
        shed(f, Shed.spark, 110 * count, RIME, 1, 0.2 * ball, 6)
        // Hoops of broken air mark how fast it goes.
        if (t > 0.1 + f.stage * 0.3 && f.stage < 3) {
          f.stage++
          ring(f.core, q.setFromUnitVectors(Z, f.aim), ice, (0.6 + f.stage * 0.15) * ball, 0.3)
        }
        threads(f, 0.45)
      },
      land(f, at) {
        const { count, ball } = f.grade
        at.addScaledVector(f.aim, 2.6 * ball * 0.45)
        const big = impact(f, at, 2.7)
        flash(at, ice, 3.4 * big)
        shatter(f, at, 30 * count, 5.5 * big, big)
        spray(GLINT, at, 16 * count, 2, 9 * big, 0.5, 1.5 * big)
        spray(RIME, at, 40 * count, 5, 15 * big, 0.1, 1.2)
        billow(FROST, at, 7 * count, 5 * big, big)
      },
    },

    'sandblast': {
      color: sand,
      begin(f) {
        const d = (f.body = take(funnels, sand)).userData
        d.rush = 2.6
        d.sway = 0.1
        d.cut = f.grade.heat < 0 ? 0.55 : 0.44
      },
      fly(f, t) {
        const { grade } = f, body = f.body!, d = body.userData, big = grade.size * lerp(1, f.near, t)
        f.core.lerpVectors(f.from, f.target, t ** 1.3)
        const length = f.from.distanceTo(f.core)
        body.position.copy(f.from)
        body.quaternion.setFromUnitVectors(Y, f.aim)
        body.scale.setScalar(1)
        d.time = clock.time
        d.tall = Math.max(0.05, length)
        d.thin = 0.1 * big
        d.wide = Math.min(0.75, 0.15 + length * 0.12) * big
        stream(f, Shed.spark, 170 * grade.count, GRIT, 0.55, 15, 1)
        stream(f, Shed.chip, 45 * grade.count, STONE, 0.5, 9, 0.6 + big * 0.5)
        shed(f, Shed.smoke, 34 * grade.count + 8, DUST, 0.8 * big, 0.35 * big, -2.5, 1.5)
        threads(f, 0.95 * big)
      },
      land(f, at) {
        const { count } = f.grade, big = impact(f, at, 2.7)
        flash(at, sand, 2.3 * big)
        letGo(f.body!, 0.3)
        blow(f, at, DUST, 10 * count, 9 * big, 1.1 * big)
        blow(f, at, GRIT, 60 * count, 18 * big, 1.2)
        blow(f, at, STONE, 22 * count, 10, 1.2 * big)
        spray(GRIT, at, 30 * count, 4, 13 * big, 0.3, 1.2)
        billow(DUST, at, 5 * count, 4 * big, big)
      },
    },

    'meteor': {
      color: fire,
      begin(f) { f.aura = take(orbs) },
      turn(f) { f.stage = 0 },
      fly(f, t) {
        const { grade } = f, aura = f.aura!
        const climb = f.launched ? 0.25 : 0, k = climb ? Math.max(0, (t - climb) / (1 - climb)) : t
        if (f.launched) overhead(f, 6.4, 7.8)
        else sky.copy(f.from)
        if (t < climb) {
          // The call: a spark thrown straight up from the hand.
          const rise = t / climb
          f.core.copy(f.from).addScaledVector(f.aim, rise * 0.8)
          f.core.y += rise * rise * 8
          orient(aura, f, Y)
          flame(aura, 0.2 * grade.ball, 2, grade.heat + 0.2)
          shed(f, Shed.spark, 140 * grade.count, SHED, 1.2, 0.15, 1)
          shed(f, Shed.flame, 60, TAIL, 0.5 * grade.ball, 0.1, 0.5)
          return
        }
        if (!f.stage) {
          f.stage = 1
          f.body ??= take(boulders)
          f.body.userData.pale = 0
          f.previous.copy(sky)
          if (f.launched) ring(u.set(f.target.x, 0.07, f.target.z), FLAT, fire, 2.4 * grade.size, 0.75, true)
        }
        const body = f.body!, radius = 0.78 * grade.ball * lerp(1, f.near, k)
        f.core.lerpVectors(sky, f.target, k ** 1.5)
        if (!f.launched) f.core.y += Math.sin(Math.PI * k) * 0.7
        w.subVectors(f.target, sky).normalize()
        body.position.copy(f.core)
        body.rotation.set(clock.time * 5, clock.time * 3, 0)
        body.scale.setScalar(radius)
        // The fire sits behind the rock, so its dark face stays in front.
        orient(aura, f, w)
        aura.position.addScaledVector(w, -radius * 0.8)
        flame(aura, radius * 1.15, 2.6, grade.heat * 0.4 - 0.12)
        shed(f, Shed.flame, 100 * grade.count + 20, TAIL, 1.9 * radius, radius * 0.8, 5)
        shed(f, Shed.smoke, 26, TRAIL, 3 * radius, radius * 0.7, 1)
        shed(f, Shed.spark, 90 * grade.count, SHED, 1.6, radius, 3)
        shed(f, Shed.chip, 20 * grade.count, STONE, 1.5 * radius, radius, 3)
        threads(f, radius * 1.6)
      },
      land(f, at) {
        const { count, heat } = f.grade
        if (!f.stage) return pop(f, at, 1)
        const big = impact(f, at, 3.8)
        flash(at, fire, 4.6 * big, 0.32)
        dome(at, fire, 1.25 * big, heat + 0.1, 0.5)
        ring(u.set(at.x, 0.08, at.z), FLAT, fire, 3 * big, 0.45, false, 0.1)
        const foot = Math.min(at.y, 0.55)
        for (let i = 0; i < 34 * count; i++) {
          const a = Math.random() * TAU, out = 1.5 + Math.random() * 6 * big
          emit(SLAG, at.x + rand(0.4), foot, at.z + rand(0.4), Math.cos(a) * out, 3 + Math.random() * 7 * big, Math.sin(a) * out, (0.4 + Math.random() * 1.1) * big)
        }
        billow(PUFF, u.copy(at).setY(foot), 13 * count, 9.5 * big, 1.5 * big)
        spray(BLAZE, at, 22 * count, 3, 11 * big, 0.5, 1.5 * big, 3)
        spray(SPRAY, at, 80 * count, 6, 20 * big, 0.13, 1.4, 3)
      },
    },

    'thunderhead': {
      color: volt,
      begin(f) { f.aura = take(orbs, volt) },
      turn(f) {
        // Caught on its way down: it jumps from the cloud to the guard, and from there back as ball lightning.
        if (f.launched) bolt(f.core.x, f.core.y, f.core.z, f.target.x, f.target.y, f.target.z, 0.2, 0.25)
        f.core.copy(f.target)
      },
      fly(f, t) {
        const { grade } = f, aura = f.aura!, big = grade.size * f.near, k = f.launched ? Math.min(1, t / 0.3) : t
        overhead(f, 0.01, 4.75)
        if (f.launched) {
          f.core.lerpVectors(f.from, sky, k)
          f.core.y += Math.sin(Math.PI * k) * 0.6
        } else arc(f, t, 0.3, 0.3)
        aura.visible = !f.launched || k < 1
        orient(aura, f)
        flame(aura, (f.launched ? 0.24 : 0.32) * grade.ball, 1.8, grade.heat + 0.3)
        if (aura.visible) {
          shed(f, Shed.spark, 150 * grade.count, ARC, 1, 0.15, 1, 2.5)
          threads(f, 0.4)
        }
        if (!f.launched) {
          if (t > f.stage * 0.2) {
            f.stage++
            bolt(f.core.x, f.core.y, f.core.z, f.core.x + rand(0.8), f.core.y + rand(0.8), f.core.z + rand(0.8), 0.05, 0.12)
          }
          return
        }
        if (t > 0.05) for (let i = due(f, Shed.smoke, 62 * (0.45 + 0.55 * big)); i > 0; i--) {
          const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 1.8 * big
          emit(CLOUD, sky.x + Math.cos(a) * r, sky.y + rand(0.3) * big + (1 - r / (2 * big)) * 0.35, sky.z + Math.sin(a) * r * 0.6, -Math.cos(a) * 0.6, 0, -Math.sin(a) * 0.6, 0.35 + 0.65 * big)
        }
        if (t < 0.35) return
        // Rain and flickers under the belly of the cloud.
        for (let i = due(f, Shed.extra, 60 * grade.count); i > 0; i--) emit(RAIN, sky.x + rand(1.7 * big), sky.y - 0.4, sky.z + rand(1), rand(0.2), -6, 0)
        if (t > 0.4 + f.stage * 0.25) {
          f.stage++
          const x = sky.x + rand(0.7) * big
          bolt(x - 1.3 * big, sky.y - 0.1, sky.z + 0.7, x + 0.9 * big, sky.y - 0.55 * big, sky.z + 0.7, 0.05, 0.12)
        }
      },
      land(f, at) {
        const { count, heat } = f.grade, above = f.launched && f.age >= f.seconds * 0.5
        const { x, y, z } = at
        if (above) at.copy(f.target)
        const big = impact(f, at, above ? 3.6 : 2.4), foot = above ? 0.05 : at.y
        flash(at, volt, 2.8 * big, 0.26)
        if (above) {
          bolt(x, y, z, at.x, foot, at.z, 0.32 * big, 0.4)
          if (heat >= 0) {
            for (const way of [-1, 1]) bolt(x + way * 0.7 * big, y, z, at.x + way * (0.9 + Math.random()) * big, 0.05, at.z + rand(0.9), 0.08 * big, 0.28)
            // One more stroke while the first still hangs in the air.
            bolt(x, y, z, at.x, foot, at.z, 0.22 * big, 0.28, 0.14)
          }
        }
        // Charge crawling away over the ground.
        for (let i = 0; i < 50 * count; i++) {
          const a = Math.random() * TAU, out = (4 + Math.random() * 11) * big
          emit(ARC, at.x, foot + 0.08, at.z, Math.cos(a) * out, Math.random() * 2.5, Math.sin(a) * out, 1.4)
        }
        spray(ARC, at, 45 * count, 5, 18 * big, 0.12, 1.5)
      },
    },
  }

  const flights: Flight[] = Array.from({ length: ROOM }, () => {
    const mark = new THREE.Object3D()
    stage.scene.add(mark)
    return {
      busy: false, serial: 0, move: MOVES.ember, grade: TIERS.steady, to: mark, launched: true, mark, core: mark.position, previous: vector(), from: vector(), target: vector(),
      aim: vector(), side: vector(), up: vector(), heading: vector(), age: 0, seconds: 1, travelled: 0, stage: 0, flip: 0, near: 1, body: null, aura: null, debt: [0, 0, 0, 0, 0],
    }
  })
  let launches = 0

  /** Stop short of the middle of the body, on the side facing the spell. */
  function track(f: Flight) {
    f.to.getWorldPosition(f.target)
    f.target.addScaledVector(w.subVectors(f.target, f.from).normalize(), -0.3)
  }

  function head(f: Flight, to: THREE.Object3D, seconds: number) {
    f.from.copy(f.core)
    f.previous.copy(f.core)
    f.to = to
    f.seconds = Math.max(seconds, 1e-3)
    f.age = 0
    track(f)
    face(f, v.subVectors(f.target, f.from))
    f.heading.copy(f.aim)
    f.near = nearness(f.target)
  }

  const landing = vector()
  function end(f: Flight) {
    f.busy = false
    if (f.body) f.body.visible = false
    if (f.aura) f.aura.visible = false
    f.move.land(f, landing.copy(f.core))
    f.body = f.aura = null
  }

  return {
    embers, take, ring, flame, spray, burst: flash,

    launch(from: THREE.Object3D, spell: Spell, to: THREE.Object3D, tier: Tier, seconds: number): Bolt {
      let f = flights.find((other) => !other.busy)
      if (!f) {
        f = flights.reduce((a, b) => (a.serial < b.serial ? a : b))
        end(f)
      }
      const serial = ++launches, flight = f
      flight.serial = serial
      flight.move = MOVES[spell.id]
      flight.grade = TIERS[tier]
      flight.launched = true
      flight.travelled = flight.stage = flight.flip = 0
      from.getWorldPosition(flight.core)
      head(flight, to, seconds)
      flight.move.begin(flight)
      flight.busy = true
      return {
        object: flight.mark,
        burst() { if (flight.busy && flight.serial === serial) end(flight) },
        turn(back, time) {
          if (!flight.busy || flight.serial !== serial) return
          flight.move.turn?.(flight)
          flight.launched = false
          flight.flip = 1
          head(flight, back, time)
          const { color } = flight.move
          flash(flight.core, color, 1.35 * flight.near, 0.16)
          ring(flight.core, stage.camera.quaternion, color, 1.1 * flight.near, 0.22)
          spray(STARS, flight.core, 8, 3, 7, 0.2, 0.7)
        },
      }
    },

    update() {
      if (warming > 0) {
        if (--warming === 0) for (const pieces of pools) for (const piece of pieces) if (piece.scale.x === 1e-4) piece.visible = false
        return
      }
      for (const f of flights) {
        if (!f.busy) continue
        f.age += clock.dt
        f.flip = Math.max(0, f.flip - clock.dt / 0.14)
        f.previous.copy(f.core)
        track(f)
        f.move.fly(f, Math.min(1, f.age / f.seconds))
        const moved = f.previous.distanceTo(f.core)
        if (moved > 1e-3) f.heading.subVectors(f.core, f.previous).divideScalar(moved)
        f.travelled += moved
        stage.lightUp(f.core, f.move.color, f.grade.light * 0.6)
      }
      for (const pieces of pools) for (const piece of pieces) {
        const d = piece.userData
        if (!d.play || !piece.visible) continue
        d.age += clock.dt
        if (d.age < 0) continue
        const t = Math.min(1, d.age / d.seconds)
        d.play(piece, t)
        if (t < 1) continue
        piece.visible = false
        d.play = null
      }
      for (const glow of glows) {
        if (glow.age >= 1) continue
        glow.age += clock.dt / 0.5
        stage.lightUp(glow.at, glow.color, glow.power * Math.max(0, 1 - glow.age) ** 2)
      }
    },
  }
}
export type Strikes = ReturnType<typeof createStrikes>
