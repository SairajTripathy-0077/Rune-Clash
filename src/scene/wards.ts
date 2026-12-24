// The four wards. Solid ones are convex chunks cut from one block, so they can crack and shatter; the vertex shader moves every chunk.
// The fight is seen from behind the player's shoulder: wards stay below the chest in the middle and on the side the camera
// looks past (x < 0), so nothing that flies is hidden, and rise tall only on the far side (x > 0).
import * as THREE from 'three/webgpu'
import { attribute, exp, float, Fn, fract, frontFacing, mix, normalGeometry, normalLocal, normalView, positionGeometry, rotate, select, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clock, damp } from './clock.ts'
import { DROP, edge, FLAME, noiseMap, SHARD, SMOKE, SPARK, STAR, type Particles, type Style } from './particles.ts'
import { toonMaterial } from './toon.ts'
import type { Tier } from '../rules/rune.ts'
import type { Stage, Vfx } from '../types.ts'

type Num = THREE.Node<'float'>
type Vec = THREE.Node<'vec3'>
const { PI, cos, max, min, sin: sn } = Math
const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const rgb = (r: number, g: number, b: number) => new THREE.Color(r, g, b)

// Fixed seed, so the wards look the same on every visit.
let seed = 11
const rand = (low = 0, high = 1) => low + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (high - low)

// ---- cutting convex chunks ----
// Every edge remembers how it was made: a corner of the shape, or a crack where two chunks meet.
const CORNER = 0, CRACK = 1, INSIDE = 2
type Face = { points: THREE.Vector3[]; tags: number[]; inside: boolean }
type Chunk = Face[]

function block(low: THREE.Vector3, high: THREE.Vector3): Chunk {
  const at = (i: number) => vec(i & 1 ? high.x : low.x, i & 2 ? high.y : low.y, i & 4 ? high.z : low.z)
  return [[1, 3, 7, 5], [0, 4, 6, 2], [2, 6, 7, 3], [0, 1, 5, 4], [4, 5, 7, 6], [0, 2, 3, 1]]
    .map((corners) => ({ points: corners.map(at), tags: [0, 0, 0, 0], inside: false }))
}

/** Keep the side of a plane where normal . p <= reach, and close the cut. */
function cut(chunk: Chunk, normal: THREE.Vector3, reach: number, tag = CORNER): Chunk {
  const out: Chunk = [], rim: THREE.Vector3[] = []
  for (const { points, tags, inside } of chunk) {
    const face: Face = { points: [], tags: [], inside }
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length], da = a.dot(normal) - reach, db = b.dot(normal) - reach
      if (da <= 0) { face.points.push(a); face.tags.push(tags[i]) }
      if (da <= 0 === db <= 0) return
      const x = a.clone().lerp(b, da / (da - db))
      face.points.push(x)
      face.tags.push(da <= 0 ? tag : tags[i])
      if (!rim.some((p) => p.distanceToSquared(x) < 1e-9)) rim.push(x)
    })
    if (face.points.length > 2) out.push(face)
  }
  if (rim.length > 2) {
    const centre = middle(rim), side = rim[0].clone().sub(centre).normalize(), up = vec().crossVectors(normal, side)
    const turn = (p: THREE.Vector3) => Math.atan2(up.dot(p) - up.dot(centre), side.dot(p) - side.dot(centre))
    out.push({ points: rim.sort((a, b) => turn(a) - turn(b)), tags: rim.map(() => tag), inside: tag !== CORNER })
  }
  return out
}

const middle = (points: THREE.Vector3[]) => points.reduce((sum, p) => sum.add(p), vec()).divideScalar(points.length)

/** Break a chunk into the cells around these seeds. */
const fracture = (chunk: Chunk, seeds: THREE.Vector3[]) => seeds.map((a) => seeds.reduce((cell, b) => {
  if (a === b) return cell
  const normal = b.clone().sub(a).normalize()
  return cut(cell, normal, normal.dot(a.clone().add(b).multiplyScalar(0.5)), CRACK)
}, chunk)).filter((cell) => cell.length > 3)

/**
 * Collects chunks into one geometry. pivot: chunk centre and rise delay. info: distance to the nearest edge, that edge's tag,
 * a random number per chunk, and what the chunk is made of (0 the body, 1 the second material).
 */
function sculptor() {
  const position: number[] = [], normal: number[] = [], color: number[] = [], pivot: number[] = [], info: number[] = []
  const tint = new THREE.Color(), across = vec(), foot = vec(), n = vec()
  return {
    add(chunk: Chunk, hex: number, delay: number, stuff = 0, at = new THREE.Matrix4()) {
      const faces = chunk.map((f) => ({ ...f, points: f.points.map((p) => p.clone().applyMatrix4(at)) }))
      const centre = middle(faces.flatMap((f) => f.points)), random = rand()
      tint.setHex(hex).multiplyScalar(0.85 + random * 0.3)
      const push = (p: THREE.Vector3, distance: number, tag: number) => {
        position.push(p.x, p.y, p.z)
        // Outlines grow along this normal: straight from the centre keeps them closed at every corner.
        n.subVectors(p, centre).normalize()
        normal.push(n.x, n.y, n.z)
        color.push(tint.r, tint.g, tint.b)
        pivot.push(centre.x, centre.y, centre.z, delay)
        info.push(distance, tag, random, stuff)
      }
      for (const { points, tags, inside } of faces) {
        const hub = middle(points)
        points.forEach((a, i) => {
          const b = points[(i + 1) % points.length], tag = inside ? INSIDE : min(tags[i], CRACK)
          across.subVectors(b, a).normalize()
          const distance = foot.subVectors(hub, a).cross(across).length()
          push(hub, distance, tag); push(a, 0, tag); push(b, 0, tag)
        })
      }
    },
    /** An open surface of the second material that grows from one point. out: which way it faces, so outlines stay behind it. */
    skin(geometry: THREE.BufferGeometry, root: THREE.Vector3, out: 1 | -1) {
      const p = geometry.toNonIndexed().attributes.position
      for (let i = 0; i < p.count; i++) {
        position.push(p.getX(i), p.getY(i), p.getZ(i))
        n.fromBufferAttribute(p, i).normalize().multiplyScalar(out)
        normal.push(n.x, n.y, n.z)
        color.push(0, 0, 0)
        pivot.push(root.x, root.y, root.z, 0.14)
        info.push(1, CORNER, 0, 1)
      }
    },
    finish() {
      const geometry = new THREE.BufferGeometry()
      for (const [name, list, size] of [['position', position, 3], ['normal', normal, 3], ['color', color, 3], ['pivot', pivot, 4], ['info', info, 4]] as const) {
        geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size))
      }
      return geometry
    },
  }
}

