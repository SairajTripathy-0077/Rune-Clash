// The sly magic. Four hexes creep to their victim, take hold as a violet spiral eye opens on them, then dissolve.
import * as THREE from 'three/webgpu'
import { atan, attribute, cameraViewMatrix, cos, faceDirection, float, fract, mix, mx_noise_float, normalFlat, normalWorld, positionGeometry, select, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3 } from 'three/tsl'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { clock, tween } from './clock.ts'
import { DROP, edge, noiseMap, SHARD, SMOKE, SPARK, STAR, type Particles, type Style } from './particles.ts'
import { MOON } from './toon.ts'
import type { Tier } from '../rules/rune.ts'
import type { Stage, Vfx } from '../types.ts'

const TAU = Math.PI * 2
const INK = vec3(0.022, 0.009, 0.075)
const VIOLET = vec3(0.3, 0.12, 0.95)
const moon = vec3(MOON.x, MOON.y, MOON.z)

const rgb = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
const ghost = rgb(0.34, 0.14, 0.95), breeze = rgb(0.36, 0.95, 0.66), haze = rgb(0.3, 0.27, 0.5), vapour = rgb(0.6, 0.56, 0.8)
const fire = rgb(0.98, 0.25, 0.008), mud = rgb(0.2, 0.12, 0.075), rock = rgb(0.24, 0.17, 0.12), sea = rgb(0.04, 0.4, 1)

const WISP: Style = { shape: SPARK, color: ghost, solid: 0.5, size: 0.07, life: 0.55, drag: 2.5, rise: 1.5, grow: -0.9 }
const GUST: Style = { shape: SPARK, color: breeze, solid: 0.6, size: 0.06, life: 0.4, drag: 1.5, rise: 2, grow: -0.7 }
const DUST: Style = { shape: SMOKE, color: haze, solid: 0.9, size: 0.34, life: 0.75, drag: 3, rise: 1.1, grow: 0.9, spin: 1.6 }
const JET: Style = { shape: SMOKE, color: vapour, solid: 0.95, size: 0.2, life: 0.55, drag: 2.6, rise: 1.5, grow: 1.6, spin: 2, ember: fire }
const SPIT: Style = { shape: SPARK, color: fire, solid: 0.5, size: 0.06, life: 0.5, drag: 2, rise: -3, grow: -0.8 }
const SPLAT: Style = { shape: SMOKE, color: mud, solid: 1, size: 0.11, life: 0.7, rise: -9, spin: 3 }
const CLOD: Style = { shape: SHARD, color: rock, solid: 1, size: 0.13, life: 0.8, rise: -10, spin: 8 }
const SPRAY: Style = { shape: DROP, color: sea, solid: 0.9, size: 0.15, life: 0.6, drag: 0.6, rise: -7 }
const MOTE: Style = { shape: STAR, color: ghost, solid: 0.4, size: 0.24, life: 0.6, drag: 3, rise: 1, grow: -1 }

const TIERS = {
  fizzle: { size: 0.72, many: 0.35, ragged: 0.15, shake: 0.08 },
  steady: { size: 1, many: 1, ragged: 0, shake: 0.2 },
  perfect: { size: 1.2, many: 1.5, ragged: -0.05, shake: 0.35 },
}
const LINGER = 0.9

const { lerp, smoothstep: ramp } = THREE.MathUtils
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const easeOut = (t: number) => 1 - (1 - t) ** 3
const spread = (by: number) => (Math.random() - 0.5) * 2 * by

// ---- building blocks ----

/** Unlit and opaque. Where the field drops below zero there is a clean, antialiased hole, so nothing needs sorting. */
function cutout(color: THREE.Node<'vec3'>, field: THREE.Node<'float'>) {
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.01, alphaToCoverage: true })
  material.colorNode = color
  material.opacityNode = field.add(0.01)
  return material
}

/** Give every vertex of a geometry the same extra values. */
function tag(geometry: THREE.BufferGeometry, name: string, ...values: number[]) {
  const { count } = geometry.attributes.position
  const data = new Float32Array(count * values.length)
  for (let i = 0; i < count; i++) data.set(values, i * values.length)
  return geometry.setAttribute(name, new THREE.BufferAttribute(data, values.length))
}

/** Weld to smooth normals, dropping everything but the shape. */
function weld(geometry: THREE.BufferGeometry) {
  for (const name of Object.keys(geometry.attributes)) if (name !== 'position') geometry.deleteAttribute(name)
  const welded = mergeVertices(geometry, 1e-3)
  welded.computeVertexNormals()
  return welded
}

/** Add an inside-out copy, marked ink = 1. Pushed outwards by the shader, it draws the outline in the same draw call. */
function inked(parts: THREE.BufferGeometry[]) {
  const body = mergeGeometries(parts)
  const shell = body.clone()
  const index = shell.index!.array
  for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]]
  return mergeGeometries([tag(body, 'ink', 0), tag(shell, 'ink', 1)])
}

/** The same every time, so every browser gets the same rocks. */
const fakeRandom = (i: number) => Math.abs(Math.sin(i * 91.7) * 4375.85) % 1

/** A flat sheet of columns by rows, whose x and y run 0-1 for the shader to bend. z tells sheets apart. */
function sheet(columns: number, rows: number, z = 0) {
  const geometry = new THREE.PlaneGeometry(1, 1, columns, rows).translate(0.5, 0.5, z)
  geometry.deleteAttribute('normal')
  geometry.deleteAttribute('uv')
  return geometry
}

