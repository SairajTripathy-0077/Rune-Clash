// The sly magic. Four hexes creep low over the floor, a half-shut violet eye riding in front. It opens wide as they take hold.
import * as THREE from 'three/webgpu'
import { atan, attribute, cameraViewMatrix, cos, faceDirection, float, fract, mix, normalFlat, normalWorld, positionGeometry, select, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3 } from 'three/tsl'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { clock } from './clock.ts'
import { DROP, edge, noiseMap, SHARD, SMOKE, SPARK, STAR, type Particles, type Style } from './particles.ts'
import { MOON } from './toon.ts'
import type { Tier } from '../rules/rune.ts'
import type { Spell } from '../rules/spells.ts'
import { PLAYER_X, RIVAL_X, type Bolt, type Stage } from '../types.ts'

const TAU = Math.PI * 2
const INK = vec3(0.022, 0.009, 0.075)
const VIOLET = vec3(0.3, 0.12, 0.95)
const moon = vec3(MOON.x, MOON.y, MOON.z)

const rgb = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
const ghost = rgb(0.34, 0.14, 0.95), breeze = rgb(0.36, 0.95, 0.66), haze = rgb(0.3, 0.27, 0.5), vapour = rgb(0.6, 0.56, 0.8)
const fire = rgb(0.98, 0.25, 0.008), mud = rgb(0.2, 0.12, 0.075), rock = rgb(0.24, 0.17, 0.12), sea = rgb(0.04, 0.4, 1)

const WISP: Style = { shape: SPARK, color: ghost, solid: 0.5, size: 0.07, life: 0.55, drag: 2.5, rise: 1.5, grow: -0.9 }
const GUST: Style = { shape: SPARK, color: breeze, solid: 0.6, size: 0.06, life: 0.4, drag: 1.5, rise: 2, grow: -0.7 }
const DUST: Style = { shape: SMOKE, color: haze, solid: 0.9, size: 0.26, life: 0.5, drag: 3, rise: 1.1, grow: 0.9, spin: 1.6 }
const JET: Style = { shape: SMOKE, color: vapour, solid: 0.95, size: 0.2, life: 0.45, drag: 2.6, rise: 1.5, grow: 1.2, spin: 2, ember: fire }
const STEAM: Style = { shape: SMOKE, color: vapour, solid: 0.95, size: 0.27, life: 0.45, drag: 2, rise: 2.4, grow: 0.8, spin: 1.5 }
const SPIT: Style = { shape: SPARK, color: fire, solid: 0.5, size: 0.06, life: 0.5, drag: 2, rise: -3, grow: -0.8 }
const SPLAT: Style = { shape: SMOKE, color: mud, solid: 1, size: 0.11, life: 0.7, rise: -9, spin: 3 }
const CLOD: Style = { shape: SHARD, color: rock, solid: 1, size: 0.13, life: 0.8, rise: -10, spin: 8 }
const SPRAY: Style = { shape: DROP, color: sea, solid: 0.9, size: 0.15, life: 0.6, drag: 0.6, rise: -7 }
const MOTE: Style = { shape: STAR, color: ghost, solid: 0.4, size: 0.24, life: 0.6, drag: 3, rise: 1, grow: -1 }

const TIERS = {
  fizzle: { size: 0.75, many: 0.4, ragged: 0.15, shake: 0.06 },
  steady: { size: 1, many: 1, ragged: 0, shake: 0.14 },
  perfect: { size: 1.15, many: 1.4, ragged: 0, shake: 0.24 },
}
/** Seconds to clear away after taking hold, and after being broken on the way. */
const LINGER = 0.6, FADE = 0.3
/** Share of the flight spent on the floor. The rest closes in on the victim. */
const FLOOR = 0.75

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
/** A number each mesh keeps in its userData, so that all meshes of a kind share one material. */
const live = (name: string) => uniform(0).onObjectUpdate(({ object }) => object!.userData[name] ?? 0)
type Look = { geometry: THREE.BufferGeometry; material: THREE.Material }

// ---- the eye ----

function eyeLook(): Look {
  const open = live('open'), turn = live('turn')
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
  return { geometry: new THREE.PlaneGeometry(2, 2), material }
}

// ---- Whirlwind ----