// ---- what the shaders know about each ward ----
const NEVER = 99
/** Seconds since it rose, was struck and broke; 0-1 of the way down; brightness; 1 when fizzled. */
const fresh = () => ({ age: 0, hit: NEVER, broken: 0, fall: 0, power: 1, weak: 0 })
type State = ReturnType<typeof fresh>
// Each mesh keeps its own values, so both mages share one material.
const own = (key: keyof State) => uniform(0).onObjectUpdate(({ object }) => (object!.userData as State)[key])
const age = own('age'), hit = own('hit'), broken = own('broken'), fall = own('fall'), power = own('power'), weak = own('weak')
const time = uniform(0)

const pivot = attribute<'vec4'>('pivot', 'vec4'), info = attribute<'vec4'>('info', 'vec4')
const distance = varying(info.x), tag = varying(info.y), random = varying(info.z), stuff = varying(info.w)
const grain = texture(noiseMap, varying(positionGeometry.xy.add(positionGeometry.z.mul(vec2(0.7, 0.4))).mul(0.55)))

/** Overshoots by about a tenth before it settles. */
const pop = (t: Num) => {
  const q = t.clamp().sub(1)
  return q.mul(q).mul(q.mul(3.1).add(2.1)).add(1)
}

/**
 * Moves each chunk. hidden: how far from its place it starts and ends. grows: it also scales up from nothing.
 * fling: extra push when it shatters.
 */
const move = (face: THREE.Vector3, hidden: (random: Vec) => Vec, grows: boolean, fling: THREE.Vector3) => Fn(() => {
  const at = vec3(face.x, face.y, face.z), centre = pivot.xyz, away = centre.sub(at), reach = away.length()
  const wild = fract(info.z.mul(vec3(13.7, 71.3, 37.9))).mul(2).sub(1).toVar()
  const body = info.w.lessThan(0.5)
  const shown = pop(age.sub(pivot.w).div(0.24)).mul(smoothstep(0, 1, fall.mul(1.6).sub(grows ? info.z.mul(0.6) : pivot.w.mul(3))).oneMinus()).toVar()
  const scale = (grows ? select(body, shown, shown.min(1)) : float(1))
    .mul(select(body, smoothstep(0.65, 1.2, broken), smoothstep(0, 0.2, broken)).oneMinus())
    .mul(weak.mul(info.z.mul(0.5).add(centre.y.mul(0.35)).step(0.95)).oneMinus())
  const spin = wild.mul(broken.mul(7)).toVar()
  normalLocal.assign(rotate(normalGeometry, spin))
  const flight = exp(broken.mul(-1.7)).oneMinus().div(1.7)
  const thrown = away.add(wild.mul(0.5)).normalize().mul(info.z.mul(3).add(2.5)).add(vec3(fling.x, fling.y, fling.z)).mul(flight)
  const ripple = sin(reach.mul(7).sub(hit.mul(26))).mul(exp(hit.mul(-6))).mul(0.1)
  const place = centre.add(hidden(wild).mul(shown.oneMinus())).add(thrown).add(vec3(0, broken.mul(broken).mul(-5), ripple)).toVar()
  place.y.assign(select(broken.greaterThan(0), place.y.max(0.06), place.y))
  return place.add(rotate(positionGeometry.sub(centre), spin).mul(scale))
})()

/** Light that a blow leaves behind: a ring racing out from the hit, and a slow afterglow around it. */
const struckGlow = (face: THREE.Vector3) => {
  const reach = varying(positionGeometry).distance(vec3(face.x, face.y, face.z))
  return smoothstep(0, 0.3, reach.sub(hit.mul(5)).abs()).oneMinus().mul(exp(hit.mul(-3)))
    .add(smoothstep(0.1, 1.5, reach).oneMinus().mul(exp(hit.mul(-1.8))))
}
const GOLD = vec3(1.1, 0.55, 0.05), HOT = vec3(2.1, 1.5, 0.42), ORANGE = vec3(0.98, 0.25, 0.008), RED = vec3(0.42, 0.018, 0.012)

type Look = { geometry: THREE.BufferGeometry; material: THREE.Material; face: THREE.Vector3 }