const vary = <T extends 'float' | 'vec2' | 'vec3'>(node: THREE.Node<T>) => varying(node) as unknown as THREE.Node<T>
const noise = (at: THREE.Node<'vec2'>) => texture(noiseMap, at)

// ---- the eye ----

function createEye() {
  const open = uniform(0), turn = uniform(0)
  const p = uv().mul(2).sub(1).toVar()
  const r = p.length().toVar()
  const angle = atan(p.y, p.x).div(TAU)
  const lids = open.mul(0.44).mul(p.x.mul(p.x).mul(1.18).oneMinus()).sub(p.y.abs())
  // Three thorns above the lid and one below, as on the hex mark.
  const thorn = (at: number, long: number) => {
    const c = Math.cos(at), s = Math.sin(at)
    const along = p.x.mul(c).add(p.y.mul(s))
    return float(long).mul(open).sub(along).mul(0.24).min(along.sub(0.2)).sub(p.x.mul(-s).add(p.y.mul(c)).abs())
  }
  const shape = lids.max(thorn(TAU / 4, 0.92)).max(thorn(TAU * 0.145, 0.88)).max(thorn(TAU * 0.355, 0.88)).max(thorn(-TAU / 4, 0.8))
  // Two arms winding into the pupil.
  const coil = fract(angle.mul(2).add(r.mul(4.6)).add(turn)).sub(0.5).abs()
  const iris = edge(float(0.4).sub(r)).mul(edge(coil.sub(0.24)).max(edge(float(0.07).sub(r))))
  const inside = mix(mix(VIOLET.mul(0.24), INK, edge(float(0.44).sub(r))), vec3(1.05, 0.75, 1.9), iris)
  // Drawn over everything: it must be read through cloud, wind and flying rock.
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false })
  material.colorNode = mix(mix(INK, vec3(0.62, 0.36, 1.45), edge(shape.sub(0.012))), inside, edge(lids.sub(0.085)))
  material.opacityNode = edge(shape.add(0.05)).mul(smoothstep(0, 0.12, open))
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  mesh.renderOrder = 11
  return { mesh, open, turn }
}

// ---- Whirlwind ----

/** Ribbons of wind that race along the floor and wind up around the victim, all in one mesh. */
function createRibbons() {
  const head = uniform(0), size = uniform(1), ragged = uniform(0)
  const COUNT = 11
  const geometry = mergeGeometries(Array.from({ length: COUNT }, (_, i) =>
    tag(sheet(44, 2), 'who', (i / COUNT) * TAU * 3 + 0.4, ((i * 0.382) % 1) * 2 - 1, ((i * 0.618) % 1), (i * 0.27) % 1)))
  const q = attribute<'vec3'>('position', 'vec3'), who = attribute<'vec4'>('who', 'vec4')
  const across = q.y.mul(2).sub(1)
  const s = head.sub(who.z.mul(0.24)).sub(q.x.oneMinus().mul(0.62))
  const wound = smoothstep(0.76, 1.08, s)
  const lane = s.clamp().mul(Math.PI).sin()
  const run = vec3(
    mix(7.2, 0.2, s),
    who.w.mul(0.34).add(0.16).add(sin(s.mul(17).add(who.x)).mul(0.07)),
    who.y.mul(1.25).mul(lane).add(sin(s.mul(12).add(who.x)).mul(0.2)))
  const climb = s.sub(0.85).max(0)
  const a = who.x.add(climb.mul(9))
  const y = climb.mul(1.75).add(who.w.mul(0.5)).add(0.1)
  const reach = y.mul(0.24).add(0.46).add(who.y.mul(0.1)).mul(size)
  const wind = vec3(cos(a).mul(reach), y, sin(a).mul(reach))
  const wide = sin(q.x.mul(Math.PI)).max(0).pow(0.7).mul(0.12).mul(size).mul(smoothstep(0, 0.08, s))
  const lean = mix(vec3(0, 0.75, 0.66), vec3(cos(a).mul(0.35), 0.95, sin(a).mul(0.35)), wound)
  const v = vary(across), along = vary(vec2(q.x, who.x))
  const n = noise(vec2(along.x.mul(1.4).sub(head), v.mul(0.12).add(along.y))).g
  const field = float(1).sub(v.abs()).sub(n.sub(0.42).max(0).mul(1.6)).sub(ragged.mul(n).mul(5))
  const paint = mix(INK, mix(vec3(0.07, 0.4, 0.33), vec3(0.42, 0.98, 0.68), edge(v.add(n.mul(0.6)).sub(0.05))), edge(field.sub(0.2)))
  const material = cutout(paint, field)
  material.positionNode = mix(run, wind, wound).add(lean.mul(across.mul(wide)))
  return { mesh: new THREE.Mesh(geometry, material), head, size, ragged }
}