/** Ribbons of wind that race along the floor and wind up around the victim, all in one mesh. */
function ribbonLook(): Look {
  const head = live('head'), size = live('size'), gone = live('gone')
  const COUNT = 8
  const geometry = mergeGeometries(Array.from({ length: COUNT }, (_, i) =>
    tag(sheet(28, 1), 'who', (i / COUNT) * TAU * 3 + 0.4, ((i * 0.382) % 1) * 2 - 1, ((i * 0.618) % 1), (i * 0.27) % 1)))
  const q = attribute<'vec3'>('position', 'vec3'), who = attribute<'vec4'>('who', 'vec4')
  const across = q.y.mul(2).sub(1)
  const s = head.sub(who.z.mul(0.24)).sub(q.x.oneMinus().mul(0.62))
  const wound = smoothstep(0.76, 1.08, s)
  const lane = s.clamp().mul(Math.PI).sin()
  const run = vec3(
    mix(7.2, 0.2, s),
    who.w.mul(0.42).add(0.16).add(sin(s.mul(17).add(who.x)).mul(0.07)),
    who.y.mul(0.95).mul(lane).add(sin(s.mul(12).add(who.x)).mul(0.2)))
  const climb = s.sub(0.85).max(0)
  const a = who.x.add(climb.mul(9))
  const y = climb.mul(1.75).add(who.w.mul(0.5)).add(0.1)
  const reach = y.mul(0.24).add(0.46).add(who.y.mul(0.1)).mul(size)
  const wind = vec3(cos(a).mul(reach), y, sin(a).mul(reach))
  const wide = sin(q.x.mul(Math.PI)).max(0).pow(0.7).mul(0.13).mul(size).mul(smoothstep(0, 0.08, s))
  const lean = mix(vec3(0, 0.75, 0.66), vec3(cos(a).mul(0.35), 0.95, sin(a).mul(0.35)), wound)
  const v = vary(across), along = vary(vec2(q.x, who.x))
  const n = noise(vec2(along.x.mul(1.4).sub(head), v.mul(0.12).add(along.y))).g
  const field = float(1).sub(v.abs()).sub(n.sub(0.42).max(0).mul(1.6)).sub(gone.mul(n.mul(1.5).add(0.5)))
  const paint = mix(INK, mix(vec3(0.07, 0.4, 0.33), vec3(0.42, 0.98, 0.68), edge(v.add(n.mul(0.6)).sub(0.05))), edge(field.sub(0.2)))
  const material = cutout(paint, field)
  material.positionNode = mix(run, wind, wound).add(lean.mul(across.mul(wide)))
  return { geometry, material }
}

function funnelLook(): Look {
  const spin = live('spin'), tall = live('tall'), wide = live('wide'), gone = live('gone')
  const q = attribute<'vec3'>('position', 'vec3')
  const a = q.x.mul(TAU), h = q.y
  const reach = h.pow(1.5).mul(0.78).add(0.4).add(sin(a.mul(3).add(h.mul(9))).mul(0.035)).mul(wide)
  const sway = sin(h.mul(3.4).sub(spin.mul(3))).mul(0.09).mul(h)
  const f = vary(q.xy)
  // Whole turns of the noise, so the seam never shows. The slant makes the bands climb.
  const n = noise(vec2(f.x.sub(spin), f.y.mul(1.7).sub(f.x).add(spin.mul(0.15)))).g
  const field = n.sub(0.52).sub(gone).sub(smoothstep(0.82, 1, f.y).mul(0.3)).sub(smoothstep(0.08, 0, f.y).mul(0.2)).toVar()
  const outer = mix(mix(vec3(0.07, 0.36, 0.33), vec3(0.32, 0.88, 0.6), edge(field.sub(0.06))), vec3(0.78, 1.05, 0.88), edge(field.sub(0.15)))
  const inner = mix(vec3(0.09, 0.09, 0.34), vec3(0.14, 0.34, 0.44), edge(field.sub(0.085)))
  const material = cutout(mix(INK, select(faceDirection.greaterThan(0), inner, outer), edge(field.sub(0.022))), field)
  material.positionNode = vec3(cos(a).mul(reach).add(sway), h.mul(tall).add(0.04), sin(a).mul(reach))
  return { geometry: sheet(36, 7), material }
}

// ---- Steam Veil ----

/** A cauliflower of cloud about 1 m in radius: round lobes pressed together, with the creases between them recorded for the shading. */
function cloudHeap(seed: number) {
  const lobes = Array.from({ length: 8 }, (_, j) => {
    // Evenly scattered over the sphere, then nudged.
    const y = 1 - ((j + 0.5) / 8) * 2, a = j * 2.4 + seed, flat = Math.sqrt(1 - y * y)
    return { at: new THREE.Vector3(Math.cos(a) * flat, y, Math.sin(a) * flat).multiplyScalar(0.55), radius: 0.42 + fakeRandom(seed * 30 + j) * 0.18 }
  })
  const heap = weld(new THREE.IcosahedronGeometry(1, 5))
  const { position } = heap.attributes
  const crease = new Float32Array(position.count)
  const v = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i).normalize()
    let first = 0.4, second = 0.4
    for (const { at, radius } of lobes) {
      const along = v.dot(at), inside = radius * radius - at.lengthSq() + along * along
      const reach = inside > 0 ? along + Math.sqrt(inside) : 0
      if (reach > first) [first, second] = [reach, first]
      else second = Math.max(second, reach)
    }
    crease[i] = Math.max(0, 1 - (first - second) / 0.1)
    v.multiplyScalar(first)
    position.setXYZ(i, v.x, v.y, v.z)
  }
  heap.computeVertexNormals()
  return heap.setAttribute('crease', new THREE.BufferAttribute(crease, 1))
}

