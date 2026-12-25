import * as THREE from 'three/webgpu'
import { Fn, If, atan, attribute, fwidth, mix, normalLocal, positionLocal, renderGroup, sin, smoothstep, texture, uniform, varying, vec2, vec3 } from 'three/tsl'
import type { Arena } from '../types.ts'
import { clock } from './clock.ts'
import { MOON, glowMaterial, graded, inkMaterial, join, magicLight, moonLight, part, softLight } from './toon.ts'

type Geo = THREE.BufferGeometry
type Flat = [x: number, z: number]
type Vec3 = THREE.Node<'vec3'>

const STONE = [0x5a5b8c, 0x64639a, 0x545a90, 0x6d679c, 0x5c6698]
const EDGE = new THREE.Color(0xb4bcf0)
const MOSS = [0x2f6a62, 0x3b7a63, 0x2a5a63]
const RUNE_RADIUS = 5.2 // exactly one stone ring, so the damaged rings outside never poke through it

let seed = 0
const random = (): number => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const between = (a: number, b: number): number => a + (b - a) * random()
const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)]
const polar = (r: number, a: number): Flat => [Math.cos(a) * r, -Math.sin(a) * r]

/** wear above 0 blends towards the pale worn edge, below 0 darkens. */
const tone = (hex: number, wear: number): THREE.Color => {
  const c = new THREE.Color(hex)
  return wear > 0 ? c.lerp(EDGE, wear) : c.multiplyScalar(1 + wear)
}

/** A closed solid skinned over a stack of loops with equal point counts. Welded, so outlines stay shut. */
function solid(loops: THREE.Vector3[][], wear: number[], hex: number): Geo {
  const n = loops[0].length
  const points = loops.flat()
  const colors = loops.flatMap((loop, i) => loop.map(() => tone(hex, wear[i])))
  for (const i of [0, loops.length - 1]) {
    points.push(loops[i].reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(n))
    colors.push(tone(hex, wear[i]))
  }
  const index: number[] = []
  const bottom = loops.length * n
  for (let j = 0; j < n; j++) {
    const k = (j + 1) % n
    index.push(bottom, k, j, bottom + 1, bottom - n + j, bottom - n + k)
    for (let i = 0; i < bottom - n; i += n) index.push(i + j, i + k, i + n + k, i + j, i + n + k, i + n + j)
  }
  let volume = 0
  const cross = new THREE.Vector3()
  for (let i = 0; i < index.length; i += 3) volume += points[index[i]].dot(cross.crossVectors(points[index[i + 1]], points[index[i + 2]]))
  if (volume < 0) index.reverse()
  const geometry = new THREE.BufferGeometry().setFromPoints(points)
  geometry.setIndex(index)
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors.flatMap((c) => c.toArray()), 3))
  geometry.computeVertexNormals()
  return geometry
}

/** A cut stone: any outline in x/z, with a pale chamfer around its top face. */
function slab(outline: Flat[], bottom: number, top: number, hex = pick(STONE), chamfer = 0.035): Geo {
  const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length
  const cz = outline.reduce((s, p) => s + p[1], 0) / outline.length
  const loop = (inset: number, y: number) => outline.map(([x, z]) => {
    const d = Math.hypot(x - cx, z - cz)
    const k = Math.max(0.1, 1 - inset / d)
    return new THREE.Vector3(cx + (x - cx) * k, y, cz + (z - cz) * k)
  })
  return solid(
    [loop(0, bottom), loop(0, top - chamfer), loop(chamfer, top), loop(chamfer * 2.4, top)],
    [-0.45, 0.4, 0.55, between(-0.08, 0.08)], hex,
  )
}

const block = (w: number, h: number, d: number, hex = pick(STONE)): Geo =>
  slab([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], 0, h, hex, 0.045)

/** Round section from [radius, height, wear] rows. flute pulls every second point inwards. */
function turned(rows: [number, number, number][], sides: number, hex = pick(STONE), flute = 1): Geo {
  return solid(rows.map(([r, y]) => Array.from({ length: sides }, (_, i) => {
    const [x, z] = polar(i % 2 ? r * flute : r, (i / sides) * Math.PI * 2)
    return new THREE.Vector3(x, y, z)
  })), rows.map((row) => row[2]), hex)
}

/** An irregular rock with a pale top. */
function rock(size: number, stretch = 1, hex = pick(STONE), detail = 1): Geo {
  const geometry = part(new THREE.IcosahedronGeometry(1, detail), hex)
  const p = geometry.attributes.position
  const c = geometry.attributes.color
  for (let i = 0; i < p.count; i++) {
    const k = between(0.74, 1.12) * size
    const up = p.getY(i)
    p.setXYZ(i, p.getX(i) * k, up > 0 ? up * k * 0.55 : up * k * stretch, p.getZ(i) * k)
    tone(hex, up > 0.4 ? 0.3 : up * 0.35 - 0.15).toArray(c.array, i * 3)
  }
  geometry.computeVertexNormals()
  return geometry
}

const place = (geometry: Geo, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): Geo =>
  geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z))