// ---- Stone Wall ----
function stoneWall(): Look {
  const face = vec(0, 0.95, 1.44)
  const { add, finish } = sculptor()
  const heights = [0.62, 0.95, 0.78, 1.12, 1.3, 2.45, 1.8]
  const order = [6, 5, 4, 3, 2, 1, 0]
  heights.forEach((height, i) => {
    const a = (i - 3) * 0.36, w = rand(0.21, 0.31)
    let slab = block(vec(-w, -0.5, -0.17), vec(w, height, 0.19))
    const peak = rand(-0.12, 0.12)
    for (const s of [-1, 1]) {
      const n = vec(s * rand(0.45, 1.1), 1, rand(-0.3, 0.5)).normalize()
      slab = cut(slab, n, n.dot(vec(peak, height - 0.02, 0)))
      const bevel = vec(s, rand(0, 0.12), rand(0.7, 1.1)).normalize()
      slab = cut(slab, bevel, bevel.dot(vec(s * w * 0.72, height * 0.6, 0.19)))
      const back = vec(s, rand(0, 0.1), -1).normalize()
      slab = cut(slab, back, back.dot(vec(s * w * 0.8, height * 0.6, -0.17)))
    }
    const count = height > 1.5 ? 4 : 3
    const seeds = Array.from({ length: count }, (_, k) => vec(rand(-0.36, 0.36), ((k + 0.45) / count) * height + rand(-0.12, 0.12), rand(-0.08, 0.08)))
    const at = new THREE.Matrix4().makeRotationY(a).setPosition(sn(a) * 1.25, 0, cos(a) * 1.25)
    at.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rand(-0.02, 0.1), rand(-0.2, 0.2), -(i - 3) * 0.05 + rand(-0.07, 0.07))))
    for (const chunk of fracture(slab, seeds)) add(chunk, 0x8f7d78, order.indexOf(i) * 0.03, 0, at)
  })
  // Rubble the slabs pushed up.
  for (let i = 0; i < 11; i++) {
    const a = rand(-1.3, 1.3), r = rand(1.5, 1.72), s = rand(0.07, 0.17)
    let rock = block(vec(-s, -s, -s), vec(s, s * 0.8, s))
    for (let k = 0; k < 6; k++) rock = cut(rock, vec(rand(-1, 1), rand(-0.4, 1), rand(-1, 1)).normalize(), s * rand(0.75, 1))
    add(rock, 0x857470, 0.08 + i * 0.015, 0, new THREE.Matrix4().makeRotationY(a).setPosition(sn(a) * r, 0.03, cos(a) * r))
  }

  const material = toonMaterial({ flat: true })
  material.positionNode = move(face, () => vec3(0, -2.9, 0), false, vec(0, 2.4, -0.4))
  const glow = struckGlow(face)
  const chip = edge(grain.g.mul(0.05).sub(distance)).mul(tag.lessThan(0.5).toFloat())
  const stain = edge(grain.g.sub(0.52))
  material.colorNode = mix(vec3(1), vec3(1.55, 1.5, 1.45), chip).mul(mix(vec3(1), vec3(0.76, 0.72, 0.8), stain))
  const width = grain.g.sub(0.3).max(0).mul(0.12).add(glow.mul(0.035)).add(select(tag.greaterThan(1.5), float(0.03), float(0)))
  const seam = edge(width.sub(distance)).mul(tag.greaterThan(0.5).toFloat())
  const core = edge(width.mul(0.45).sub(distance)).mul(tag.greaterThan(0.5).toFloat())
  material.emissiveNode = mix(ORANGE.mul(0.75), mix(GOLD, HOT, glow.clamp()), core).mul(seam).mul(power)
  return { geometry: finish(), material, face }
}