/** Two banks of cloud. Every heap knows its bank, how far it lags behind, and its seat around the victim, waist high at most. */
function cloudLook(): Look {
  const travel = live('travel'), swell = live('swell'), lift = live('lift'), gone = live('gone'), time = live('time'), side = live('side')
  const HEAPS = 9
  const shapes = [cloudHeap(1), cloudHeap(2)]
  const geometry = inked(Array.from({ length: HEAPS }, (_, i) => {
    const angle = ((i + 0.5) / HEAPS) * TAU, z = Math.sin(angle), low = i % 3
    const heap = tag(shapes[i % 2].clone(), 'seat', Math.cos(angle) * 0.85, 0.2 + low * 0.3, z * 0.85, 0.56 - low * 0.1)
    return tag(heap, 'who', z > 0 ? 1 : -1, ((i * 0.382) % 1) * 0.4, fakeRandom(i + 5))
  }))
  const seat = attribute<'vec4'>('seat', 'vec4'), who = attribute<'vec3'>('who', 'vec3'), ink = attribute<'float'>('ink', 'float')
  const k = smoothstep(0, 1, travel.mul(1.4).sub(who.y))
  const left = smoothstep(who.z.mul(0.5), who.z.mul(0.5).add(0.5), gone).oneMinus()
  const bend = vec3(3.2, seat.y.mul(0.35).add(0.25), who.x.mul(1.7))
  const start = vec3(7.1, 0.3, who.x.mul(0.3))
  const end = seat.xyz
  const centre = mix(mix(start, bend, k), mix(bend, end, k), k).mul(vec3(lift.mul(0.5).add(1), 1, lift.mul(0.5).add(1))).add(vec3(0, lift.mul(seat.y.mul(0.5).add(0.3)), 0))
  const size = seat.w.mul(swell).mul(smoothstep(0, 0.35, k).mul(0.55).add(0.45)).mul(smoothstep(0, 0.12, k)).mul(left)
  // The heaps roll forward as they come.
  const roll = time.mul(who.z.add(1.2)).add(who.z.mul(9)), c = cos(roll), s = sin(roll)
  const rolled = (v: THREE.Node<'vec3'>) => vec3(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)), v.z)
  const n = rolled(attribute<'vec3'>('normal', 'vec3')).toVar()
  const facing = vary(n.mul(vec3(side, 1, side))).normalize()
  const crease = vary(attribute<'float'>('crease', 'float'))
  const light = facing.dot(moon).mul(0.35).add(facing.y.mul(0.4)).add(facing.z.mul(0.3)).sub(crease.mul(crease).mul(0.3))
  const cloud = mix(mix(vec3(0.17, 0.1, 0.42), vec3(0.44, 0.39, 0.76), edge(light.add(0.06))), vec3(0.84, 0.81, 0.98), edge(light.sub(0.36)))
  // Glowing from the scald below: strongest near the floor, gone at the top.
  const under = facing.y.negate().sub(vary(centre.y).mul(0.36)).add(crease.mul(0.16))
  const hot = mix(vec3(0.62, 0.07, 0.03), vec3(0.98, 0.29, 0.012), edge(under.sub(0.42)))
  const material = new THREE.MeshBasicNodeMaterial()
  material.colorNode = mix(mix(cloud, hot, edge(under.sub(0.16))), INK, vary(ink))
  material.positionNode = centre.add(rolled(positionGeometry).mul(size)).add(n.mul(ink.mul(left).mul(0.018)))
  return { geometry, material }
}

// ---- Quagmire ----