function createFunnel() {
  const spin = uniform(0), tall = uniform(0), wide = uniform(1), erode = uniform(0)
  const q = attribute<'vec3'>('position', 'vec3')
  const a = q.x.mul(TAU), h = q.y
  const reach = h.pow(1.5).mul(0.78).add(0.4).add(sin(a.mul(3).add(h.mul(9))).mul(0.035)).mul(wide)
  const sway = sin(h.mul(3.4).sub(spin.mul(3))).mul(0.09).mul(h)
  const f = vary(q.xy)
  // Whole turns of the noise, so the seam never shows. The slant makes the bands climb.
  const n = noise(vec2(f.x.sub(spin), f.y.mul(1.15).sub(f.x.mul(1)).add(spin.mul(0.15)))).g
  const fine = noise(vec2(f.x.mul(2).sub(spin.mul(1.6)), f.y.mul(2.6).sub(f.x.mul(2)))).g
  const field = n.mul(0.75).add(fine.mul(0.3)).sub(0.51).sub(erode)
    .sub(smoothstep(0.82, 1, f.y).mul(0.3)).sub(smoothstep(0.08, 0, f.y).mul(0.2)).toVar()
  const outer = mix(mix(vec3(0.07, 0.36, 0.33), vec3(0.32, 0.88, 0.6), edge(field.sub(0.06))), vec3(0.78, 1.05, 0.88), edge(field.sub(0.15)))
  const inner = mix(vec3(0.09, 0.09, 0.34), vec3(0.14, 0.34, 0.44), edge(field.sub(0.085)))
  const material = cutout(mix(INK, select(faceDirection.greaterThan(0), inner, outer), edge(field.sub(0.022))), field)
  material.positionNode = vec3(cos(a).mul(reach).add(sway), h.mul(tall).add(0.04), sin(a).mul(reach))
  return { mesh: new THREE.Mesh(sheet(56, 14), material), spin, tall, wide, erode }
}

// ---- Steam Veil ----

/** Two banks of cloud, in heaps of four puffs. Every puff knows its bank, how far it lags behind, and its seat around the victim. */
function createClouds() {
  const travel = uniform(0), swell = uniform(1), lift = uniform(0), thin = uniform(0), time = uniform(0), side = uniform(1)
  const HEAPS = 17
  const ball = weld(new THREE.IcosahedronGeometry(1, 2))
  const geometry = inked(Array.from({ length: HEAPS * 4 }, (_, i) => {
    const heap = Math.floor(i / 4), k = heap / HEAPS, top = i % 4
    // One bank closes on the near half of the ring, the other on the far half.
    const bank = heap % 2 ? 1 : -1
    const angle = (bank > 0 ? 0 : Math.PI) + (((heap * 0.618) % 1) - 0.5) * Math.PI * 1.15
    const reach = 1.12 - k * 0.3
    const size = (0.46 - k * 0.14) * (top ? 0.45 + fakeRandom(i) * 0.25 : 1)
    const out = top ? 0.4 - k * 0.1 : 0, turn = top * 2.1 + heap
    const z = Math.sin(angle) * reach * 0.8
    // Lower on the camera's side, so the victim's face is not buried.
    const y = 0.16 + k * (z > 0.15 ? 0.7 : 1.75) + (top ? 0.12 + fakeRandom(i + 9) * 0.26 : 0)
    return tag(tag(ball.clone(), 'seat', Math.cos(angle) * reach + Math.cos(turn) * out, y, z + Math.sin(turn) * out, size),
      'who', bank, ((heap * 0.382) % 1) * 0.4, fakeRandom(i + 5))
  }))
  const seat = attribute<'vec4'>('seat', 'vec4'), who = attribute<'vec3'>('who', 'vec3'), ink = attribute<'float'>('ink', 'float')
  const d = positionGeometry
  const k = smoothstep(0, 1, travel.mul(1.4).sub(who.y))
  const left = smoothstep(who.z.mul(0.55), who.z.mul(0.55).add(0.45), thin).oneMinus()
  const bend = vec3(3.2, seat.y.mul(0.35).add(0.25), who.x.mul(side).mul(3))
  const start = vec3(7.1, 0.3, who.x.mul(side).mul(0.4))
  const end = vec3(seat.x, seat.y, seat.z.mul(side))
  const centre = mix(mix(start, bend, k), mix(bend, end, k), k).mul(vec3(lift.mul(0.5).add(1), 1, lift.mul(0.5).add(1))).add(vec3(0, lift.mul(seat.y.mul(0.5).add(0.3)), 0))
  const lump = mx_noise_float(d.mul(1.4).add(vec3(who.z.mul(20), time.mul(1.2), who.y.mul(30)))).toVar()
  const size = seat.w.mul(swell).mul(smoothstep(0, 0.35, k).mul(0.65).add(0.35)).mul(smoothstep(0, 0.12, k)).mul(left)
  const light = normalWorld.dot(moon).mul(0.4).add(normalWorld.y.mul(0.35)).add(normalWorld.z.mul(0.35)).add(vary(lump).mul(0.12))
  const cloud = mix(mix(vec3(0.2, 0.12, 0.46), vec3(0.45, 0.4, 0.75), edge(light.add(0.04))), vec3(0.84, 0.81, 0.98), edge(light.sub(0.47)))
  // Glowing from the scald below: strongest near the floor, gone at the top of the heap.
  const up = normalWorld.y.add(vary(centre.y).mul(0.32)).add(vary(lump).mul(0.15))
  const hot = mix(vec3(0.62, 0.07, 0.03), vec3(0.98, 0.29, 0.012), edge(up.negate().sub(0.3)))
  const scald = mix(cloud, hot, edge(up.negate().sub(0.06)))
  const material = new THREE.MeshBasicNodeMaterial()
  material.colorNode = mix(scald, INK, vary(ink))
  material.positionNode = centre.add(d.mul(size.mul(lump.mul(0.16).add(1)).add(ink.mul(left).mul(0.02))))
  return { mesh: new THREE.Mesh(geometry, material), travel, swell, lift, thin, time, side }
}