/** Greenery for the cracks: a cushion of moss, sometimes with grass or a pale flower. */
function sprout(x: number, z: number, y: number, size: number): Geo[] {
  const hex = pick(MOSS)
  const parts = [place(part(new THREE.IcosahedronGeometry(size, 0).scale(1.3, 0.45, 1), hex), x, y, z, between(0, 3))]
  if (size < 0.1) return parts
  for (let i = 0; i < 4; i++) {
    const h = between(0.12, 0.3)
    parts.push(place(part(new THREE.ConeGeometry(0.018, h, 3).translate(0, h / 2, 0), pick(MOSS)), x + between(-size, size), y, z + between(-size, size), between(0, 6), between(0.1, 0.5)))
  }
  if (random() < 0.55) for (let i = 0; i < 3; i++) {
    const h = between(0.14, 0.26)
    const [fx, fz] = [x + between(-size, size) * 1.4, z + between(-size, size) * 1.4]
    parts.push(place(part(new THREE.ConeGeometry(0.012, h, 3).translate(0, h / 2, 0), hex), fx, y, fz))
    parts.push(place(part(new THREE.OctahedronGeometry(0.038).scale(1, 0.6, 1), pick([0xb9a8f0, 0xd6d0ff])), fx, y + h, fz))
  }
  return parts
}

function buildFloor(): { geometry: Geo; joints: Flat[][] } {
  const edges = [0.9, 1.95, 3, 4.1, RUNE_RADIUS, 6.35, 7.5, 8.55]
  const counts = [7, 11, 15, 19, 23, 27, 30]
  const gap = 0.022
  const parts: Geo[] = [slab(Array.from({ length: 14 }, (_, i) => polar(edges[0] - gap, (i / 14) * Math.PI * 2)), -0.3, -0.01)]
  const joints: Flat[][] = []

  counts.forEach((count, ring) => {
    const [r0, r1] = [edges[ring] + gap, edges[ring + 1] - gap]
    const turn = random() * 6
    const cuts = Array.from({ length: count }, (_, i) => turn + ((i + between(-0.16, 0.16)) / count) * Math.PI * 2)
    cuts.push(cuts[0] + Math.PI * 2)
    joints.push(Array.from({ length: 97 }, (_, i) => polar(edges[ring], (i / 96) * Math.PI * 2)))
    for (let i = 0; i < count; i++) {
      joints.push([polar(edges[ring], cuts[i]), polar(edges[ring + 1], cuts[i])])
      const rim = ring - 4 // 1 and 2 are the broken outer rings
      const middle = (cuts[i] + cuts[i + 1]) / 2
      const decay = rim > 0 ? rim * (0.22 + 0.2 * Math.sin(middle * 3 + 0.6)) : 0
      const [mx, mz] = polar((r0 + r1) / 2, middle)
      if (random() < decay) {
        if (random() < 0.7) parts.push(...sprout(mx + between(-0.2, 0.2), mz + between(-0.2, 0.2), -0.17, between(0.1, 0.2)))
        for (let k = 0; k < 4; k++) parts.push(place(rock(between(0.07, 0.24), 0.7, pick(STONE), 0), mx + between(-0.45, 0.45), -0.14, mz + between(-0.45, 0.45), random() * 6))
        continue
      }
      const outer = ring === 6 ? r1 + between(-0.4, 0.1) : r1
      const at = (r: number, t: number): Flat => polar(r, cuts[i] + gap / r + (cuts[i + 1] - cuts[i] - (2 * gap) / r) * t)
      const top = -between(0.004, 0.05)
      const hex = pick(STONE)
      const stones: Flat[][] = []
      if (random() < (rim > 0 ? 0.3 : 0.13)) {
        const [a, b, c] = [between(0.3, 0.7), between(0.35, 0.65), between(0.3, 0.7)]
        const half = (r0 + outer) / 2
        const w = 0.012 // half the width of the crack
        stones.push([at(r0, 0), at(r0, a - w), at(half, b - w), at(outer, c - w), at(outer, 0)])
        stones.push([at(r0, a + w), at(r0, 1), at(outer, 1), at(outer, c + w), at(half, b + w)])
        joints.push([at(r0, a), at(half, b), at(outer, c)])
      } else stones.push([at(r0, 0), at(r0, 0.5), at(r0, 1), at(outer, 1), at(outer, 0.67), at(outer, 0.33), at(outer, 0)])
      for (const outline of stones) {
        const stone = slab(outline, -0.3, top - (stones.length > 1 ? between(0, 0.02) : 0), hex)
        if (rim > 0 && random() < 0.3 * rim) {
          stone.translate(-mx, 0, -mz)
          place(stone, mx, -0.04, mz, 0, between(-0.09, 0.09), between(-0.09, 0.09))
        }
        parts.push(stone)
      }
    }
  })

  for (let i = 0; i < 46; i++) {
    const [x, z] = polar(pick(edges.slice(3)) + between(-0.04, 0.04), random() * Math.PI * 2)
    if (Math.abs(z) < 1.2) continue
    const far = Math.hypot(x, z) > RUNE_RADIUS + 0.3
    parts.push(...sprout(x, z, -0.03, far ? between(0.07, 0.15) : between(0.03, 0.06)))
  }
  return { geometry: join(parts), joints }
}