// ---- Magma Shell ----
function magmaShell(): Look {
  const size = vec(1.4, 3, 1.3), face = vec(0, 0.95, 1.25)
  /** Where the shell has broken off. */
  const torn = (p: THREE.Vector3) => p.y * size.y > 0.95 + 0.62 * p.x * size.x + max(0, p.x) * 0.5
  const { add, skin, finish } = sculptor()
  const seeds: THREE.Vector3[] = []
  // Evenly spread points on the front upper quarter of a sphere, with some disorder.
  for (let i = 0; i < 104; i++) {
    const y = 1 - (i + 0.5) / 52, a = i * 2.39996, r = Math.sqrt(1 - y * y)
    const p = vec(cos(a) * r + rand(-0.07, 0.07), y + rand(-0.07, 0.07), sn(a) * r + rand(-0.07, 0.07)).normalize()
    if (p.y > -0.05 && p.z > -0.2) seeds.push(p)
  }
  const squash = new THREE.Matrix4().makeScale(size.x, size.y, size.z)
  for (const a of seeds) {
    if (torn(a)) continue
    let plate = block(vec(-1.4, -0.05, -0.12), vec(1.4, 1.4, 1.4))
    for (const b of seeds) {
      if (a === b || a.distanceTo(b) > 0.9) continue
      plate = cut(plate, b.clone().sub(a).normalize(), -rand(0.012, 0.024), INSIDE)
    }
    plate = cut(plate, a.clone().add(vec(rand(-0.1, 0.1), rand(-0.1, 0.1), rand(-0.1, 0.1))).normalize(), rand(1, 1.15))
    plate = cut(plate, a.clone().negate(), -0.87)
    if (plate.length > 3) add(plate, 0x5c4652, a.y * 0.13, 0, squash)
  }
  // Molten rock under the plates, facing both ways.
  const melt = new THREE.SphereGeometry(0.955, 26, 11, PI, PI, 0, PI / 2).applyMatrix4(squash)
  if (melt.attributes.position.getZ(200) < 0) melt.rotateY(PI)
  const hub = vec(), corner = vec(), kept: number[] = [], all = melt.index!
  for (let i = 0; i < all.count; i += 3) {
    const triangle = [0, 1, 2].map((k) => all.getX(i + k))
    hub.set(0, 0, 0)
    for (const k of triangle) hub.add(corner.fromBufferAttribute(melt.attributes.position, k))
    hub.divideScalar(3).divide(size)
    hub.y += 0.02
    if (!torn(hub)) kept.push(...triangle)
  }
  melt.setIndex(kept)
  const inner = melt.clone()
  const order = inner.index!
  for (let i = 0; i < order.count; i += 3) { const k = order.getX(i); order.setX(i, order.getX(i + 1)); order.setX(i + 1, k) }
  skin(melt, vec(0, 0, 0.3), 1)
  skin(inner, vec(0, 0, 0.3), -1)

  const material = toonMaterial({ flat: true })
  material.positionNode = move(face, () => vec3(0, -0.5, 0).sub(pivot.xyz.mul(vec3(0.35, 0.2, 0.35))), true, vec(0, 1.6, 2.6))
  const glow = struckGlow(face)
  const body = stuff.lessThan(0.5)
  const rim = grain.g.mul(0.055)
  const chip = edge(rim.sub(distance)).mul(tag.lessThan(1.5).toFloat())
  const singed = edge(grain.g.mul(0.03).sub(distance)).mul(tag.lessThan(1.5).toFloat())
  material.colorNode = mix(vec3(1), vec3(2.1, 1.7, 1.7), chip.mul(edge(grain.r.sub(0.35)))).mul(mix(vec3(1), vec3(0.68), edge(grain.g.sub(0.55))))
  const flow = texture(noiseMap, varying(positionGeometry.xy.mul(0.4)).add(vec2(time.mul(0.03), time.mul(-0.06)))).g
  const heat = flow.add(glow.mul(0.5)).add(power.sub(1).mul(0.35))
  const molten = mix(mix(RED, ORANGE, edge(heat.sub(0.34))), HOT, edge(heat.sub(0.62)))
  // Plates are lit from below along their broken sides, and crack further where they are hit.
  const vein = edge(glow.mul(0.09).sub(grain.g.sub(0.5).abs())).mul(glow.clamp())
  const side = select(tag.greaterThan(1.5), mix(RED, ORANGE, edge(flow.sub(0.45))), mix(RED.mul(singed), HOT, vein))
  material.emissiveNode = select(body, side, molten).mul(power)
  return { geometry: finish(), material, face }
}

// ---- Obsidian Aegis ----
/** The mark engraved in the aegis: a shard, two flames and a wave in a ring. */
function engraving() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const g = canvas.getContext('2d')!
  g.fillRect(0, 0, 512, 512)
  g.translate(256, 256)
  g.strokeStyle = '#fff'
  g.lineJoin = 'miter'
  const line = (width: number, points: number[][], closed = false) => {
    g.lineWidth = width
    g.beginPath()
    points.forEach(([x, y]) => g.lineTo(x, y))
    if (closed) g.closePath()
    g.stroke()
  }
  const ring = (x: number, y: number, r: number, width: number, from = 0, to = PI * 2) => {
    g.lineWidth = width
    g.beginPath()
    g.arc(x, y, r, from, to)
    g.stroke()
  }
  const corner = (i: number, r: number) => [sn(i * PI * 2 / 3) * r, -cos(i * PI * 2 / 3) * r]
  for (let i = 0; i < 3; i++) {
    ring(0, 0, 196, 11, -PI / 2 + i * PI * 2 / 3 + 0.24, -PI / 2 + (i + 1) * PI * 2 / 3 - 0.24)
    const [x, y] = corner(i, 196)
    line(10, [[x, y - 34], [x + 26, y], [x, y + 34], [x - 26, y]], true)
  }
  ring(0, 0, 164, 4)
  // A shard of glass between two horns of flame, over a wave.
  line(10, [[0, -138], [40, -30], [0, 84], [-40, -30]], true)
  line(6, [[-40, -30], [0, -8], [40, -30]])
  line(6, [[0, -8], [0, 84]])
  for (const s of [-1, 1]) {
    g.lineWidth = 10
    g.beginPath()
    g.moveTo(s * 66, -112)
    g.quadraticCurveTo(s * 148, -10, s * 58, 72)
    g.quadraticCurveTo(s * 92, -4, s * 66, -112)
    g.stroke()
  }
  g.lineWidth = 8
  g.beginPath()
  g.moveTo(-96, 104)
  g.quadraticCurveTo(-48, 84, 0, 110)
  g.quadraticCurveTo(48, 136, 96, 104)
  g.stroke()
  for (let i = 0; i < 24; i++) if (i % 8) {
    const a = (i / 24) * PI * 2
    line(5, [[sn(a) * 164, -cos(a) * 164], [sn(a) * 178, -cos(a) * 178]])
  }
  const map = new THREE.CanvasTexture(canvas)
  map.anisotropy = 8
  return map
}