// ---- Quagmire ----

/** Mud that slides over the floor like a slug, then turns into a whirlpool. */
function createMud() {
  const radius = uniform(1), stretch = uniform(0), time = uniform(0), ragged = uniform(0)
  const at = vary(positionGeometry.xz)
  const p = vec2(at.x.div(at.x.greaterThan(0).select(stretch.add(1), float(1))), at.y)
  const r = p.length().div(radius).toVar()
  const angle = atan(p.y, p.x)
  const torn = noise(at.mul(0.2).add(vec2(time.mul(0.03), 0))).g
  const field = float(1).sub(r).sub(torn.sub(0.35).mul(ragged.mul(3).add(0.55))).toVar()
  const turn = r.mul(3.6).add(time.mul(1.6))
  const swirl = vec2(p.x.mul(cos(turn)).sub(p.y.mul(sin(turn))), p.x.mul(sin(turn)).add(p.y.mul(cos(turn))))
  const wave = sin(angle.mul(3).add(r.mul(8)).add(time.mul(4))).mul(0.17).add(noise(swirl.mul(0.24)).g).toVar()
  const wet = float(0.035).sub(wave.sub(0.69).abs())
  const MUD = mix(mix(vec3(0.035, 0.02, 0.045), vec3(0.105, 0.06, 0.055), edge(wave.sub(0.36))), vec3(0.24, 0.145, 0.085), edge(wave.sub(0.56)))
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  material.colorNode = mix(VIOLET.mul(0.8), mix(INK, mix(MUD, vec3(0.5, 0.46, 0.85), edge(wet)), edge(field.sub(0.11))), edge(field.sub(0.035)))
  material.opacityNode = edge(field)
  const plane = new THREE.PlaneGeometry(9, 5).rotateX(-Math.PI / 2).translate(1.9, 0, 0)
  const mesh = new THREE.Mesh(plane, material)
  mesh.position.y = 0.05
  mesh.renderOrder = 1
  return { mesh, radius, stretch, time, ragged }
}

/** A tapering tube through points of x, y, z and thickness. */
function limb(points: number[][], sides: number) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)))
  const steps = (points.length - 1) * 2
  const tube = new THREE.TubeGeometry(curve, steps, 1, sides)
  const { position } = tube.attributes
  const centre = new THREE.Vector3(), v = new THREE.Vector3()
  for (let i = 0; i <= steps; i++) {
    const f = (i / steps) * (points.length - 1), j = Math.min(Math.floor(f), points.length - 2)
    curve.getPointAt(i / steps, centre)
    for (let k = 0; k <= sides; k++) {
      const n = i * (sides + 1) + k
      v.fromBufferAttribute(position, n).sub(centre).multiplyScalar(lerp(points[j][3], points[j + 1][3], f - j)).add(centre)
      position.setXYZ(n, v.x, v.y, v.z)
    }
  }
  return weld(tube)
}

/** An arm of mud reaching up, its claws curling towards +z. About 1 m tall. */
function mudArm() {
  const finger = (x: number, long: number) => limb([
    [x, 0.76, 0.05, 0.036], [x * 1.5, 0.78 + long * 0.65, 0.1, 0.034], [x * 1.8, 0.78 + long * 0.8, 0.1 + long, 0.027], [x * 1.6, 0.76 + long * 0.35, 0.12 + long * 1.45, 0.003],
  ], 6)
  const drip = (x: number, y: number, z: number, long: number) => limb([[x * 0.4, y + 0.05, z, 0.02], [x, y, z, 0.03], [x * 1.05, y - long * 0.6, z, 0.018], [x * 1.05, y - long, z, 0.026], [x * 1.05, y - long - 0.035, z, 0.002]], 5)
  return mergeGeometries([
    limb([[0, -0.1, 0, 0.21], [0.02, 0.12, -0.03, 0.12], [-0.03, 0.38, -0.05, 0.075], [0, 0.6, 0, 0.065], [0, 0.72, 0.04, 0.095], [0, 0.82, 0.06, 0.07], [0, 0.86, 0.07, 0.004]], 8),
    finger(-0.072, 0.19), finger(-0.024, 0.24), finger(0.026, 0.23), finger(0.074, 0.18),
    limb([[0.05, 0.66, 0.05, 0.036], [0.15, 0.7, 0.1, 0.033], [0.17, 0.78, 0.19, 0.022], [0.12, 0.8, 0.26, 0.003]], 6),
    drip(-0.1, 0.42, -0.03, 0.17), drip(0.1, 0.56, 0, 0.14), drip(-0.07, 0.68, 0.06, 0.12),
  ])
}