function buildUnderside(): Geo {
  const sides = 26
  const ridge = Array.from({ length: sides }, () => between(0.84, 1.1))
  const rows: [number, number, number][] = [
    [8.25, -0.17, -0.6], [8.5, -0.55, -0.2], [8.1, -1.3, -0.35], [6.9, -2.3, -0.3], [6.2, -3.3, -0.45],
    [4.3, -4.7, -0.4], [3.4, -6.1, -0.5], [1.8, -7.8, -0.5], [0.9, -9.6, -0.6], [0.1, -11.2, -0.6],
  ]
  const body = solid(rows.map(([r, y], row) => ridge.map((k, i) => {
    const [x, z] = polar(r * (row < 2 ? between(0.98, 1.02) : k * between(0.9, 1.08)), ((i + (row % 2) / 2) / sides) * Math.PI * 2)
    return new THREE.Vector3(x, row === 0 ? y : y + between(-0.25, 0.2), z)
  })), rows.map((row) => row[2]), 0x4d4a80)
  const parts = [body]
  for (let i = 0; i < 9; i++) {
    const r = between(3.2, 7)
    const [x, z] = polar(r, (i / 9) * Math.PI * 2 + between(-0.2, 0.2))
    parts.push(place(rock(between(0.6, 1.3), between(1.8, 3), 0x47457a), x, -9 + r * 0.95, z, random() * 6))
  }
  return join(parts)
}

/** A fluted column: plinth, turned base, offset drums, then either a capital or a jagged break. */
function column(height: number, whole: boolean): Geo[] {
  const r = 0.36
  const parts = [
    place(block(1.08, 0.24, 1.08), 0, -0.1, 0),
    turned([[0.52, 0.12, -0.3], [0.54, 0.2, 0.3], [0.5, 0.27, 0.3], [0.4, 0.31, -0.2], [0.44, 0.38, 0.35], [0.4, 0.44, 0.1]], 14),
  ]
  let y = 0.42
  while (y < height) {
    const h = Math.min(between(0.7, 1.05), height - y + 0.05)
    const last = y + h >= height
    const drum = turned([[r - 0.02, 0, -0.35], [r, 0.05, 0.25], [r * 0.985, 0.12, 0], [r * 0.97, h - 0.1, 0.04], [r * 0.97, h - 0.04, 0.4], [r * 0.9, h, 0.3]], 14, pick(STONE), 0.88)
    if (last && !whole) {
      const p = drum.attributes.position
      const [sx, sz] = polar(between(0.7, 1.1), random() * 6)
      for (let i = 0; i < p.count; i++) if (p.getY(i) > h * 0.7) p.setY(i, p.getY(i) + p.getX(i) * sx + p.getZ(i) * sz + between(-0.03, 0.03))
      drum.computeVertexNormals()
    }
    parts.push(place(drum, between(-0.025, 0.025), y, between(-0.025, 0.025), random() * 6, 0, last && !whole ? between(-0.04, 0.04) : 0))
    y += h
  }
  if (whole) {
    parts.push(turned([[0.34, y - 0.02, -0.3], [0.41, y + 0.03, 0.35], [0.36, y + 0.09, 0], [0.42, y + 0.2, 0], [0.58, y + 0.36, 0.4], [0.5, y + 0.4, 0]], 12))
    parts.push(place(block(1.02, 0.2, 1.02), 0, y + 0.36, 0))
  }
  return parts
}

// A pointed arch on the moon's compass bearing from the resting camera, tall enough that its broken crown cradles the moon.
const ARCH = { x: 2.5, z: -6.3, turn: -0.504, half: 2.1, spring: 4 }

function buildArch(): { standing: Geo[]; adrift: Geo[] } {
  const { half, spring } = ARCH
  const standing: Geo[] = []
  const adrift: Geo[] = []
  for (const side of [-1, 1]) {
    const x = side * (half + 0.45)
    standing.push(place(block(1.4, 0.3, 1.4), x, -0.12, 0), place(block(1.16, 0.2, 1.16), x, 0.17, 0))
    for (let y = 0.36; y < spring - 0.3;) {
      const h = Math.min(between(0.5, 0.72), spring - 0.22 - y)
      standing.push(place(block(between(0.86, 0.95), h, between(0.86, 0.95)), x + between(-0.02, 0.02), y, 0, between(-0.03, 0.03)))
      y += h
    }
    standing.push(place(block(1.2, 0.26, 1.14), x, spring - 0.24, 0))
    // Each half of a pointed arch is struck from the opposite springing point.
    const steps = 8
    const span = Math.PI / 3
    for (let i = 0; i < steps; i++) {
      const fallen = side < 0 && i > 3
      if (side < 0 && i > 6) continue
      const [a, b] = [(i + 0.03) / steps * span, (i + 0.97) / steps * span]
      const inner = half * 2
      const outer = inner + (i % 2 ? 0.74 : 0.88)
      const corner = (r: number, t: number): Flat => [side * (Math.cos(t) * r - half), Math.sin(t) * r]
      const deep = between(0.66, 0.74)
      // The outline is drawn in x/z, then stood upright so its chamfered face looks at the camera.
      const stone = slab([corner(inner, a), corner(outer, a), corner(outer, (a + b) / 2), corner(outer, b), corner(inner, b)].map(([px, py]) => [px, -py] as Flat), -deep / 2, deep / 2, pick(STONE), 0.05)
      stone.rotateX(Math.PI / 2)
      if (fallen) {
        const [mx, my] = corner(inner + 0.35, (a + b) / 2)
        stone.translate(-mx, -my, 0)
        place(stone, mx - (i - 3) * 0.16, my + (i - 3) * 0.17, (i - 5) * 0.18, between(-0.2, 0.2), between(-0.2, 0.2), between(-0.3, 0.3))
      }
      (fallen ? adrift : standing).push(stone.translate(0, spring, 0))
    }
  }
  // Remains of the wall the arch once carried.
  const wall: [number, number, number, number][] = [[2.85, 0, 0.8, 0.55], [2.95, 0.55, 0.66, 0.5], [2.7, 1.05, 0.95, 0.56], [2.8, 1.61, 0.6, 0.42], [-2.9, 0, 0.7, 0.5]]
  for (const [x, y, w, h] of wall) standing.push(place(block(w, h, 0.62), x + 0.18 * Math.sign(x), spring + y, -0.02, between(-0.05, 0.05)))
  for (const stone of [...standing, ...adrift]) place(stone, ARCH.x, 0, ARCH.z, ARCH.turn)
  return { standing, adrift }
}