/** Mud that slides over the floor like a slug, then turns into a whirlpool. The sheet is never larger than the mud. */
function mudLook(): Look {
  const radius = live('radius'), stretch = live('stretch'), time = live('time'), gone = live('gone')
  const at = positionGeometry
  const p = vary(at.xz)
  const r = p.length().toVar()
  const turn = r.mul(3.6).add(time.mul(1.6))
  const c = cos(turn), s = sin(turn)
  const n = noise(vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c))).mul(0.36)).g
  const field = float(1).sub(r).sub(n.sub(0.3).mul(0.5)).sub(gone).toVar()
  const wave = sin(atan(p.y, p.x).mul(3).add(r.mul(8)).add(time.mul(4))).mul(0.17).add(n).toVar()
  const wet = float(0.035).sub(wave.sub(0.69).abs())
  const MUD = mix(mix(vec3(0.035, 0.02, 0.045), vec3(0.105, 0.06, 0.055), edge(wave.sub(0.36))), vec3(0.24, 0.145, 0.085), edge(wave.sub(0.56)))
  const paint = mix(INK, mix(MUD, vec3(0.5, 0.46, 0.85), edge(wet)), edge(field.sub(0.11)))
  const material = cutout(mix(VIOLET.mul(0.8), paint, edge(field.sub(0.045))), field)
  // Drawn out behind, towards the caster.
  material.positionNode = vec3(at.x.mul(at.x.greaterThan(0).select(stretch.add(1), float(1))), 0, at.z).mul(radius).add(vec3(0, 0.05, 0))
  return { geometry: new THREE.PlaneGeometry(2, 2, 2, 1).rotateX(-Math.PI / 2), material }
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
    [x, 0.76, 0.05, 0.04], [x * 2.1, 0.8 + long * 0.65, 0.05, 0.032], [x * 2.9, 0.8 + long, 0.06 + long * 0.4, 0.027], [x * 3, 0.78 + long * 0.85, 0.08 + long * 1.1, 0.002],
  ], 4)
  return mergeGeometries([
    limb([[0, -0.1, 0, 0.21], [0.02, 0.12, -0.03, 0.12], [-0.03, 0.38, -0.05, 0.075], [0, 0.6, 0, 0.065], [0, 0.72, 0.03, 0.11], [0, 0.83, 0.05, 0.085], [0, 0.86, 0.07, 0.004]], 6),
    finger(-0.085, 0.24), finger(-0.03, 0.32), finger(0.03, 0.33), finger(0.085, 0.25),
    limb([[0.05, 0.66, 0.05, 0.04], [0.2, 0.69, 0.08, 0.034], [0.3, 0.8, 0.15, 0.024], [0.29, 0.88, 0.25, 0.002]], 4),
  ])
}