function createArms() {
  const rise = uniform(0), grip = uniform(0), time = uniform(0)
  // x, z, scale, lag. Tall arms flank the victim, small ones hold the legs. Mirrored through the middle, so both directions look alike.
  const seats = [
    [0.98, 0.2, 1.42, 0], [-0.98, -0.2, 1.3, 0.12], [0.62, -0.72, 1.05, 0.25], [-0.62, 0.72, 0.8, 0.2],
    [0.36, 0.28, 0.66, 0.1], [-0.4, 0.2, 0.6, 0.3], [0.05, -0.46, 0.72, 0.18], [0.02, 0.46, 0.55, 0.34],
  ]
  const arm = mudArm()
  const turn = new THREE.Matrix4()
  const geometry = inked(seats.map(([x, z, scale, lag], i) => {
    const one = arm.clone().applyMatrix4(turn.makeRotationY(Math.atan2(-x, -z)).scale(new THREE.Vector3(scale * (i % 2 ? -1 : 1), scale, scale)))
    // Mirroring turns the triangles inside out, so turn them back.
    if (i % 2) for (let k = 0, { array } = one.index!; k < array.length; k += 3) [array[k], array[k + 1]] = [array[k + 1], array[k]]
    return tag(one, 'seat', x, z, scale, lag)
  }))
  const seat = attribute<'vec4'>('seat', 'vec4'), ink = attribute<'float'>('ink', 'float'), normal = attribute<'vec3'>('normal', 'vec3')
  const p = positionGeometry
  const k = smoothstep(0, 1, rise.mul(1.35).sub(seat.w))
  const h = p.y.max(0).div(seat.z).toVar()
  const reach = seat.xy.length()
  const sway = sin(time.mul(5).add(seat.w.mul(30)).add(h.mul(3))).mul(0.06).mul(h)
  const lean = h.mul(h).mul(grip.mul(select(seat.z.greaterThan(1), float(0.2), float(0.62)))).sub(h.mul(grip.oneMinus()).mul(0.18)).mul(reach)
  const inward = seat.xy.div(reach).negate()
  const xz = p.xz.add(seat.xy).add(inward.mul(lean)).add(vec2(inward.y.negate(), inward.x).mul(sway))
  const up = p.y.sub(k.oneMinus().mul(seat.z).mul(1.25))
  const n = noise(vary(vec2(p.x.add(p.z), p.y.sub(time.mul(0.35)))).mul(0.5)).g
  const light = normalWorld.dot(moon).mul(0.6).add(normalWorld.y.mul(0.25)).add(normalWorld.z.mul(0.3)).add(n.sub(0.45).mul(0.7))
  const paint = mix(mix(vec3(0.04, 0.022, 0.07), vec3(0.125, 0.07, 0.062), edge(light.add(0.12))), vec3(0.27, 0.165, 0.1), edge(light.sub(0.3)))
  const gloss = mix(paint, vec3(0.62, 0.55, 0.98), edge(light.sub(0.74)))
  const material = new THREE.MeshBasicNodeMaterial()
  material.colorNode = mix(gloss, INK, vary(ink))
  material.positionNode = vec3(xz.x, up, xz.y).add(normal.mul(ink.mul(0.017)))
  return { mesh: new THREE.Mesh(geometry, material), rise, grip, time }
}

// ---- Maelstrom ----

/** A shallow bowl of racing water with a torn, foaming rim and streaks of wind. Radius 1. */
function createVortex() {
  const spin = uniform(0), erode = uniform(0), ragged = uniform(0)
  const q = attribute<'vec3'>('position', 'vec3')
  const rho = q.y.mul(0.88).add(0.12), a = q.x.mul(TAU)
  const swell = sin(a.mul(3).sub(spin.mul(7))).mul(0.045).add(sin(a.mul(5).sub(spin.mul(9))).mul(0.03)).mul(rho)
  const y = rho.mul(rho).mul(0.16).add(smoothstep(0.72, 1, rho).mul(0.13)).sub(rho.oneMinus().pow(3).mul(0.42)).add(swell)
  const f = vary(vec2(q.x, rho))
  const n = noise(vec2(f.x.mul(2).add(f.y.mul(1.25)).sub(spin), f.y.mul(1.5).sub(f.x).sub(spin.mul(0.1)))).g.toVar()
  const streak = noise(vec2(f.x.mul(2).add(f.y.mul(0.8)).sub(spin.mul(1.7)), f.y.mul(3.2).sub(f.x.mul(2)))).g
  const rim = float(1.04).sub(f.y).sub(n.mul(0.24))
  const field = rim.min(n.sub(0.33).add(smoothstep(0.55, 0.3, f.y).mul(0.3))).sub(erode).sub(ragged).toVar()
  const body = mix(mix(vec3(0.018, 0.035, 0.24), vec3(0.03, 0.2, 0.78), edge(n.sub(0.43))), vec3(0.16, 0.6, 0.98), edge(n.sub(0.56)))
  const foam = edge(n.add(smoothstep(0.62, 1, f.y).mul(0.22)).sub(0.76))
  const wet = mix(body, vec3(0.86, 0.98, 1.06), foam)
  const windy = mix(wet, vec3(0.5, 1.02, 0.74), edge(streak.sub(0.66)))
  const material = cutout(mix(INK, windy, edge(field.sub(0.028))), field)
  material.positionNode = vec3(cos(a).mul(rho), y, sin(a).mul(rho))
  return { mesh: new THREE.Mesh(sheet(96, 16), material), spin, erode, ragged }
}