const LANTERN = new THREE.Vector3(-ARCH.half - 0.2, 2.2, 0.92).applyAxisAngle(new THREE.Vector3(0, 1, 0), ARCH.turn).add(new THREE.Vector3(ARCH.x, 0, ARCH.z))

function buildLantern(): Geo[] {
  const iron = 0x2b2a4a
  const parts = [
    place(part(new THREE.CylinderGeometry(0.025, 0.025, 0.62, 5), iron), 0, 0.42, -0.24, 0, Math.PI / 2),
    part(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 4).translate(0, 0.31, 0), iron),
    part(new THREE.ConeGeometry(0.17, 0.14, 6).translate(0, 0.2, 0), iron),
    part(new THREE.CylinderGeometry(0.13, 0.1, 0.05, 6).translate(0, -0.18, 0), iron),
  ]
  for (let i = 0; i < 4; i++) {
    const [x, z] = polar(0.12, (i / 4 + 0.125) * Math.PI * 2)
    parts.push(part(new THREE.CylinderGeometry(0.01, 0.01, 0.32, 3).translate(x, 0, z), iron))
  }
  return parts.map((p) => place(p, LANTERN.x, LANTERN.y, LANTERN.z, ARCH.turn))
}

const BANNER = { angle: 2.13, y: 3.95 }

function buildRuins(): { geometry: Geo; adrift: Geo[] } {
  const { standing, adrift } = buildArch()
  const parts = standing
  const columns: [angle: number, height: number, whole: boolean][] = [
    [0.27, 3.3, false], [0.56, 1.15, false], [1.8, 1.5, false], [BANNER.angle, 4.3, true], [2.5, 2.5, false], [2.84, 3.7, true], [3.12, 0.9, false],
  ]
  for (const [angle, height, whole] of columns) {
    const [x, z] = polar(7.3, angle)
    parts.push(...column(height, whole).map((p) => place(p, x, 0, z, angle)))
  }
  const [bx, bz] = polar(6.85, BANNER.angle)
  parts.push(place(part(new THREE.CylinderGeometry(0.035, 0.035, 1.35, 6), 0x3a3560), bx, BANNER.y + 0.03, bz, 0.35, 0, Math.PI / 2))
  // A toppled column, its drums rolled apart.
  const drums: [number, number, number][] = [[-1.0, -5.6, 0.5], [-2.0, -5.15, 0.75], [5.9, -4.4, 2.2]]
  for (const [x, z, turn] of drums) parts.push(place(turned([[0.33, -0.42, 0.2], [0.36, -0.37, 0.4], [0.355, 0, 0], [0.36, 0.37, 0.4], [0.33, 0.42, 0.2]], 14, pick(STONE), 0.88), x, 0.3, z, turn, Math.PI / 2))
  // Rubble hugs the rim. At the front it stays low, out of the camera's way.
  for (let i = 0; i < 46; i++) {
    const angle = random() * Math.PI * 2
    const front = Math.sin(angle) < 0.1
    const size = front ? between(0.07, 0.2) : between(0.09, 0.34)
    const [x, z] = polar(between(front ? 7.4 : 6.5, 8.2), angle)
    parts.push(random() < 0.4
      ? place(block(size * 2, size * 1.3, size * 1.5), x, -0.04, z, random() * 6, between(-0.25, 0.25), between(-0.2, 0.2))
      : place(rock(size, 0.7, pick(STONE), 0), x, size * 0.3, z, random() * 6))
  }
  const geometry = join(parts)
  // Paint the lantern's light onto the stone beside it, since a real light would cost every pixel.
  const { position, color } = geometry.attributes
  const p = new THREE.Vector3()
  const c = new THREE.Color()
  const cold = new THREE.Color(0x7fd0ff)
  for (let i = 0; i < position.count; i++) {
    const near = 1 - p.fromBufferAttribute(position, i).distanceTo(LANTERN) / 1.5
    if (near > 0) c.fromBufferAttribute(color, i).lerp(cold, near * 0.5).toArray(color.array, i * 3)
  }
  return { geometry: join([geometry, ...buildLantern()]), adrift }
}