function obsidianAegis(): Look {
  const face = vec(-0.1, 0.95, 1.5)
  const { add, finish } = sculptor()
  /** A shield cut like a gem from its outline, in a gold setting. */
  const gem = (outline: number[][], depth: number, count: number, delay: number, at: THREE.Matrix4) => {
    const low = vec(min(...outline.map((p) => p[0])), min(...outline.map((p) => p[1]))), high = vec(max(...outline.map((p) => p[0])), max(...outline.map((p) => p[1])))
    let glass = block(low.clone().setZ(-depth * 0.7), high.clone().setZ(depth)), setting = block(low.clone().subScalar(0.2).setZ(-0.07), high.clone().addScalar(0.2).setZ(0.07))
    outline.forEach(([x, y], i) => {
      const [x2, y2] = outline[(i + 1) % outline.length], out = vec(y2 - y, x - x2, 0).normalize(), on = vec(x, y, 0)
      setting = cut(setting, out, out.dot(on) + 0.05)
      for (const [lean, inset] of [[0.55, 0], [1.9, 0.13]]) for (const s of [1, -1]) {
        const n = out.clone().setZ(s * lean).normalize()
        glass = cut(glass, n, n.dot(on.clone().addScaledVector(out, -inset).setZ(s * inset / 0.62)))
      }
    })
    // A keel down the middle, front and back.
    for (const s of [1, -1]) for (const side of [1, -1]) {
      const n = vec(side * 0.17, 0, s).normalize()
      glass = cut(glass, n, n.z * s * depth * (s > 0 ? 1 : 0.7))
    }
    const seeds = Array.from({ length: count }, (_, i) => {
      const t = (i + 0.5) / count, a = i * 2.39996, r = Math.sqrt(t) * 0.5
      return vec(low.x + (high.x - low.x) * (0.5 + cos(a) * r), low.y + (high.y - low.y) * (0.56 + sn(a) * r), rand(-0.03, 0.03))
    })
    const late = (chunk: Chunk) => delay + middle(chunk.flatMap((f) => f.points)).y * 0.045
    for (const chunk of fracture(glass, seeds)) add(chunk, 0x120b1c, late(chunk), 0, at)
    for (const chunk of fracture(setting, seeds)) add(chunk, 0xb5762a, late(chunk), 1, at)
  }
  // Clockwise from the peak, seen from behind. The great shield, then smaller ones stepping down across the front.
  const TURN = 0.5, centre = vec(1.42, 0.05, 0.95)
  gem([[0, 3.3], [-0.78, 2.72], [-0.84, 1.7], [-0.56, 0.75], [0, 0], [0.56, 0.75], [0.84, 1.7], [0.78, 2.72]],
    0.4, 14, 0, new THREE.Matrix4().makeRotationY(TURN).setPosition(centre))
  for (const [x, y, z, size, turn] of [[0.36, 0.04, 1.36, 1.42, 0.12], [-0.42, 0.04, 1.36, 1.14, -0.16], [-1.12, 0.04, 1.04, 0.98, -0.62]]) {
    const w = 0.33 * (0.6 + size * 0.3)
    gem([[0, size], [-w, size * 0.7], [-w * 0.86, size * 0.32], [0, 0], [w * 0.86, size * 0.32], [w, size * 0.7]], 0.15, 5, 0.06 - x * 0.05,
      new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z))
  }

  const material = toonMaterial({ flat: true })
  material.positionNode = move(face, (wild) => wild.mul(vec3(0.5, 0.2, 0.7)).add(vec3(0, -1.3, 0)), true, vec(0, 2, -0.3))
  const glow = struckGlow(face)
  const local = varying(positionGeometry), glass = stuff.lessThan(0.5)
  const facing = normalView.dot(vec3(-0.42, 0.62, 0.66))
  // Reflections in hard bands: a tone for each facet, and slanted streaks that slide as the view changes.
  const streak = fract(local.x.mul(0.4).add(local.y.mul(0.55)).add(normalView.x.mul(1.7)).add(random.mul(0.04))).sub(0.5).abs()
  const sheen = edge(float(0.075).sub(streak)).add(edge(float(0.014).sub(streak.sub(0.12).abs())))
  const tone = mix(mix(vec3(0.002, 0.001, 0.008), vec3(0.01, 0.005, 0.034), edge(facing.sub(0.35))), vec3(0.036, 0.016, 0.11), edge(facing.sub(0.74)))
  const pane = tone.add(vec3(0.075, 0.05, 0.2).mul(sheen).mul(edge(facing.sub(0.25)).mul(0.7).add(0.3)))
  const across = local.sub(vec3(centre.x, centre.y, centre.z)).dot(vec3(cos(TURN), 0, -sn(TURN)))
  const rune = texture(engraving(), vec2(across, local.y.sub(1.78)).div(1.16).add(0.5)).r.mul(across.abs().lessThan(0.6).toFloat())
  const carved = smoothstep(0.35, 0.65, rune)
  const lines = edge(float(0.012).sub(distance)).mul(tag.lessThan(0.5).toFloat())
  const gap = glow.mul(0.035).add(weak.mul(0.012)).mul(grain.g.add(0.5))
  const cracks = edge(gap.sub(distance)).mul(tag.greaterThan(0.5).toFloat()).mul(smoothstep(0.001, 0.004, gap))
  const pulse = sin(time.mul(2.2).sub(local.y.mul(2))).mul(0.18).add(0.95)
  const inlay = mix(vec3(0.62, 0.25, 1.75), vec3(1.7, 1.15, 0.35), edge(local.y.sub(1.78).add(grain.g.sub(0.5).mul(0.9)))).mul(pulse)
  const dark = mix(mix(pane, mix(vec3(0.42, 0.18, 1.1), vec3(0.95, 0.55, 0.12), smoothstep(0.4, 2.6, local.y)), lines), inlay, carved)
  material.emissiveNode = select(glass, mix(dark, vec3(1.5, 1, 2.2), cracks), mix(vec3(0.02, 0.006, 0), vec3(0.75, 0.4, 0.05), lines).mul(pulse).add(HOT.mul(cracks))).mul(power)
  return { geometry: finish(), material, face }
}