/** Rocks riding the vortex, each tumbling on its own. Same space as the bowl. */
function createRocks() {
  const spin = uniform(0), size = uniform(1), gather = uniform(1)
  const ROCKS = 17
  const geometry = inked(Array.from({ length: ROCKS }, (_, i) => {
    const k = i / ROCKS
    const chunk = weld(new THREE.IcosahedronGeometry(1, 0))
    const { array } = chunk.attributes.position
    for (let j = 0; j < array.length; j++) array[j] *= 0.62 + fakeRandom(i * 40 + j) * 0.55
    return tag(chunk, 'orbit', 0.4 + ((i * 0.618) % 1) * 0.6, k * TAU + ((i * 0.29) % 1), i % 4 === 0 ? 0.105 : 0.032 + ((i * 0.53) % 1) * 0.035, i)
  }))
  const orbit = attribute<'vec4'>('orbit', 'vec4'), ink = attribute<'float'>('ink', 'float')
  const tumble = spin.mul(4).add(orbit.w), c = cos(tumble), s = sin(tumble)
  const p = positionGeometry.mul(orbit.z.add(ink.mul(0.0065))).mul(size)
  const one = vec3(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)), p.z)
  const two = vec3(one.x, one.y.mul(c).sub(one.z.mul(s)), one.y.mul(s).add(one.z.mul(c)))
  const a = orbit.y.add(spin.mul(3).div(orbit.x.add(0.35)))
  const reach = orbit.x.mul(gather)
  const y = reach.mul(reach).mul(0.2).add(0.1).add(sin(a.mul(2).add(orbit.w)).mul(0.07))
  const facing = normalFlat.transformDirection(cameraViewMatrix)
  const light = facing.dot(moon).mul(0.7).add(facing.y.mul(0.35))
  const paint = mix(mix(vec3(0.05, 0.035, 0.16), vec3(0.2, 0.145, 0.15), edge(light.sub(0.02))), vec3(0.46, 0.35, 0.27), edge(light.sub(0.42)))
  const material = new THREE.MeshBasicNodeMaterial()
  material.colorNode = mix(paint, INK, vary(ink))
  material.positionNode = two.add(vec3(cos(a).mul(reach), y, sin(a).mul(reach)))
  return { mesh: new THREE.Mesh(geometry, material), spin, size, gather }
}

// ---- casting ----

/** One of the four acts. Progress always runs 0-1. */
interface Act {
  pieces: THREE.Object3D[]
  seconds: number
  light: THREE.Color
  /** Width of the eye, in metres. */
  eye: number
  approach(t: number): void
  hold(): void
  linger(t: number): void
}