/** Tags every point with how far it travels, when, and how fast. */
function drifting(geometry: Geo, rate: number, motion: (p: THREE.Vector3) => [x: number, y: number, z: number, phase: number]): Geo {
  const position = geometry.attributes.position
  const p = new THREE.Vector3()
  const sway: number[] = []
  for (let i = 0; i < position.count; i++) sway.push(...motion(p.fromBufferAttribute(position, i)))
  geometry.setAttribute('sway', new THREE.Float32BufferAttribute(sway, 4))
  geometry.setAttribute('rate', new THREE.Float32BufferAttribute(new Array(position.count).fill(rate), 1))
  return geometry
}

function buildBanner(): Geo[] {
  const [bx, bz] = polar(6.8, BANNER.angle)
  const [w, h] = [1.05, 2.1]
  const cloth = part(new THREE.BoxGeometry(w, h, 0.02, 14, 12, 1).translate(0, -h / 2, 0), 0x5c2349)
  const p = cloth.attributes.position
  const gold = new THREE.Color(0x8f744f)
  const dark = new THREE.Color(0x43193f)
  const tears = Array.from({ length: 15 }, (_, i) => (i % 2 ? between(0, 0.22) : between(0.2, 0.62)))
  for (let i = 0; i < p.count; i++) {
    const [x, y] = [p.getX(i), p.getY(i)]
    const drop = -y / h
    const column = Math.round((x / w + 0.5) * 14)
    const c = Math.abs(x) > w * 0.45 ? gold : column % 4 === 0 ? dark : undefined
    c?.toArray(cloth.attributes.color.array, i * 3)
    p.setXYZ(i, x * (1 - drop * 0.12), y + tears[column] * Math.max(0, drop - 0.45) * 1.8, p.getZ(i) + Math.sin(x * 11 + drop * 2) * 0.05 * (0.4 + drop))
  }
  cloth.computeVertexNormals()
  // The emblem: stacked diamonds with a star at the heart, stitched just proud of the cloth.
  const emblem = [[0.36, 0x8f744f], [0.29, 0x43193f], [0.17, 0x8f744f]].map(([size, hex], i) => {
    const star = Array.from({ length: 8 }, (_, k) => polar(k % 2 ? size * (i === 2 ? 0.35 : 0.71) : size, (k / 8) * Math.PI * 2))
    return place(slab(star, 0, 0.012, hex, 0.004), 0, -0.72, 0.05 + i * 0.012, 0, Math.PI / 2)
  })
  return [cloth, ...emblem].map((geometry) => drifting(place(geometry, bx, BANNER.y, bz, 0.35), 1.3, (v) => {
    const drop = Math.max(0, BANNER.y - v.y) / h
    return [0.05 * drop, 0, 0.16 * drop * drop, drop * 2.6]
  }))
}

function buildDrift(archStones: Geo[]): Geo {
  const parts = buildBanner()
  for (const stone of archStones) {
    const phase = random() * 6
    parts.push(drifting(stone, 0.7, () => [0.012, 0.06, 0.012, phase]))
  }
  const haze = new THREE.Color(0x2b2a63)
  for (let i = 0; i < 34; i++) {
    const depth = (i % 17) / 17
    const distance = 12.5 + depth * depth * 42 + between(0, 3)
    const angle = (((i * 0.618) % 1) * 1.5 - 0.25) * Math.PI
    const [x, z] = polar(distance, angle)
    const size = between(0.25, 0.8) * (1 + depth * 3.2)
    const y = between(-0.32, 0.24) * distance
    const cluster = [place(rock(size, between(1.2, 2.3)), 0, 0, 0, random() * 6)]
    if (size > 1.1) cluster.push(place(rock(size * 0.35, 1.5, pick(STONE), 0), size * between(1.1, 1.5), -size * between(0.2, 0.7), 0))
    const phase = random() * 6
    for (const geometry of cluster) {
      const c = geometry.attributes.color
      const tint = new THREE.Color()
      for (let k = 0; k < c.count; k++) tint.fromBufferAttribute(c, k).lerp(haze, Math.min(0.75, (distance - 10) / 45)).toArray(c.array, k * 3)
      parts.push(drifting(place(geometry, x, y, z), between(0.28, 0.5), () => [0.08, 0.16 + size * 0.09, 0.05, phase]))
    }
  }
  return join(parts)
}