// ---- Healing Tide ----
function healingTide(): Look {
  const face = vec(0, 0.95, 1.4)
  // Cross-section of a breaking wave, as a path that leans in, climbs, then rolls over outwards. Height 1.
  const roll = [[0, 0]]
  const STEPS = 16
  for (let j = 0; j < STEPS; j++) {
    const heading = (122 - 285 * ((j + 0.5) / STEPS) ** 2.1) * PI / 180
    const [x, y] = roll[j]
    roll.push([x + cos(heading) * (1 - j / STEPS * 0.55), y + sn(heading) * (1 - j / STEPS * 0.55)])
  }
  const top = max(...roll.map((p) => p[1]))
  const sweep = (from: number, to: number, around: number, up: number, at: (a: number, t: number, j: number) => number[]) => {
    const g = new THREE.PlaneGeometry(1, 1, around, up), p = g.attributes.position, u = g.attributes.uv
    for (let i = 0; i < p.count; i++) {
      const t = u.getX(i), j = Math.round(u.getY(i) * up)
      p.setXYZ(i, ...at(from + (to - from) * t, t, j) as [number, number, number])
    }
    return g
  }
  const smooth = THREE.MathUtils.smoothstep
  const wave = sweep(-1.1 * PI, 0.82 * PI, 100, STEPS, (a, t, j) => {
    const height = (0.22 + (0.72 + 0.07 * cos(a * 6.5)) * Math.exp(-(Math.abs(a / 1.5) ** 4)) + 1.35 * Math.exp(-(((a - 1.05) / 0.5) ** 2))) * smooth(t, 0, 0.12) * (1 - smooth(t, 0.86, 1))
    // The lip hangs in claws.
    const claw = max(0, j / STEPS - 0.62) * (0.35 + 0.65 * sn(a * 10 + 1.5 * sn(a * 3))) * height
    const r = 1.28 - 0.12 * a / PI + (roll[j][0] / top) * height * 0.66 + claw * 0.35
    return [sn(a) * r, (roll[j][1] / top) * height - claw * 0.6, cos(a) * r]
  })
  // A thinner ribbon climbing around the caster.
  const ribbon = sweep(0.75 * PI, -1.55 * PI, 90, 4, (a, t, j) => {
    const w = (j / 4 - 0.5) * 0.24 * max(0, sn(t * PI)) ** 0.8, r = 0.98 + 0.05 * sn(a * 3)
    return [sn(a) * (r + w * 0.35), 0.3 + 0.75 * t + w + 0.06 * sn(a * 4), cos(a) * (r + w * 0.35)]
  })
  const mark = (g: THREE.BufferGeometry, value: number) => g.setAttribute('kind', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count).fill(value), 1))
  const geometry = mergeGeometries([mark(wave, 0), mark(ribbon, 1)])!

  const at = vec3(face.x, face.y, face.z), p = positionGeometry, u = uv().x, v = uv().y
  const thin = attribute<'float'>('kind', 'float'), isRibbon = varying(thin).greaterThan(0.5)
  const shown = pop(age.mul(1.25).sub(u.mul(0.1)).div(0.3)).mul(smoothstep(0, 1, fall).oneMinus())
  const reach = p.distance(at)
  const ripple = sin(reach.mul(8).sub(hit.mul(24))).mul(exp(hit.mul(-4))).mul(0.12)
  const swell = sin(u.mul(17).sub(time.mul(3.4))).mul(0.045).mul(v.add(0.4))
  const splash = broken.mul(2.6).oneMinus().max(0)
  const wide = mix(float(0.55), float(1), shown).add(swell).add(ripple).add(broken.mul(1.3))
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide })
  material.forceSinglePass = true
  material.positionNode = vec3(p.x.mul(wide), p.y.mul(shown).mul(splash.mul(0.8).add(0.2)).add(ripple.mul(0.6)).add(swell.mul(v)).max(0.02), p.z.mul(wide))

  const n = texture(noiseMap, vec2(u.mul(3.2).sub(time.mul(0.34)), v.mul(0.42)))
  const fine = texture(noiseMap, vec2(u.mul(8).sub(time.mul(0.5)), v.mul(1.1).add(time.mul(0.12))))
  const crest = select(isRibbon, v.sub(0.5).abs().mul(2), v)
  const level = crest.mul(0.8).add(n.g.sub(0.5).mul(1.1)).add(select(frontFacing, float(0), float(-0.2)))
  const DEEP = vec3(0.012, 0.06, 0.36), MID = vec3(0.03, 0.3, 0.88), PALE = vec3(0.2, 0.68, 0.98), FOAM = vec3(0.86, 0.98, 1.08), INK = vec3(0.012, 0.018, 0.13)
  const streaks = edge(float(0.045).sub(fract(crest.mul(3.2).add(n.g.mul(1.6))).sub(0.5).abs()))
  const water = mix(mix(DEEP, MID, edge(level.sub(0.18))), PALE, edge(level.sub(0.62)).max(streaks.mul(0.85)))
  const lip = crest.sub(select(isRibbon, float(0.7), float(0.84))).add(fine.r.sub(0.45).mul(0.22)).add(n.g.sub(0.5).mul(0.2)).toVar()
  const base = float(0.05).sub(v).add(fine.r.sub(0.4).mul(0.1)).add(select(isRibbon, float(-9), float(0)))
  const foam = lip.max(base)
  // Foam in two tones, darker towards its lower edge.
  const bubbles = mix(FOAM, vec3(0.36, 0.7, 0.98), edge(float(0.075).sub(foam).add(fine.r.sub(0.5).mul(0.1))).max(edge(float(0.25).sub(fine.r))))
  const glow = struckGlow(face).clamp()
  material.colorNode = mix(mix(mix(water, INK, edge(foam.add(0.035))), bubbles, edge(foam)), vec3(0.6, 0.95, 1.25), glow.mul(edge(fine.g.sub(0.5))).mul(0.8))
    .mul(power.mul(0.15).add(0.8))
  // Fingers of foam at the lip; holes while it is weak or falling apart.
  const eaten = weak.mul(0.3).add(broken.mul(1.5)).add(smoothstep(0.3, 1, fall))
  const fingers = select(isRibbon, float(1), float(1.06).sub(crest).sub(fine.r.mul(0.2)).mul(4))
  material.opacityNode = edge(fingers).mul(edge(n.g.mul(0.8).add(0.12).sub(eaten)))
  material.alphaTest = 0.02
  return { geometry, material, face }
}