export function createHexes(stage: Stage, particles: Particles): { hex: Vfx['hex']; update(): void } {
  /** Everything needed to hex one mage. Two hexes at once always have different victims. */
  function createSet() {
    const root = new THREE.Group()
    const eye = createEye()
    let tier = TIERS.steady
    /** Which way the caster is, along x. The set is turned so that its own +x points there. */
    let dir = 1

    /** Emit in the set's own space: victim at the origin, caster at x = 8. */
    const emit = (style: Style, x: number, y: number, z: number, vx: number, vy: number, vz: number, scale = 1, delay = 0) =>
      particles.emit(style, root.position.x + x * dir, root.position.y + y, root.position.z + z * dir, vx * dir, vy, vz * dir, scale, delay)
    /** How many to emit this frame, for a steady rate per second. */
    const flow = (rate: number) => Math.floor(rate * tier.many * clock.dt + Math.random())
    /** Emit on a ring around the victim, moving round it and outwards. */
    const ring = (style: Style, radius: number, y: number, round: number, out: number, vy: number, scale = 1, delay = 0) => {
      const a = Math.random() * TAU, c = Math.cos(a), s = Math.sin(a)
      emit(style, c * radius, y, s * radius, c * out - s * round, vy, s * out + c * round, scale, delay)
    }

    const whirlwind = ((): Act => {
      const ribbons = createRibbons(), funnel = createFunnel()
      let head = 0
      const blow = (to: number, speed: number) => {
        ribbons.head.value = head = to
        funnel.spin.value += clock.dt * speed
      }
      return {
        pieces: [ribbons.mesh, funnel.mesh], seconds: 0.85, light: rgb(0.27, 0.87, 0.58), eye: 0.62,
        approach(t) {
          ribbons.size.value = tier.size
          ribbons.ragged.value = Math.max(0, tier.ragged)
          blow(t * 1.6, 1.5)
          const x = lerp(7.2, 0, clamp01(head * 0.95))
          if (t < 0.62) for (let i = flow(60); i > 0; i--) emit(DUST, x + Math.random(), 0.1, spread(0.9), -3, 0.4, spread(0.8), 0.8)
          for (let i = flow(70); i > 0; i--) emit(i % 3 ? GUST : WISP, x + Math.random() * 1.5, 0.1 + Math.random() * 0.5, spread(1), -7, 0, spread(1))
          const up = ramp(t, 0.58, 1)
          funnel.mesh.visible = up > 0
          funnel.tall.value = 2.35 * tier.size * up
          funnel.wide.value = tier.size * (1.35 - 0.45 * up)
          funnel.erode.value = tier.ragged * 0.6 + (1 - up) * 0.08
        },
        hold() {
          for (let i = 0; i < 26 * tier.many; i++) ring(DUST, 0.5 + Math.random() * 0.3, 0.1, 3.5, 2.6, 0.7, 1.1, Math.random() * 0.12)
        },
        linger(t) {
          blow(1.6 + t * 1.5, 2.2 - t)
          funnel.tall.value = tier.size * (2.35 + 0.7 * t)
          funnel.wide.value = tier.size * (0.9 - 0.12 * Math.sin(Math.PI * clamp01(t * 3)) + 0.75 * ramp(t, 0.35, 1))
          funnel.erode.value = tier.ragged * 0.6 + 0.34 * ramp(t, 0.4, 1)
          if (t < 0.6) for (let i = flow(75); i > 0; i--) ring(i % 3 ? GUST : WISP, 0.6 + Math.random() * 0.4, Math.random() * 1.6, 5, 0.4, 2.2)
        },
      }
    })()

    const steam = ((): Act => {
      const clouds = createClouds()
      return {
        pieces: [clouds.mesh], seconds: 0.9, light: rgb(1, 0.3, 0.05), eye: 0.62,
        approach(t) {
          clouds.side.value = dir
          clouds.travel.value = t
          clouds.time.value = clock.time
          clouds.swell.value = tier.size * (0.9 + 0.1 * t)
          clouds.thin.value = Math.max(0, tier.ragged) * 2
          clouds.lift.value = 0
          const k = ramp(t * 1.15, 0, 1)
          const x = lerp(lerp(7.1, 3.2, k), lerp(3.2, 0.2, k), k), z = lerp(3 * k, lerp(3, 0.8, k), k)
          for (let i = flow(46); i > 0; i--) emit(i % 3 ? JET : SPIT, x + spread(0.6), 0.2 + Math.random() * 0.3, (i % 2 ? z : -z) + spread(0.4), spread(1), 1.2, spread(1), 0.9)
          for (let i = flow(26); i > 0; i--) emit(WISP, x + spread(0.5), 0.3, (Math.random() < 0.5 ? z : -z), -2, 1.4, 0)
        },
        hold() {
          // Jets hiss out through the gaps between the clouds.
          for (let j = 0; j < 6; j++) {
            const a = (j / 6) * TAU + 0.3, c = Math.cos(a), s = Math.sin(a)
            for (let i = 0; i < 8 * tier.many; i++) emit(JET, c * 0.7, 0.35 + (j % 3) * 0.35, s * 0.7, c * 5 + spread(0.5), 2.6 + spread(0.5), s * 5 + spread(0.5), 0.9, (j % 3) * 0.09 + i * 0.022)
          }
          for (let i = 0; i < 26 * tier.many; i++) ring(SPIT, 0.6, 0.3 + Math.random(), spread(2), 3 + Math.random() * 3, 2.5, 1.2)
        },
        linger(t) {
          clouds.time.value = clock.time
          clouds.swell.value = tier.size * (1 + 0.14 * Math.sin(Math.PI * clamp01(t * 4)) - 0.1 * ramp(t, 0.35, 1))
          clouds.lift.value = easeOut(t) * 0.75
          clouds.thin.value = lerp(Math.max(0, tier.ragged) * 2, 1, ramp(t, 0.2, 1))
        },
      }
    })()

    const quagmire = ((): Act => {
      const pool = createMud(), arms = createArms()
      const drip = (rate: number) => {
        for (let i = flow(rate); i > 0; i--) ring(SPLAT, 0.35 + Math.random() * 0.7, 0.4 + Math.random() * 0.8, 0, 0.2, 0.3, 0.6)
      }
      return {
        pieces: [pool.mesh, arms.mesh], seconds: 0.9, light: rgb(0.45, 0.25, 0.9), eye: 0.62,
        approach(t) {
          const k = ramp(t, 0, 0.72)
          const x = lerp(6.9, 0.1, k)
          pool.mesh.position.x = x
          pool.radius.value = tier.size * lerp(0.35, 1.75, ramp(t, 0.1, 1))
          pool.stretch.value = 3.2 * Math.sin(Math.PI * clamp01(t * 1.15))
          pool.time.value = clock.time
          pool.ragged.value = Math.max(0, tier.ragged)
          arms.time.value = clock.time
          arms.rise.value = ramp(t, 0.55, 1) * 0.86 * (tier.ragged > 0 ? 0.72 : 1)
          arms.grip.value = ramp(t, 0.8, 1) * 0.5
          arms.mesh.visible = t > 0.55
          arms.mesh.scale.setScalar(Math.max(0.8, tier.size))
          if (k < 1) for (let i = flow(75); i > 0; i--) emit(i % 4 ? SPLAT : CLOD, x + spread(0.4), 0.1, spread(0.45), -2 + spread(1.2), 2 + Math.random() * 1.6, spread(1.4), 0.8)
          for (let i = flow(24); i > 0; i--) emit(WISP, x + Math.random() * 1.5, 0.1, spread(0.5), -1, 1, 0)
          if (t > 0.6) drip(50)
        },
        hold() {
          for (let i = 0; i < 34 * tier.many; i++) ring(i % 4 ? SPLAT : CLOD, 0.4 + Math.random() * 0.5, 0.15, spread(1), 1.2 + Math.random() * 1.6, 2.5 + Math.random() * 2.2)
        },
        linger(t) {
          pool.time.value = clock.time
          arms.time.value = clock.time
          arms.rise.value = (0.86 + 0.14 * easeOut(clamp01(t * 5))) * (tier.ragged > 0 ? 0.72 : 1) * (1 - ramp(t, 0.55, 0.95))
          arms.grip.value = 0.5 + 0.5 * easeOut(clamp01(t * 6))
          pool.radius.value = tier.size * 1.75 * (1 - ramp(t, 0.62, 1))
          if (t < 0.6) drip(45)
        },
      }
    })()

    const maelstrom = ((): Act => {
      const water = createVortex(), rocks = createRocks()
      const tilt = new THREE.Group()
      tilt.add(water.mesh, rocks.mesh)
      const pose = (x: number, y: number, size: number, lean: number, speed: number) => {
        tilt.position.set(x, y, 0)
        // Leaning towards the camera, whichever way the hex is going.
        tilt.rotation.set(lean * 0.4 * dir, 0, lean * 0.13)
        tilt.scale.setScalar(size * 2.75 * tier.size)
        water.spin.value += speed * clock.dt
        rocks.spin.value += speed * clock.dt
      }
      return {
        pieces: [tilt], seconds: 1.2, light: rgb(0.1, 0.42, 1), eye: 0.8,
        approach(t) {
          const k = ramp(t, 0, 0.62), open = ramp(t, 0.38, 0.95)
          const x = lerp(6.6, 0, k)
          water.erode.value = 0
          water.ragged.value = tier.ragged * 0.6
          rocks.gather.value = 1
          rocks.size.value = 1
          pose(x, lerp(0.22, 1.05, open), lerp(0.3 * ramp(t, 0, 0.12), 1, open), open, 1.1 - 0.3 * open)
          const reach = lerp(0.7, 2.7, open) * tier.size
          for (let i = flow(85); i > 0; i--) {
            const a = Math.random() * TAU, c = Math.cos(a), s = Math.sin(a)
            emit(i % 4 ? SPRAY : i % 8 ? CLOD : WISP, x + c * reach, 0.3 + open * (1 - s * dir * 1.1), s * reach, s * 4 * open, 1.8, -c * 4 * open)
          }
          if (t < 0.55) for (let i = flow(40); i > 0; i--) emit(DUST, x + 0.4, 0.1, spread(0.9), 1, 0.4, spread(1))
        },
        hold() {},
        linger(t) {
          // Collapse for the first 40 %, then everything bursts back out.
          const shut = clamp01(t / 0.4) ** 2.2, out = ramp(t, 0.4, 1)
          pose(0, 1.05 - shut * 0.1, lerp(1, 0.3, shut) + 0.55 * easeOut(out), 1 - out * 0.4, 0.8 + shut * 1.6)
          water.erode.value = 0.75 * out
          rocks.size.value = lerp(1, 1.7, shut) * (1 - out)
          for (let i = shut < 1 ? flow(130) : 0; i > 0; i--) ring(i % 5 ? SPRAY : MOTE, 2.3 * (1 - shut) + 0.5, 0.7 + Math.random(), 4, -6 * (1 - shut), 1.5)
          if (t >= 0.4 && t - clock.dt / LINGER < 0.4) {
            stage.shake(tier.shake)
            for (let i = 0; i < 60 * tier.many; i++) ring(i % 4 ? SPRAY : CLOD, 0.4, 0.5 + Math.random() * 1.1, 2, 3 + Math.random() * 4, 2 + Math.random() * 3.5, 1.25)
            for (let i = 0; i < 12 * tier.many; i++) ring(MOTE, 0.4, 0.8 + Math.random(), 1, 3 + Math.random() * 3, 1)
          }
        },
      }
    })()

    const acts: Record<string, Act> = { whirlwind, 'steam-veil': steam, quagmire, maelstrom }
    const pieces = [eye.mesh, ...Object.values(acts).flatMap((a) => a.pieces)]
    root.add(...pieces)
    root.scale.setScalar(1e-4)
    root.traverse((o) => { o.frustumCulled = false })
    stage.scene.add(root)

    const at = new THREE.Vector3()
    return {
      root,
      rest() { for (const piece of pieces) piece.visible = false },
      async cast(id: string, victim: Parameters<Vfx['hex']>[2], tierName: Tier) {
        const act = acts[id]
        tier = TIERS[tierName]
        victim.root.getWorldPosition(root.position)
        dir = root.position.x < 0 ? 1 : -1
        root.rotation.y = dir > 0 ? 0 : Math.PI
        root.scale.setScalar(1)
        for (const piece of act.pieces) piece.visible = true

        await tween(act.seconds, (t) => {
          act.approach(t)
          at.set(root.position.x + dir * lerp(7, 0.6, ramp(t, 0, 0.75)), 0.8, root.position.z)
          stage.lightUp(at, act.light, 7 * tier.size * ramp(t, 0, 0.25))
        })

        stage.shake(tier.shake)
        act.hold()
        for (let i = 0; i < 14 * tier.many; i++) ring(MOTE, 0.35, 0.8 + Math.random() * 0.8, spread(2), 2 + Math.random() * 2, 0.8)
        eye.mesh.visible = true
        void tween(LINGER, (t) => {
          act.linger(t)
          victim.chest.getWorldPosition(at)
          stage.lightUp(at, act.light, 12 * tier.size * (1 - t) ** 1.5)
          root.worldToLocal(eye.mesh.position.copy(at))
          eye.mesh.quaternion.copy(root.quaternion).invert().multiply(stage.camera.quaternion)
          const opening = Math.min(1, t / 0.13)
          eye.open.value = (1 - (1 - opening) ** 2 + 0.2 * Math.sin(Math.PI * opening)) * (1 - ramp(t, 0.62, 0.86))
          eye.mesh.scale.setScalar(act.eye * (0.8 + tier.size * 0.2) * (1.35 - 0.35 * easeOut(opening)))
          eye.turn.value = t * 1.6
          if (t === 1) for (const piece of [eye.mesh, ...act.pieces]) piece.visible = false
        })
      },
    }
  }

  const sets = [createSet(), createSet()]
  // Everything is drawn invisibly small for a few frames, so its shaders are ready before the first hex.
  let warming = 4

  return {
    hex: (_charge, spell, victim, tier) => sets[victim.root.position.x < 0 ? 0 : 1].cast(spell.id, victim, tier),
    update() {
      if (warming > 0 && --warming === 0) for (const set of sets) set.rest()
    },
  }
}