/** Red: the engraved lines. Green: their soft halo. Blue: the lit lip along each groove. */
function carve(joints: Flat[][]): THREE.CanvasTexture {
  const size = 2048
  const canvas = (s: number) => {
    const c = Object.assign(document.createElement('canvas'), { width: s, height: s }).getContext('2d')!
    c.imageSmoothingQuality = 'high'
    return c
  }
  const g = canvas(size)
  g.fillRect(0, 0, size, size)
  g.translate(size / 2, size / 2)
  g.scale(size / 2, size / 2) // 1 is the edge of the circle
  g.strokeStyle = '#fff'
  g.lineCap = g.lineJoin = 'round'
  const TAU = Math.PI * 2
  const fine = 0.0052
  const bold = 0.0115
  const line = (width: number, points: Flat[], close = false) => {
    g.lineWidth = width
    g.beginPath()
    points.forEach(([x, y]) => g.lineTo(x, y))
    if (close) g.closePath()
    g.stroke()
  }
  const ring = (r: number, width = fine, x = 0, y = 0, from = 0, to = TAU) => {
    g.lineWidth = width
    g.beginPath()
    g.arc(x, y, r, from, to)
    g.stroke()
  }
  const dot = (r: number, x: number, y: number) => {
    g.fillStyle = '#fff'
    g.beginPath()
    g.arc(x, y, r, 0, TAU)
    g.fill()
  }
  const polygon = (sides: number, r: number, turn: number, width: number) => line(width, Array.from({ length: sides }, (_, i) => polar(r, turn + (i / sides) * TAU)), true)
  const around = (count: number, r: number, draw: (i: number) => void, turn = 0) => {
    for (let i = 0; i < count; i++) {
      g.save()
      g.rotate(turn + (i / count) * TAU)
      g.translate(0, -r)
      draw(i)
      g.restore()
    }
  }
  /** One letter of an invented alphabet: a stave with branches, hooks and dots. */
  const letter = (h: number, width = fine) => {
    const w = h * 0.36
    const kind = Math.floor(random() * 6)
    if (kind === 5) line(width, [[-w, h / 2], [0, -h / 2], [w, h / 2]])
    else line(width, [[0, -h / 2], [0, h / 2]])
    if (kind === 0) line(width, [[-w, -h * 0.1], [0, -h / 2], [w, -h * 0.1]])
    if (kind === 1) line(width, [[0, -h / 2], [w, -h * 0.22], [0, h * 0.06]])
    if (kind === 2) ring(w * 0.8, width, 0, 0)
    if (kind === 3) line(width, [[-w, -h * 0.3], [w, h * 0.3]])
    if (kind === 4) ring(w, width, 0, -h / 2, 0, Math.PI)
    if (random() < 0.5) line(width, [[-w, h * 0.12], [0, h * 0.32], [w, h * 0.12]])
    if (random() < 0.45) dot(width * 1.3, w, h * 0.42)
    if (random() < 0.3) dot(width * 1.3, -w, -h * 0.42)
  }

  ring(0.985, bold)
  ring(0.962)
  around(40, 0.914, (i) => (i % 5 ? letter(0.058, 0.0062) : (polygon(4, 0.027, 0, fine), dot(0.007, 0, 0))))
  ring(0.866)
  ring(0.85, bold)
  around(144, 0.838, (i) => line(fine * 0.8, [[0, 0], [0, i % 6 ? 0.014 : 0.03]]))

  // Two squares make an eight-pointed star; petals join its corners.
  polygon(4, 0.848, Math.PI / 4, bold * 0.8)
  polygon(4, 0.815, Math.PI / 4, fine)
  polygon(4, 0.848, 0, bold * 0.8)
  polygon(4, 0.815, 0, fine)
  around(8, 0.6, () => ring(0.23, fine, 0, 0, Math.PI * 0.08, Math.PI * 0.92), TAU / 16)

  // Seats on the four winds. The duellists stand on two of them, 4 metres from the centre.
  around(4, 4 / RUNE_RADIUS, (i) => {
    g.fillStyle = '#000'
    g.beginPath()
    g.arc(0, 0, 0.172, 0, TAU)
    g.fill()
    ring(0.17, bold * 0.8)
    ring(0.152)
    around(12, 0.128, () => letter(0.03, 0.0042))
    ring(0.104)
    polygon(i % 2 ? 3 : 4, 0.104, Math.PI / 2, fine)
    polygon(i % 2 ? 3 : 4, 0.104, i % 2 ? -Math.PI / 2 : Math.PI / 4, fine)
    ring(0.04)
    dot(0.012, 0, 0)
  })
  around(4, 0.72, () => {
    ring(0.052)
    ring(0.036)
    dot(0.013, 0, 0)
  }, Math.PI / 4)

  // The heart: a hexagram in a lettered band, around a sun and moon.
  g.fillStyle = '#000'
  g.beginPath()
  g.arc(0, 0, 0.53, 0, TAU)
  g.fill()
  ring(0.53, bold)
  ring(0.512)
  around(24, 0.476, () => letter(0.044, 0.0052))
  ring(0.44)
  polygon(3, 0.436, Math.PI / 2, bold * 0.85)
  polygon(3, 0.436, -Math.PI / 2, bold * 0.85)
  polygon(3, 0.386, Math.PI / 2, fine)
  polygon(3, 0.386, -Math.PI / 2, fine)
  around(6, 0.33, (i) => (i % 2 ? (ring(0.028), dot(0.009, 0, 0)) : (ring(0.03, fine, 0, 0), ring(0.024, fine, 0.012, 0))), TAU / 12)
  ring(0.212, bold * 0.8)
  ring(0.196)
  around(24, 0.19, (i) => line(fine, [[0, 0], [0, i % 2 ? 0.02 : 0.04]]))
  around(8, 0.148, (i) => line(fine * 1.2, [[-0.02, 0.066], [0, i % 2 ? 0.02 : 0], [0.02, 0.066]]))
  ring(0.078, bold * 0.8)
  ring(0.05, fine, 0.018, 0)
  dot(0.014, 0.018, 0)

  // The circle was cut into separate stones, so the joints interrupt it.
  g.strokeStyle = '#000'
  for (const joint of joints) line(0.0085, joint.map(([x, z]) => [x / RUNE_RADIUS, z / RUNE_RADIUS]))

  const small = canvas(128)
  small.drawImage(g.canvas, 0, 0, 128, 128)
  const out = canvas(size)
  out.fillRect(0, 0, size, size)
  const tinted = canvas(size)
  const stamp = (image: HTMLCanvasElement, tint: string, dx = 0, dy = 0) => {
    tinted.globalCompositeOperation = 'source-over'
    tinted.fillStyle = '#000'
    tinted.fillRect(0, 0, size, size)
    tinted.drawImage(image, dx, dy, size, size)
    tinted.globalCompositeOperation = 'multiply'
    tinted.fillStyle = tint
    tinted.fillRect(0, 0, size, size)
    out.globalCompositeOperation = 'lighter'
    out.drawImage(tinted.canvas, 0, 0)
  }
  stamp(g.canvas, '#f00')
  stamp(small.canvas, '#0f0')
  stamp(g.canvas, '#00f', -3, 5) // away from the moon, where a groove catches its light
  const map = new THREE.CanvasTexture(out.canvas)
  map.anisotropy = 4
  return map
}