// ---- behaviour ----
const CHIP: Style = { shape: SHARD, color: new THREE.Color(0x9a8068), solid: 1, size: 0.13, life: 0.8, rise: -13, spin: 9 }
const DUST: Style = { shape: SMOKE, color: new THREE.Color(0x8a7484), solid: 0.9, size: 0.5, life: 0.9, drag: 3.5, rise: 0.4, grow: 0.9, spin: 1 }
const EMBER: Style = { shape: SPARK, color: rgb(1.1, 0.6, 0.05), solid: 0.4, size: 0.055, life: 0.6, drag: 3, rise: -8, grow: -0.9 }
const DROPS: Style = { shape: DROP, color: rgb(0.04, 0.42, 1), solid: 1, size: 0.13, life: 0.75, drag: 0.6, rise: -9 }
const SPRAY: Style = { shape: DROP, color: rgb(0.45, 0.85, 1), solid: 1, size: 0.075, life: 0.7, drag: 0.8, rise: -8 }
const MOTE: Style = { shape: STAR, color: rgb(0.3, 0.75, 1.1), solid: 0.2, size: 0.13, life: 1.1, drag: 1, rise: 0.9, grow: -1 }
const LICK: Style = { shape: FLAME, color: rgb(0.98, 0.25, 0.008), solid: 1, size: 0.42, life: 0.42, drag: 2.5, rise: 3, grow: -0.4 }
const SPIT: Style = { shape: SPARK, color: rgb(0.98, 0.25, 0.008), solid: 0.6, size: 0.075, life: 0.75, drag: 1.2, rise: -9, grow: -0.7 }
const GLASS: Style = { shape: SHARD, color: rgb(0.2, 0.09, 0.55), solid: 1, size: 0.14, life: 0.9, rise: -11, spin: 11 }
const GLINT: Style = { shape: STAR, color: rgb(0.6, 0.25, 1.2), solid: 0.3, size: 0.2, life: 0.6, drag: 3, grow: -1 }

/** puff: thrown up along the floor as it rises. idle: drifts off while it stands, per second. bits: fly when struck. */
const KINDS = [
  { id: 'stone-wall', make: stoneWall, light: 0xffa040, puff: DUST, puffs: 16, bits: [CHIP, EMBER], count: 26, idle: EMBER, rate: 3 },
  { id: 'healing-tide', make: healingTide, light: 0x3aa8ff, puff: DROPS, puffs: 26, bits: [DROPS, SPRAY], count: 34, idle: MOTE, rate: 9 },
  { id: 'magma-shell', make: magmaShell, light: 0xff7a26, puff: LICK, puffs: 16, bits: [LICK, SPIT], count: 34, idle: SPIT, rate: 6 },
  { id: 'obsidian-aegis', make: obsidianAegis, light: 0x9a5cff, puff: GLINT, puffs: 26, bits: [GLASS, GLINT], count: 34, idle: GLINT, rate: 7 },
]
const TIERS: Record<Tier, { wide: number; tall: number; power: number; bits: number }> = {
  fizzle: { wide: 0.76, tall: 0.8, power: 0.6, bits: 0.5 },
  steady: { wide: 1, tall: 1, power: 1, bits: 1 },
  perfect: { wide: 1.1, tall: 1.05, power: 1.3, bits: 1.5 },
}
const DROP_TIME = 0.5, SHATTER_TIME = 1.25