function armLook(): Look {
  const rise = live('rise'), grip = live('grip'), time = live('time')
  // x, z, scale, lag. Two tall arms flank the victim, their spread claws turned to the fight camera. Small ones hold the legs.
  const seats = [[0.2, 0.78, 1.2, 0], [-0.2, -0.78, 1.1, 0.12], [0.42, -0.3, 0.7, 0.1], [0.3, 0.36, 0.6, 0.25], [-0.45, 0.1, 0.65, 0.2]]
  const arm = mudArm()
  const turn = new THREE.Matrix4()
  const geometry = inked(seats.map(([x, z, scale, lag], i) => {
    const one = arm.clone().applyMatrix4(turn.makeRotationY(Math.atan2(-x, -z) + (scale > 1 ? 1.3 : 0)).scale(new THREE.Vector3(scale * (i % 2 ? -1 : 1), scale, scale)))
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
  const lean = h.mul(h).mul(grip.mul(select(seat.z.greaterThan(1), float(0.12), float(0.62)))).sub(h.mul(grip.oneMinus()).mul(0.18)).mul(reach)
  const inward = seat.xy.div(reach).negate()
  const xz = p.xz.add(seat.xy).add(inward.mul(lean)).add(vec2(inward.y.negate(), inward.x).mul(sway))
  const up = p.y.sub(k.oneMinus().mul(seat.z).mul(1.25))
  const n = noise(vary(vec2(p.x.add(p.z), p.y.sub(time.mul(0.35)))).mul(0.5)).g
  const light = normalWorld.dot(moon).mul(0.6).add(normalWorld.y.mul(0.25)).add(normalWorld.z.mul(0.3)).add(n.sub(0.45).mul(0.7))
  const paint = mix(mix(vec3(0.03, 0.014, 0.065), vec3(0.085, 0.045, 0.055), edge(light.add(0.16))), vec3(0.22, 0.13, 0.085), edge(light.sub(0.22)))
  const gloss = mix(paint, vec3(0.62, 0.55, 0.98), edge(light.sub(0.62)))
  const material = new THREE.MeshBasicNodeMaterial()
  material.colorNode = mix(gloss, INK, vary(ink))
  material.positionNode = vec3(xz.x, up, xz.y).add(normal.mul(ink.mul(0.017)))
  return { geometry, material }
}

// ---- Maelstrom ----

/** A shallow bowl of racing water with a torn, foaming rim and streaks of wind. Radius 1. */
function vortexLook(): Look {
  const spin = live('spin'), gone = live('gone')
  const q = attribute<'vec3'>('position', 'vec3')
  const rho = q.y.mul(0.88).add(0.12), a = q.x.mul(TAU)
  const swell = sin(a.mul(3).sub(spin.mul(7))).mul(0.045).add(sin(a.mul(5).sub(spin.mul(9))).mul(0.03)).mul(rho)
  const y = rho.mul(rho).mul(0.16).add(smoothstep(0.72, 1, rho).mul(0.13)).sub(rho.oneMinus().pow(3).mul(0.42)).add(swell)
  const f = vary(vec2(q.x, rho))
  const both = noise(vec2(f.x.mul(2).add(f.y.mul(1.25)).sub(spin), f.y.mul(1.5).sub(f.x).sub(spin.mul(0.1))))
  const n = both.g.toVar()
  const rim = float(1.04).sub(f.y).sub(n.mul(0.24))
  const field = rim.min(n.sub(0.33).add(smoothstep(0.55, 0.3, f.y).mul(0.3))).sub(gone).toVar()
  const body = mix(mix(vec3(0.018, 0.035, 0.24), vec3(0.03, 0.2, 0.78), edge(n.sub(0.43))), vec3(0.16, 0.6, 0.98), edge(n.sub(0.56)))
  const foam = edge(n.add(smoothstep(0.62, 1, f.y).mul(0.22)).sub(0.76))
  const wet = mix(body, vec3(0.86, 0.98, 1.06), foam)
  const windy = mix(wet, vec3(0.5, 1.02, 0.74), edge(both.r.sub(0.74)))
  const material = cutout(mix(INK, windy, edge(field.sub(0.028))), field)
  material.positionNode = vec3(cos(a).mul(rho), y, sin(a).mul(rho))
  return { geometry: sheet(56, 8), material }
}

/** Rocks riding the vortex, each tumbling on its own. Same space as the bowl. */
function rockLook(): Look {
  const spin = live('spin'), size = live('size')
  const ROCKS = 10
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
  const reach = orbit.x
  const y = reach.mul(reach).mul(0.2).add(0.1).add(sin(a.mul(2).add(orbit.w)).mul(0.07))
  const facing = normalFlat.transformDirection(cameraViewMatrix)
  const light = facing.dot(moon).mul(0.7).add(facing.y.mul(0.35))
  const paint = mix(mix(vec3(0.05, 0.035, 0.16), vec3(0.2, 0.145, 0.15), edge(light.sub(0.02))), vec3(0.46, 0.35, 0.27), edge(light.sub(0.42)))
  const material = new THREE.MeshBasicNodeMaterial()
  material.colorNode = mix(paint, INK, vary(ink))
  material.positionNode = two.add(vec3(cos(a).mul(reach), y, sin(a).mul(reach)))
  return { geometry, material }
}

// ---- casting ----

/** One of the four acts. Progress always runs 0-1. */
interface Act {
  /** Under way. gone rises from 0 to 1 when the hex is broken. */
  approach(t: number, gone: number): void
  /** The moment it takes hold. */
  hold(): void
  linger(t: number): void
}

/** What an act works with. Its space has the victim at the origin and the caster at x = 8. */
interface Kit {
  /** The victim stands close to the camera: stay small and low, so that the rival and the next spell stay in view. */
  near: boolean
  /** 1 or -1: which way along the world's x the caster is. */
  dir: number
  tier(): (typeof TIERS)[Tier]
  mesh(look: Look): THREE.Mesh
  emit(style: Style, x: number, y: number, z: number, vx: number, vy: number, vz: number, scale?: number, delay?: number): void
  /** How many to emit this frame, for a steady rate per second. */
  flow(rate: number): number
  /** Emit on a ring around the victim, moving round it and outwards. */
  ring(style: Style, radius: number, y: number, round: number, out: number, vy: number, scale?: number): void
}

/** Where the front of a hex is, as a distance from the victim. */
const front = (t: number) => lerp(7.2, 0, clamp01(t / FLOOR))

function whirlwind(ribbon: Look, tube: Look) {
  return ({ near, tier, mesh, emit, flow, ring }: Kit): Act => {
    const ribbons = mesh(ribbon).userData, tunnel = mesh(tube), funnel = tunnel.userData
    const size = () => tier().size * (near ? 0.85 : 1)
    funnel.spin = 0
    return {
      approach(t, gone) {
        ribbons.size = size()
        ribbons.head = t * 1.42
        ribbons.gone = tier().ragged * 2.5 + gone * 1.6
        const up = ramp(t, 0.7, 1)
        tunnel.visible = up > 0
        funnel.spin += clock.dt * 1.5
        funnel.tall = 2.1 * size() * up
        funnel.wide = size() * (1.3 - 0.45 * up)
        funnel.gone = tier().ragged * 0.6 + gone * 0.5
        const x = front(t)
        if (t < FLOOR && !gone) {
          for (let i = flow(32); i > 0; i--) emit(DUST, x + Math.random(), 0.1, spread(0.6), -3, 0.4, spread(0.8))
          for (let i = flow(32); i > 0; i--) emit(i % 3 ? GUST : WISP, x + Math.random() * 1.5, 0.1 + Math.random() * 0.5, spread(0.8), -7, 0, spread(1))
        }
      },
      hold() {
        for (let i = 0; i < 12 * tier().many; i++) ring(DUST, 0.5, 0.1, 3.5, 2.6, 0.5)
        for (let i = 0; i < 12 * tier().many; i++) ring(GUST, 0.6, Math.random() * 1.6, 5, 1, 2)
      },
      linger(t) {
        ribbons.head = 1.42 + t * 1.1
        ribbons.gone = tier().ragged * 2.5 + 1.6 * ramp(t, 0.3, 1)
        funnel.spin += clock.dt * 2.2
        funnel.wide = size() * (0.85 - 0.12 * Math.sin(Math.PI * clamp01(t * 3)) + 0.4 * ramp(t, 0.35, 1))
        funnel.gone = tier().ragged * 0.6 + 0.5 * ramp(t, 0.2, 1)
      },
    }
  }
}

function steamVeil(cloud: Look) {
  return ({ near, dir, tier, mesh, emit, flow, ring }: Kit): Act => {
    const clouds = mesh(cloud).userData
    clouds.side = dir
    const size = () => tier().size * (near ? 0.78 : 1)
    return {
      approach(t, gone) {
        clouds.travel = t
        clouds.time = clock.time
        clouds.swell = size() * (0.9 + 0.1 * t)
        clouds.gone = Math.max(tier().ragged * 2.4, gone)
        clouds.lift = 0
        const x = front(t)
        if (gone) return
        for (let i = flow(26); i > 0; i--) emit(i % 3 ? JET : SPIT, x + spread(0.6), 0.2 + Math.random() * 0.3, spread(1.2), spread(1), 1.2, spread(1), 0.9)
      },
      hold() {
        // Jets hiss out through the gaps between the clouds.
        for (let j = 0; j < 5; j++) {
          const a = (j / 5) * TAU + 0.3, c = Math.cos(a), s = Math.sin(a)
          for (let i = 0; i < 4 * tier().many; i++) emit(JET, c * 0.6, 0.4, s * 0.6, c * 4 + spread(0.5), 2, s * 4 + spread(0.5), 0.8, i * 0.025)
        }
        for (let i = 0; i < 12 * tier().many; i++) ring(SPIT, 0.6, 0.3 + Math.random() * 0.8, spread(2), 3 + Math.random() * 3, 2.5, 1.2)
      },
      linger(t) {
        clouds.time = clock.time
        clouds.swell = size() * (1 + 0.14 * Math.sin(Math.PI * clamp01(t * 4)))
        clouds.lift = easeOut(t) * 0.5
        clouds.gone = Math.max(tier().ragged * 2.4, ramp(t, 0.05, 0.95))
        if (t < 0.5) for (let i = flow(40); i > 0; i--) ring(STEAM, 0.4 + Math.random() * 0.5, 0.2 + Math.random() * 0.8, spread(1), 0.5, 0.6)
      },
    }
  }
}

function quagmire(mud: Look, arm: Look) {
  return ({ near, tier, mesh, emit, flow, ring }: Kit): Act => {
    const floor = mesh(mud), pool = floor.userData, limbs = mesh(arm), arms = limbs.userData
    const size = () => tier().size * (near ? 0.85 : 1)
    const reach = () => (tier().ragged ? 0.72 : 1)
    return {
      approach(t, gone) {
        const x = floor.position.x = front(t)
        pool.radius = size() * lerp(0.42, 1.35, ramp(t, 0.1, 1))
        pool.stretch = 2.6 * Math.sin(Math.PI * clamp01(t * 1.1))
        pool.time = arms.time = clock.time
        pool.gone = tier().ragged + gone
        arms.rise = ramp(t, 0.6, 1) * 0.86 * reach() * (1 - gone)
        arms.grip = ramp(t, 0.85, 1) * 0.5
        limbs.visible = t > 0.6
        limbs.scale.setScalar(Math.max(0.8, size()))
        if (t < FLOOR && !gone) {
          for (let i = flow(40); i > 0; i--) emit(i % 4 ? SPLAT : CLOD, x + spread(0.4), 0.1, spread(0.45), -2 + spread(1.2), 2 + Math.random() * 1.6, spread(1.4), 0.8)
          for (let i = flow(12); i > 0; i--) emit(WISP, x + Math.random() * 1.5, 0.1, spread(0.5), -1, 1, 0)
        }
      },
      hold() {
        for (let i = 0; i < 18 * tier().many; i++) ring(i % 4 ? SPLAT : CLOD, 0.4 + Math.random() * 0.5, 0.15, spread(1), 1.2 + Math.random() * 1.4, 2 + Math.random() * 2)
      },
      linger(t) {
        pool.time = arms.time = clock.time
        arms.rise = (0.86 + 0.14 * easeOut(clamp01(t * 5))) * reach() * (1 - ramp(t, 0.4, 0.95))
        arms.grip = 0.5 + 0.5 * easeOut(clamp01(t * 6))
        pool.radius = size() * 1.35 * (1 - ramp(t, 0.5, 1))
      },
    }
  }
}

function maelstrom(bowl: Look, stones: Look) {
  return ({ near, dir, tier, mesh, emit, flow, ring }: Kit): Act => {
    const water = mesh(bowl), rocks = mesh(stones)
    const both = [water, rocks]
    water.userData.spin = rocks.userData.spin = 0
    const full = near ? 1.5 : 2.35
    const pose = (x: number, y: number, size: number, lean: number, speed: number) => {
      for (const piece of both) {
        piece.position.set(x, y, 0)
        // Tipped towards the fight camera, so that it looks into the bowl.
        if (near) piece.rotation.set(lean * 0.1, 0, lean * 0.12)
        else piece.rotation.set(lean * 0.12 * dir, 0, lean * -0.34)
        piece.scale.setScalar(size * full * tier().size)
        piece.userData.spin += speed * clock.dt
      }
    }
    const height = near ? 0.5 : 0.85
    let shut = false
    return {
      approach(t, gone) {
        shut = false
        const x = front(t), open = ramp(t, 0.6, 1)
        water.userData.gone = tier().ragged * 0.6 + gone * 0.8
        rocks.userData.size = 1 - gone
        pose(x, lerp(0.2, height, open), lerp((near ? 0.6 : 0.4) * ramp(t, 0, 0.12), 1, open), open, 1.1 - 0.3 * open)
        const reach = lerp(0.7, full, open) * tier().size
        if (gone) return
        for (let i = flow(45); i > 0; i--) {
          const a = Math.random() * TAU, c = Math.cos(a), s = Math.sin(a)
          emit(i % 4 ? SPRAY : i % 8 ? CLOD : WISP, x + c * reach, 0.25 + open * 0.4, s * reach, s * 4 * open, 1.6, -c * 4 * open, 0.85)
        }
      },
      hold() {},
      linger(t) {
        // It collapses first, then everything bursts back out.
        const close = clamp01(t / 0.45) ** 2, out = ramp(t, 0.45, 1)
        pose(0, height, lerp(1, 0.35, close) + 0.35 * easeOut(out), 1 - out * 0.4, 0.8 + close * 1.6)
        water.userData.gone = tier().ragged * 0.6 + 0.8 * out
        rocks.userData.size = lerp(1, 1.5, close) * (1 - out)
        if (t < 0.45 || shut) return
        shut = true
        for (let i = 0; i < 30 * tier().many; i++) ring(i % 4 ? SPRAY : CLOD, 0.35, 0.4 + Math.random() * 0.8, 2, 2.5 + Math.random() * 3, 1.5 + Math.random() * 2.5)
      },
    }
  }
}

export function createHexes(stage: Stage, particles: Particles): { launch(spell: Spell, victim: THREE.Object3D, tier: Tier, seconds: number): Bolt; update(): void } {
  const eyes = eyeLook()
  const KINDS = [
    { id: 'whirlwind', act: whirlwind(ribbonLook(), funnelLook()), light: rgb(0.27, 0.87, 0.58), eye: 0.42 },
    { id: 'steam-veil', act: steamVeil(cloudLook()), light: rgb(1, 0.3, 0.05), eye: 0.42 },
    { id: 'quagmire', act: quagmire(mudLook(), armLook()), light: rgb(0.45, 0.25, 0.9), eye: 0.42 },
    { id: 'maelstrom', act: maelstrom(vortexLook(), rockLook()), light: rgb(0.1, 0.42, 1), eye: 0.52 },
  ]
  const at = new THREE.Vector3()

  /** One kind of hex against one mage. A page rests far longer than its hex lasts, so one of each is enough. */
  function createUnit({ act: makeAct, light, eye: width }: (typeof KINDS)[number], near: boolean) {
    const root = new THREE.Group()
    const dir = near ? 1 : -1
    root.position.x = near ? PLAYER_X : RIVAL_X
    root.rotation.y = near ? 0 : Math.PI
    root.scale.setScalar(1e-4)
    stage.scene.add(root)

    let tier = TIERS.steady
    let victim: THREE.Object3D
    let phase: 'idle' | 'flying' | 'holding' | 'breaking' = 'idle'
    let seconds = 1, t = 0, after = 0

    const mesh = ({ geometry, material }: Look) => {
      const one = new THREE.Mesh(geometry, material)
      one.frustumCulled = false
      root.add(one)
      return one
    }
    const emit: Kit['emit'] = (style, x, y, z, vx, vy, vz, scale, delay) =>
      particles.emit(style, root.position.x + x * dir, y, z * dir, vx * dir, vy, vz * dir, scale, delay)
    const ring: Kit['ring'] = (style, radius, y, round, out, vy, scale) => {
      const a = Math.random() * TAU, c = Math.cos(a), s = Math.sin(a)
      emit(style, c * radius, y, s * radius, c * out - s * round, vy, s * out + c * round, scale)
    }
    const act = makeAct({ near, dir, tier: () => tier, mesh, emit, ring, flow: (rate) => Math.floor(rate * tier.many * clock.dt + Math.random()) })
    const eye = mesh(eyes)
    eye.renderOrder = 11
    eye.quaternion.copy(root.quaternion)

    /** The eye rides ahead of the hex, half shut, then climbs onto the victim's chest. */
    function look(open: number, size: number) {
      victim.getWorldPosition(at)
      const climb = ramp(t, FLOOR, 1)
      eye.position.set(lerp(front(t), (at.x - root.position.x) * dir, climb), lerp(0.62, at.y, climb), at.z * dir * climb)
      eye.quaternion.copy(root.quaternion).invert().multiply(stage.camera.quaternion)
      eye.scale.setScalar(size)
      eye.userData.open = open
      eye.userData.turn = clock.time * 1.6
    }

    function end() {
      if (phase !== 'flying') return
      after = 0
      // It may be told a frame before it is all the way there.
      if (t < 0.93) {
        phase = 'breaking'
        for (let i = 0; i < 16; i++) emit(i % 3 ? WISP : MOTE, eye.position.x, eye.position.y, eye.position.z, spread(3.5), 1 + spread(2.5), spread(3.5))
        return
      }
      phase = 'holding'
      t = 1
      stage.shake(tier.shake)
      act.hold()
      for (let i = 0; i < 8 * tier.many; i++) ring(MOTE, 0.35, 0.8 + Math.random() * 0.6, spread(2), 2 + Math.random() * 2, 0.8)
    }

    return {
      launch(to: THREE.Object3D, name: Tier, time: number): Bolt {
        tier = TIERS[name]
        victim = to
        seconds = time
        t = 0
        phase = 'flying'
        root.scale.setScalar(1)
        root.visible = true
        act.approach(0, 0)
        look(0, 0.3)
        return { object: eye, burst: end, turn: end }
      },
      rest() { if (phase === 'idle') root.visible = false },
      update() {
        if (phase === 'idle') return
        if (phase === 'flying') {
          t = Math.min(1, t + clock.dt / seconds)
          act.approach(t, 0)
          look(0.6 * ramp(t, 0, 0.12), 0.3)
          stage.lightUp(eye.getWorldPosition(at), light, 6 * tier.size)
          return
        }
        after += clock.dt / (phase === 'holding' ? LINGER : FADE)
        if (after >= 1) {
          phase = 'idle'
          root.visible = false
        } else if (phase === 'breaking') {
          act.approach(t, after)
          look(0.6 * (1 - after), 0.3 + after * 0.12)
        } else {
          act.linger(after)
          const opening = Math.min(1, after / 0.18)
          look((easeOut(opening) + 0.2 * Math.sin(Math.PI * opening)) * (1 - ramp(after, 0.6, 0.9)), width * (near ? 0.75 : 1) * (1.35 - 0.35 * easeOut(opening)))
          stage.lightUp(at, light, 11 * tier.size * (1 - after) ** 1.5)
        }
      },
    }
  }

  const units = new Map(KINDS.map((kind) => [kind.id, [createUnit(kind, true), createUnit(kind, false)]]))
  const all = [...units.values()].flat()
  // Everything is drawn invisibly small for a few frames, so its shaders are ready before the first hex.
  let warming = 4

  return {
    launch(spell, victim, tier, seconds) {
      const pair = units.get(spell.id)
      if (!pair) throw new Error(`${spell.id} is not a hex`)
      return pair[victim.getWorldPosition(at).x < 0 ? 0 : 1].launch(victim, tier, seconds)
    },
    update() {
      if (warming > 0 && --warming === 0) for (const unit of all) unit.rest()
      for (const unit of all) unit.update()
    },
  }
}