// Moonlight falls straight along this slope: metres moved sideways for each metre down.
const SLOPE = { x: MOON.x / MOON.y, z: MOON.z / MOON.y }
const SHADE_SPAN = 10
const NO_SHADE = -0.3

/**
 * Red: the height of whatever blocks the moon, for each spot on the floor. Anything lower on the same moonbeam lies in its shadow.
 * Green: how much of the spot itself is shaded, softened a little so that shadows on the floor get smooth edges.
 */
function castShade(geometry: Geo): THREE.DataTexture {
  const size = 1024
  const heights = new Float32Array(size * size).fill(NO_SHADE)
  const { position } = geometry.attributes
  const index = geometry.index!
  const [px, py, h] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
  for (let t = 0; t < index.count; t += 3) {
    for (let k = 0; k < 3; k++) {
      const v = index.getX(t + k)
      h[k] = position.getY(v)
      px[k] = ((position.getX(v) - SLOPE.x * h[k]) / SHADE_SPAN * 0.5 + 0.5) * size - 0.5
      py[k] = ((position.getZ(v) - SLOPE.z * h[k]) / SHADE_SPAN * 0.5 + 0.5) * size - 0.5
    }
    const area = (px[1] - px[0]) * (py[2] - py[0]) - (px[2] - px[0]) * (py[1] - py[0])
    if (Math.abs(area) < 1e-6) continue
    const [right, bottom] = [Math.min(size - 1, Math.max(...px)), Math.min(size - 1, Math.max(...py))]
    for (let y = Math.max(0, Math.ceil(Math.min(...py))); y <= bottom; y++) {
      for (let x = Math.max(0, Math.ceil(Math.min(...px))); x <= right; x++) {
        const b = ((x - px[0]) * (py[2] - py[0]) - (px[2] - px[0]) * (y - py[0])) / area
        const c = ((px[1] - px[0]) * (y - py[0]) - (x - px[0]) * (py[1] - py[0])) / area
        if (b < 0 || c < 0 || b + c > 1) continue
        const i = y * size + x
        heights[i] = Math.max(heights[i], h[0] + (h[1] - h[0]) * b + (h[2] - h[0]) * c)
      }
    }
  }
  const { toHalfFloat } = THREE.DataUtils
  const EMPTY = toHalfFloat(NO_SHADE)
  const covered = Float32Array.from(heights, (height) => (height > 0.05 ? 1 / 9 : 0))
  const across = covered.map((c, i) => c + (covered[i - 1] ?? 0) + (covered[i + 1] ?? 0))
  const data = new Uint16Array(size * size * 2)
  for (let i = 0; i < across.length; i++) {
    data[i * 2] = heights[i] === NO_SHADE ? EMPTY : toHalfFloat(heights[i])
    const shaded = across[i] + (across[i - size] ?? 0) + (across[i + size] ?? 0)
    if (shaded > 0) data[i * 2 + 1] = toHalfFloat(shaded)
  }
  const map = new THREE.DataTexture(data, size, size, THREE.RGFormat, THREE.HalfFloatType)
  map.minFilter = map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

/** One flat normal per triangle. The welded original stays in use for the ink, which needs smooth ones. */
function facets(geometry: Geo): Geo {
  const flat = geometry.toNonIndexed()
  flat.computeVertexNormals()
  return flat
}

export function createArena(): Arena & { moonOnFloor: THREE.Node<'float'>; scenery: THREE.Mesh[]; shining: boolean } {
  seed = 20
  const root = new THREE.Group()
  const time = uniform(0).setGroup(renderGroup)
  const add = (geometry: Geo, material: THREE.Material, order: number) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.renderOrder = order // after the mages: what they hide is never shaded
    root.add(mesh)
    return mesh
  }

  const floor = buildFloor()
  const ruins = buildRuins()
  // Built in this order, before the runes: all of them draw from one seeded sequence, which decides where the rocks float.
  const standing = join([ruins.geometry, buildUnderside()])
  const drift = buildDrift(ruins.adrift)
  const heights = castShade(ruins.geometry)
  const blocking = (at: Vec3) => texture(heights, varying(at.xz.sub(vec2(SLOPE.x, SLOPE.z).mul(at.y)).div(SHADE_SPAN * 2).add(0.5)))
  // 1 in moonlight, 0 in the shadow of the ruins.
  const moonOnFloor = smoothstep(0.42, 0.58, blocking(positionLocal).g).oneMinus()
  const outside = positionLocal.add(normalLocal.mul(0.06)) // or stones would shade themselves
  const gap = varying(outside.y).sub(blocking(outside).r).toVar()
  const moonOnRuins = gap.div(fwidth(gap).max(1e-4)).add(0.5).clamp()
  const albedo = attribute<'vec3'>('color', 'vec3')
  /** Stone never turns, so all of its light is worked out and graded per corner instead of per pixel. */
  const stone = (moon: THREE.Node<'float'> | null, change = (c: Vec3): Vec3 => c) => {
    const material = new THREE.MeshBasicNodeMaterial()
    material.userData.finished = true
    const magic = albedo.mul(magicLight(normalLocal)).toVar()
    const squared = (light: Vec3) => { const c = graded(albedo.mul(light)); return varying(c.mul(c).add(magic)) }
    const soft = softLight(normalLocal), full = squared(soft.add(moonLight(normalLocal)))
    material.colorNode = change(moon ? mix(squared(soft), full, moon) : full)
    return material
  }

  // Carved runes. Colours are squared screen colours, as in stone().
  const amount = uniform(0).setGroup(renderGroup)
  const tint = uniform(new THREE.Color(0x6f9cff)).setGroup(renderGroup)
  const inGlow = uniform(0).setGroup(renderGroup)
  const carved = texture(carve(floor.joints), varying(vec2(positionLocal.x, positionLocal.z.negate()).div(RUNE_RADIUS * 2).add(0.5)))
  const wave = sin(atan(positionLocal.z, positionLocal.x).mul(3).add(positionLocal.xz.length().mul(1.4)).sub(time.mul(1.6))).mul(0.18).add(0.92)
  const heat = varying(amount.mul(wave).min(1))
  const engrave = (rock: Vec3): Vec3 => Fn(() => {
    const lip = carved.b.mul(carved.r.oneMinus()).toVar()
    const cold = mix(vec3(0.055, 0.058, 0.21), vec3(0.45, 0.53, 0.94), lip).toVar()
    const line = carved.r.mul(0.72).max(lip.mul(0.4)).toVar()
    const result = mix(rock, cold, line).toVar()
    If(amount.greaterThan(0.004), () => {
      const hot = tint.mul(carved.r.mul(2.6).add(0.55)).toVar()
      const shine = hot.div(hot.r.max(hot.g).max(hot.b).max(1))
      result.assign(mix(rock, mix(cold, shine, heat), mix(line, carved.r.max(carved.g.mul(0.85)), heat)))
      result.addAssign(hot.mul(carved.r).mul(heat).mul(inGlow))
    })
    return result as Vec3
  })()

  const sway = attribute<'vec4'>('sway', 'vec4')
  const swaying = positionLocal.add(sway.xyz.mul(sin(time.mul(attribute<'float'>('rate', 'float')).add(sway.w))))
  const adrift = stone(null)
  adrift.positionNode = swaying
  const paving = add(facets(floor.geometry), stone(moonOnFloor, engrave), 2)
  const scenery = [add(facets(standing), stone(moonOnRuins), 1), paving, add(facets(drift), adrift, 3)]
  for (const mesh of [add(join([standing, floor.geometry]), inkMaterial(), 4), add(drift, inkMaterial(swaying), 5)]) mesh.layers.set(1)
  add(place(part(new THREE.OctahedronGeometry(0.1).scale(1, 1.5, 1), 0), LANTERN.x, LANTERN.y, LANTERN.z), glowMaterial(0x6fc0ff, 1.7), 1)

  root.traverse((o) => { o.matrixAutoUpdate = false }) // none of it ever moves
  return {
    root,
    moonOnFloor,
    scenery,
    get shining() { return inGlow.value > 0 },
    /** The glow pass is being drawn: only the runes may shine. */
    set shining(on: boolean) { inGlow.value = on ? 1.6 : 0 },
    glow(value, color) {
      amount.value = value
      // The glow pass skips the scenery in a fight, but not runes that shine.
      if (value > 0.05) paving.layers.enable(0)
      else paving.layers.disable(0)
      if (color) tint.value.copy(color)
    },
    update() {
      time.value = clock.time
    },
  }
}