export function createWards(stage: Stage, particles: Particles): { ward: Vfx['ward']; update(): void } {
  const kinds = KINDS.map((kind) => ({ ...kind, ...kind.make(), color: new THREE.Color(kind.light) }))
  // One slot per mage, each with a mesh for every ward.
  const slots = [0, 1].map(() => {
    const root = new THREE.Group()
    const meshes = kinds.map(({ geometry, material }) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.frustumCulled = false
      mesh.castShadow = !(material instanceof THREE.MeshBasicNodeMaterial)
      root.add(mesh)
      return mesh
    })
    // Drawn tiny and under the floor for a few frames, so the shaders are ready before the first ward.
    root.position.y = -3
    root.scale.setScalar(1e-3)
    for (const mesh of meshes) Object.assign(mesh.userData, fresh(), { age: 9 })
    stage.scene.add(root)
    return { root, meshes, state: meshes[0].userData as State, kind: kinds[0], tier: TIERS.steady, up: false, falling: false, cast: 0, debt: 0 }
  })
  type Slot = (typeof slots)[number]
  let warming = 4

  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const p = vec(), v = vec(), light = vec()
  const jitter = (spread: number) => (Math.random() - 0.5) * 2 * spread

  /** Emit from a place in the ward's own space: x to its side, z towards the opponent. */
  function throwBit({ root, tier }: Slot, style: Style, x: number, y: number, z: number, vx: number, vy: number, vz: number, delay = 0) {
    p.set(x, y, z).applyMatrix4(root.matrixWorld)
    v.set(vx, vy, vz).applyQuaternion(root.quaternion)
    particles.emit(style, p.x, p.y, p.z, v.x, v.y, v.z, 0.6 + tier.bits * 0.4, delay)
  }
  /** Bits bursting from the hit point, back at the attacker. */
  function burst(slot: Slot, count: number, speed: number, spread: number) {
    const { kind } = slot, at = kind.face
    for (let i = 0; i < count * slot.tier.bits; i++) {
      const a = Math.random() * PI * 2, out = speed * (0.35 + Math.random() * 0.65)
      throwBit(slot, kind.bits[i % 2], at.x + jitter(spread), at.y + jitter(spread), at.z + 0.1, cos(a) * out, sn(a) * out * 0.8 + 1.5, out * (0.3 + Math.random() * 0.7))
    }
  }
  function hide(slot: Slot) {
    slot.up = false
    for (const mesh of slot.meshes) mesh.visible = false
  }

  return {
    ward(caster, spell, tierName) {
      const slot = slots[caster.root.position.x < 0 ? 0 : 1], index = kinds.findIndex((k) => k.id === spell.id)
      if (index < 0) throw new Error(`${spell.name} is not a ward`)
      const { root } = slot, kind = kinds[index], tier = TIERS[tierName], cast = ++slot.cast
      hide(slot)
      Object.assign(slot, { kind, tier, up: true, falling: false, debt: 0, state: slot.meshes[index].userData })
      Object.assign(slot.state, fresh(), { power: tier.power, weak: tierName === 'fizzle' ? 1 : 0 })
      slot.meshes[index].visible = true
      root.position.copy(caster.root.position)
      root.rotation.y = caster.root.rotation.y
      root.scale.set(tier.wide, tier.tall, tier.wide)
      root.updateMatrixWorld(true)

      for (let i = 0; i < kind.puffs * tier.bits; i++) {
        const a = jitter(1.25), r = 1.3 + jitter(0.15), out = 0.8 + Math.random() * 1.6
        throwBit(slot, kind.puff, sn(a) * r, 0.1, cos(a) * r, sn(a) * out, kind.puff === DUST ? 0.8 : 1.5 + Math.random() * 3.5, cos(a) * out, Math.random() * 0.2)
      }
      for (let i = 0; i < 14 * tier.bits; i++) {
        const a = jitter(1.2)
        throwBit(slot, kind.bits[0], sn(a) * 1.35, 0.15, cos(a) * 1.35, sn(a) * 1.5, 3 + Math.random() * 3, cos(a) * 1.5, Math.random() * 0.18)
      }

      const live = () => slot.cast === cast && slot.up && !slot.falling && !slot.state.broken
      return {
        struck() {
          if (!live()) return
          slot.state.hit = 0
          burst(slot, kind.count, 5, 0.12)
        },
        end(broken) {
          if (!live()) return
          if (!broken) { slot.falling = true; return }
          slot.state.hit = 0
          slot.state.broken = 1e-3
          burst(slot, kind.count * 1.8, 8, 0.6)
          if (kind.puff === DUST) for (let i = 0; i < 9; i++) throwBit(slot, DUST, jitter(1), 0.3 + Math.random(), 1.2, jitter(2), jitter(0.8), jitter(1.5), Math.random() * 0.1)
        },
      }
    },

    update() {
      if (warming > 0 && --warming === 0) for (const slot of slots) if (!slot.up) hide(slot)
      const { dt } = clock
      time.value = clock.time
      for (const slot of slots) {
        const { state, kind, tier } = slot
        if (!slot.up) continue
        state.age += dt
        state.hit += dt
        if (state.broken) state.broken += dt
        if (slot.falling) state.fall = min(1, state.fall + dt / DROP_TIME)
        const flicker = state.weak ? 0.75 + 0.25 * sn(clock.time * 9) * sn(clock.time * 14.3) : 1
        state.power += (tier.power * flicker - state.power) * damp(20)
        if (state.fall === 1 || state.broken > SHATTER_TIME) { hide(slot); continue }

        const holding = !slot.falling && !state.broken
        if (holding && state.age > 0.4) for (slot.debt += kind.rate * tier.bits * dt; slot.debt > 1; slot.debt--) {
          const a = jitter(1.1)
          throwBit(slot, kind.idle, sn(a) * 1.35, 0.2 + Math.random(), cos(a) * 1.35, jitter(0.3), 0.5 + Math.random(), jitter(0.3))
        }
        const flash = calm.matches ? 5 : 16
        const shine = (3.5 + flash * (0.7 * Math.exp(-state.age * 5) + Math.exp(-state.hit * 6))) * state.power * (1 - state.fall) * Math.exp(-state.broken * 4)
        if (shine > 0.1) stage.lightUp(light.copy(kind.face).applyMatrix4(slot.root.matrixWorld), kind.color, min(26, shine))
      }
    },
  }
}
