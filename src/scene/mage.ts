// A battle mage, sculpted and animated in code. One skeleton drives two meshes: the cel-shaded body and everything that glows.
import * as THREE from 'three/webgpu'
import { attribute, cos, max, positionGeometry, positionLocal, sin, uniform, vec3 } from 'three/tsl'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Mage, MagePalette, Pose } from '../types.ts'
import { clock } from './clock.ts'
import { glowMaterial, join, part, toonMaterial } from './toon.ts'

const { PI, sin: sn, cos: cs, abs } = Math
const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const blend = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex()
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1) =>
  new THREE.Matrix4().compose(vec(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), vec(s, s, s))

// ---- skeleton ----
// Every bone is a direct child of one group and is placed in root space, so poses need no parent maths.
// Paired bones are left then right. The mage faces +z, so left is +x.
const HIPS = 0, CHEST = 1, HEAD = 2, ARM = 3, FOREARM = 5, THIGH = 7, SHIN = 9, FOOT = 11, HAND = 13, STAFF = 14, CRYSTAL = 15, EYES = 16
const BONES = 17
const UPPER_ARM = 0.26, LOWER_ARM = 0.25, THIGH_LENGTH = 0.43, SHIN_LENGTH = 0.4
const HIPS_Y = 0.98, CHEST_Y = 1.14, HEAD_Y = 1.52, EYE_Y = 0.158, CRYSTAL_Y = 1.0
const SIDES = [1, -1]
const SHOULDER = SIDES.map((s) => vec(s * 0.165, 1.405 - CHEST_Y, 0))
const HIP_JOINT = SIDES.map((s) => vec(s * 0.08, 0.93 - HIPS_Y, 0))

const X = vec(), Y = vec(), Z = vec(), basis = new THREE.Matrix4()
/** Point a limb's -y along `along`, with its +z on the side the joint bends towards. */
function aim(out: THREE.Quaternion, along: THREE.Vector3, bend: THREE.Vector3) {
  Y.copy(along).normalize().negate()
  Z.copy(bend).addScaledVector(Y, -bend.dot(Y)).normalize()
  X.crossVectors(Y, Z)
  out.setFromRotationMatrix(basis.makeBasis(X, Y, Z))
}

// Arms are modelled half raised, so lifting one stretches the shoulder less.
const armSpace = SIDES.map((s, i) => {
  const q = new THREE.Quaternion()
  aim(q, vec(s * 0.64, -0.77, 0), vec(0, 0, -1))
  return new THREE.Matrix4().compose(vec(0, CHEST_Y, 0).add(SHOULDER[i]), q, vec(1, 1, 1))
})
const restPose = Array.from({ length: BONES }, () => new THREE.Matrix4())
restPose[HIPS] = place(0, HIPS_Y, 0)
restPose[CHEST] = place(0, CHEST_Y, 0)
SIDES.forEach((s, i) => {
  restPose[ARM + i] = armSpace[i]
  restPose[FOREARM + i] = armSpace[i].clone().multiply(place(0, -UPPER_ARM, 0))
  restPose[THIGH + i] = place(s * 0.08, 0.93, 0)
  restPose[SHIN + i] = place(s * 0.08, 0.93 - THIGH_LENGTH, 0)
})

// ---- sculpting ----
type Paint = number | ((u: number, v: number, inner: boolean) => number)
/** One bone, or two bones and the share of the second. */
type Bind = number | ((p: THREE.Vector3) => [number, number, number])
type Solid = { geometry: THREE.BufferGeometry; quads?: [number, number, boolean][] }

/** Smooth curve through rows of numbers. */
function sample(rows: number[][], t: number): number[] {
  const f = Math.min(Math.max(t, 0), 1) * (rows.length - 1)
  const i = Math.min(Math.floor(f), rows.length - 2)
  const [a, b, c, d] = [rows[Math.max(i - 1, 0)], rows[i], rows[i + 1], rows[Math.min(i + 2, rows.length - 1)]]
  return b.map((_, k) => THREE.MathUtils.clamp(
    THREE.MathUtils.lerp(b[k], c[k], f - i) + catmull(a[k], b[k], c[k], d[k], f - i), -9, 9))
}
/** What a Catmull-Rom curve adds to a straight line. */
function catmull(a: number, b: number, c: number, d: number, t: number) {
  const m0 = (c - a) / 2, m1 = (d - b) / 2, t2 = t * t, t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * b + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c + (t3 - t2) * m1 - (b + (c - b) * t)
}

/** A closed surface of nu x nv quads that wraps around in u. */
function surface(nu: number, nv: number, at: (i: number, j: number) => THREE.Vector3, where: (i: number, j: number) => [number, number, boolean]): Solid {
  const position: number[] = [], index: number[] = [], quads: [number, number, boolean][] = []
  for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) position.push(...at(i, j).toArray())
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * nu + i, b = j * nu + (i + 1) % nu
    index.push(a, b, b + nu, a, b + nu, a + nu)
    quads.push(where(i, j))
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setIndex(index)
  return { geometry, quads }
}

/** Rings stacked along y: [y, radius x, radius z, centre x, centre z]. */
function loft(profile: number[][], around = 20, up = 12): Solid {
  const rows = profile.map(([y, rx, rz, cx = 0, cz = 0]) => [y, rx, rz, cx, cz])
  return surface(around, up + 2, (i, j) => {
    const [y, rx, rz, cx, cz] = sample(rows, (j - 1) / up)
    const a = (i / around) * PI * 2, k = j === 0 || j === up + 2 ? 0 : 1
    return vec(cx + sn(a) * rx * k, y, cz + cs(a) * rz * k)
  }, (i, j) => [(i + 0.5) / around, (j - 0.5) / up, false])
}

/** A bent, tapered tube: [x, y, z, radius a, radius b]. Radius b points along `out`. */
function tube(rows: number[][], out = vec(0, 0, 1), around = 8, along = 12): Solid {
  const points = Array.from({ length: along + 1 }, (_, j) => sample(rows, j / along))
  const frames = points.map((_, j) => {
    const tangent = vec(...points[Math.min(j + 1, along)]).sub(vec(...points[Math.max(j - 1, 0)])).normalize()
    const side = vec().crossVectors(out, tangent).normalize()
    return [side, vec().crossVectors(tangent, side)]
  })
  return surface(around, along + 2, (i, j) => {
    const n = Math.min(Math.max(j - 1, 0), along), [x, y, z, ra, rb = ra] = points[n]
    const a = (i / around) * PI * 2, k = j === 0 || j === along + 2 ? 0 : 1
    return vec(x, y, z).addScaledVector(frames[n][0], cs(a) * ra * k).addScaledVector(frames[n][1], sn(a) * rb * k)
  }, (i, j) => [(i + 0.5) / around, (j - 0.5) / along, false])
}

/** Cloth with real thickness, so both faces and the ink outline draw correctly. */
function cloth(at: (u: number, v: number) => THREE.Vector3, nu: number, nv: number, thick = 0.008): Solid {
  const loop = 2 * (nu + 1)
  const uOf = (i: number) => (i <= nu ? i : loop - 1 - i) / nu
  return surface(loop, nv + 2, (i, j) => {
    const u = uOf(i), v = Math.min(Math.max(j - 1, 0), nv) / nv, p = at(u, v), e = 0.01
    const du = at(Math.min(u + e, 1), v).sub(at(Math.max(u - e, 0), v)), dv = at(u, Math.min(v + e, 1)).sub(at(u, Math.max(v - e, 0)))
    const k = j === 0 || j === nv + 2 ? 0 : i <= nu ? thick / 2 : -thick / 2
    return p.addScaledVector(dv.cross(du).normalize(), k)
  }, (i, j) => [(uOf(i) + uOf((i + 1) % loop)) / 2, (j - 0.5) / nv, i > nu])
}

/** Finish a solid: outward faces, hard-edged paint, bone weights, and how freely it moves in the wind. */
function piece(solid: Solid | THREE.BufferGeometry, paint: Paint, bind: Bind, at?: THREE.Matrix4, sway: number | ((p: THREE.Vector3) => number) = 0) {
  const { geometry, quads } = 'geometry' in solid ? solid : { geometry: solid, quads: undefined }
  const welded = part(geometry, typeof paint === 'number' ? paint : 0)
  const a = vec(), b = vec(), c = vec()
  const position = welded.attributes.position, index = welded.index!
  let volume = 0
  for (let i = 0; i < index.count; i += 3) {
    volume += a.fromBufferAttribute(position, index.getX(i)).dot(b.fromBufferAttribute(position, index.getX(i + 1)).cross(c.fromBufferAttribute(position, index.getX(i + 2))))
  }
  if (volume < 0) {
    for (let i = 0; i < index.count; i += 3) { const t = index.getX(i); index.setX(i, index.getX(i + 1)); index.setX(i + 1, t) }
    welded.computeVertexNormals()
  }
  let out = welded
  if (typeof paint === 'function' && quads) {
    out = welded.toNonIndexed()
    const color = new THREE.Color()
    for (let i = 0; i < out.attributes.color.count; i++) {
      color.setHex(paint(...quads[Math.floor(i / 6)])).toArray(out.attributes.color.array, i * 3)
    }
    out = mergeVertices(out, 1e-4)
  }
  const count = out.attributes.position.count
  const bones = new Uint16Array(count * 4), weights = new Float32Array(count * 4), sways = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    a.fromBufferAttribute(out.attributes.position, i)
    const [first, second, share] = typeof bind === 'number' ? [bind, 0, 0] : bind(a)
    bones.set([first, second], i * 4)
    weights.set([1 - share, share], i * 4)
    sways[i] = typeof sway === 'number' ? sway : sway(a)
  }
  out.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4))
  out.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4))
  out.setAttribute('sway', new THREE.BufferAttribute(sways, 1))
  return at ? out.applyMatrix4(at) : out
}

// ---- the figure ----
const TORSO = [
  [0.86, 0.09, 0.07], [0.93, 0.128, 0.098], [1.0, 0.132, 0.1], [1.09, 0.108, 0.084], [1.17, 0.122, 0.094, 0, 0.004],
  [1.27, 0.15, 0.112, 0, 0.012], [1.36, 0.165, 0.108, 0, 0.004], [1.43, 0.14, 0.086, 0, -0.006], [1.48, 0.062, 0.058, 0, -0.008], [1.58, 0.047, 0.047, 0, 0.002],
]
const SKULL = [
  [0.022, 0.018, 0.016, 0, 0.088], [0.04, 0.044, 0.042, 0, 0.07], [0.075, 0.074, 0.075, 0, 0.042], [0.12, 0.099, 0.103, 0, 0.018],
  [0.17, 0.114, 0.12, 0, 0.004], [0.24, 0.12, 0.128], [0.31, 0.104, 0.112], [0.36, 0.05, 0.06],
]
/** Ring of a loft at a height. */
function ringAt(rows: number[][], y: number) {
  const i = Math.max(1, rows.findIndex((r) => r[0] >= y)), t = (y - rows[i - 1][0]) / (rows[i][0] - rows[i - 1][0])
  const [, rx, rz, cx, cz] = [0, 1, 2, 3, 4].map((k) => THREE.MathUtils.lerp(rows[i - 1][k] ?? 0, rows[i][k] ?? 0, t))
  return { rx, rz, cx, cz }
}
const onTorso = (a: number, y: number, lift = 0.004) => {
  const { rx, rz, cz } = ringAt(TORSO, y)
  return [sn(a) * (rx + lift), y, cz + cs(a) * (rz + lift)]
}
const onFace = (x: number, y: number, lift = 0.002) => {
  const { rx, rz, cz } = ringAt(SKULL, y)
  return vec(x, y, cz + rz * Math.sqrt(1 - (x / rx) ** 2) + lift)
}

function sculpt({ coat, trim, accent, glow }: MagePalette) {
  const night = 0x140f28
  const cloak = blend(coat, 0xffffff, 0.06), jacket = blend(coat, night, 0.35), trousers = blend(coat, night, 0.68)
  const leather = 0x4a2c26, boot = 0x33222e, glove = 0x2c1f30, wood = 0x4b2e35
  const skin = 0xf4c6a4, shade = 0x53304f, ink = 0x120a1c
  const lining = blend(accent, night, 0.3), hair = blend(accent, glow, 0.3), hairDark = blend(hair, night, 0.35)
  const body: THREE.BufferGeometry[] = [], light: THREE.BufferGeometry[] = []
  const add = (...args: Parameters<typeof piece>) => { body.push(piece(...args)) }
  const gem = (at: THREE.Matrix4, radius: number, height: number, bone: number) => light.push(piece(
    loft([[-height, 0.002, 0.002], [-height * 0.3, radius, radius], [height * 0.3, radius, radius], [height, 0.002, 0.002]].map((r) => [...r]), 6, 3),
    (u) => [0xffffff, 0x9a9a9a, 0xd8d8d8, 0x858585, 0xeeeeee, 0xb0b0b0][Math.floor(u * 6)], bone, at))

  // Torso, jacket piping, belt
  const spine: Bind = (p) => p.y < 1.2 ? [HIPS, CHEST, smooth(1.0, 1.2, p.y)] : [CHEST, HEAD, 0]
  add(loft(TORSO, 24, 22), (_, v) => v > 0.9 ? skin : jacket, spine)
  const seam = [[0.42, 1.42], [0.3, 1.36], [0.05, 1.27], [-0.22, 1.18], [-0.32, 1.1]]
  add(tube(seam.map(([a, y]) => [...onTorso(a, y), 0.008, 0.006]), vec(0, 0, 1), 6, 14), trim, spine)
  add(tube([[-0.42, 1.42], [-0.3, 1.36], [-0.12, 1.31]].map(([a, y]) => [...onTorso(a, y), 0.008, 0.006]), vec(0, 0, 1), 6, 8), trim, spine)
  for (const [a, y] of [[-0.08, 1.27], [-0.32, 1.2], [-0.44, 1.13]]) {
    add(new THREE.SphereGeometry(0.012, 8, 6), trim, spine, new THREE.Matrix4().setPosition(...onTorso(a, y) as [number, number, number]))
  }
  add(loft([[-0.03, 0.118, 0.094], [-0.022, 0.126, 0.102], [0.022, 0.124, 0.1], [0.03, 0.115, 0.092]], 24, 4), leather, HIPS, place(0, 1.075, 0))
  add(loft([[-0.014, 0.13, 0.106], [0.014, 0.134, 0.11]], 24, 2), trim, HIPS, place(0, 1.04, 0, 0.03, 0, 0.2))
  add(new THREE.TorusGeometry(0.03, 0.008, 6, 4), trim, HIPS, place(0.012, 1.075, 0.108, 0, 0, PI / 4))
  add(tube([[0.006, 1.075, 0.112, 0.004], [0.034, 1.075, 0.11, 0.004]], vec(0, 1, 0), 6, 1), trim, HIPS)

  // Hanging charm: a chain, a crescent and a glowing drop
  const swing = (p: THREE.Vector3) => smooth(1.02, 0.8, p.y) * 0.25
  add(tube([[-0.075, 1.02, 0.112, 0.004], [-0.085, 0.95, 0.135, 0.004], [-0.085, 0.9, 0.14, 0.004]], vec(0, 0, 1), 5, 4), trim, HIPS, undefined, swing)
  add(tube([-2.4, -1.2, 0, 1.2, 2.4].map((a) => [-0.085 + sn(a) * 0.03, 0.865 - cs(a) * 0.03, 0.142, 0.009 * cs(a / 2) + 0.002]), vec(0, 0, 1), 6, 12), trim, HIPS, undefined, swing)

  SIDES.forEach((s, i) => {
    // Coat tails: cut away in front, long and pointed behind, longer on the left
    const drop = i === 0 ? 1.12 : 0.92
    add(cloth((u, v) => {
      const a = s * THREE.MathUtils.lerp(0.42 + 0.5 * v, PI - 0.05 - 0.1 * v, u)
      const flare = v ** 1.15, fold = 1 + 0.09 * v * cs(u * PI * 7)
      return vec(sn(a) * (0.118 + 0.17 * flare) * fold, 1.085 - v * drop * (0.36 + 0.36 * u ** 1.6), cs(a) * (0.096 + 0.19 * flare) * fold - 0.05 * v * v)
    }, 21, 12), (u, v, inner) => v > 0.9 || u < 0.05 ? trim : inner ? lining : coat,
    (p) => [HIPS, THIGH + i, smooth(1.0, 0.55, p.y) * 0.55], undefined, (p) => smooth(1.05, 0.35, p.y) * 0.45)

    // Trousers and boots
    const legBind: Bind = (p) => p.y > 0.7 ? [HIPS, THIGH + i, smooth(0.99, 0.86, p.y)] : [THIGH + i, SHIN + i, smooth(0.57, 0.43, p.y)]
    add(tube([[0, 0.99, 0, 0.055], [0, 0.93, 0, 0.08], [0, 0.8, 0.006, 0.08], [0, 0.66, 0.008, 0.066], [0, 0.52, 0.008, 0.055], [0, 0.44, -0.004, 0.056], [0, 0.32, -0.01, 0.05]]
      .map(([x, ...r]) => [x + s * 0.08, ...r]), vec(0, 0, 1), 14, 18), trousers, legBind)
    add(loft([[0.09, 0.038, 0.044], [0.15, 0.04, 0.044, 0, -0.002], [0.28, 0.054, 0.06, 0, -0.012], [0.4, 0.062, 0.066, 0, -0.006], [0.425, 0.074, 0.078, 0, -0.002], [0.47, 0.082, 0.088, 0, 0.004]]
      .map(([y, rx, rz, , cz = 0]) => [y, rx, rz, s * 0.08, cz]), 16, 14), (_, v) => v > 0.92 ? trim : v > 0.78 ? leather : boot, SHIN + i)
    const shoe = tube([[0, -0.035, -0.055, 0.03, 0.035], [0, -0.03, -0.02, 0.042, 0.055], [0, -0.05, 0.05, 0.046, 0.045], [0, -0.066, 0.12, 0.043, 0.028], [0, -0.072, 0.185, 0.02, 0.016]], vec(0, 1, 0), 12, 10)
    add(shoe, boot, FOOT + i)
    add(new THREE.BoxGeometry(0.055, 0.04, 0.045), ink, FOOT + i, place(0, -0.08, -0.05))
    add(tube([-1, -0.5, 0, 0.5, 1].map((t) => [t * 0.05, -0.03 - 0.045 * t * t, 0.045, 0.012, 0.007]), vec(0, 0, 1), 6, 8), trim, FOOT + i)

    // Sleeves with turned-back cuffs
    const arm = armSpace[i], armBind: Bind = (p) => p.y > -0.14 ? [CHEST, ARM + i, smooth(0.06, -0.03, p.y)] : [ARM + i, FOREARM + i, smooth(-0.2, -0.32, p.y)]
    add(tube([[0, 0.055, 0, 0.03], [0, 0.01, 0, 0.062], [0, -0.07, 0, 0.06], [0, -0.17, 0, 0.049], [0, -0.26, 0, 0.044], [0, -0.33, 0, 0.044], [0, -0.42, 0, 0.034]], vec(0, 0, 1), 14, 18), jacket, armBind, arm)
    add(loft([[-0.5, 0.05, 0.05], [-0.492, 0.078, 0.082], [-0.47, 0.079, 0.083], [-0.4, 0.062, 0.066], [-0.365, 0.054, 0.058], [-0.355, 0.04, 0.042]], 16, 12), (_, v) => v < 0.36 ? trim : cloak, FOREARM + i, arm)
    add(tube([[0, -0.44, 0, 0.03], [0, -0.54, 0, 0.027]], vec(0, 0, 1), 10, 2), glove, FOREARM + i, arm)
  })

  // Shoulder cape in two layers, lower over the staff arm
  const capeBind: Bind = (p) => [CHEST, p.x > 0 ? ARM : ARM + 1, smooth(0.11, 0.3, abs(p.x)) * 0.75]
  const CAPE = [[0.066, 0.066, 1.505], [0.13, 0.1, 1.488], [0.205, 0.128, 1.45], [0.275, 0.152, 1.38], [0.335, 0.172, 1.28], [0.37, 0.185, 1.2]]
  for (const [length, puff, color] of [[1, 0, cloak], [0.62, 0.014, blend(coat, night, 0.2)]] as const) {
    add(cloth((u, v) => {
      const a = THREE.MathUtils.lerp(0.5, PI * 2 - 0.5, u), w = v * length * (0.86 - 0.16 * sn(a))
      const [rx, rz, y] = sample(CAPE, w), fold = 1 + 0.05 * w * cs(u * PI * 14)
      return vec(sn(a) * (rx + puff) * fold, y + puff * 0.7, cs(a) * (rz + puff) * fold - 0.006)
    }, 36, 10, 0.007), (u, v, inner) => v > 0.89 || u < 0.03 || u > 0.97 ? trim : inner ? lining : color, capeBind, undefined, (p) => smooth(1.4, 1.2, p.y) * 0.1)
  }

  // Split collar
  add(cloth((u, v) => {
    const a = THREE.MathUtils.lerp(0.5 + 0.25 * v, PI * 2 - 0.5 - 0.25 * v, u), front = 0.5 + 0.5 * cs(a)
    return vec(sn(a) * (0.07 + 0.062 * v), 1.485 + v * (0.15 - 0.035 * front), cs(a) * (0.068 + 0.062 * v) - 0.004)
  }, 24, 8), (u, v, inner) => v > 0.86 || u < 0.04 || u > 0.96 ? trim : inner ? lining : cloak, CHEST)

  // Scarf: a loop at the throat and two long tails on the wind
  add(tube(Array.from({ length: 13 }, (_, k) => {
    const a = (k / 12) * PI * 2 + PI
    return [sn(a) * 0.105, 1.492 - 0.022 * cs(a) + 0.006 * sn(a * 3), cs(a) * 0.1 - 0.004, 0.034 + 0.005 * sn(a * 2), 0.024]
  }), vec(0, 1, 0), 10, 30), accent, CHEST)
  const stream = (p: THREE.Vector3) => smooth(-0.1, -1.15, p.z)
  const tail: Paint = (_, v) => v > 0.93 || (v > 0.84 && v < 0.89) ? trim : accent
  add(tube([[0.05, 1.49, -0.09, 0.03, 0.014], [0.08, 1.44, -0.2, 0.045, 0.011], [0.11, 1.33, -0.38, 0.062, 0.008], [0.1, 1.25, -0.62, 0.075, 0.007], [0.14, 1.23, -0.88, 0.085, 0.007], [0.13, 1.13, -1.12, 0.095, 0.007]], vec(0.45, 1, 0.3), 8, 30), tail, CHEST, undefined, stream)
  add(tube([[-0.04, 1.49, -0.09, 0.03, 0.014], [-0.08, 1.4, -0.17, 0.042, 0.011], [-0.1, 1.24, -0.29, 0.055, 0.008], [-0.07, 1.1, -0.46, 0.066, 0.007], [-0.1, 1.02, -0.68, 0.075, 0.007]], vec(-0.5, 1, 0.6), 8, 24), tail, CHEST, undefined, stream)
  gem(place(0, 1.4, 0.118), 0.018, 0.028, CHEST)
  add(new THREE.TorusGeometry(0.024, 0.006, 6, 14), trim, CHEST, place(0, 1.4, 0.112))

  // Head. The top half is painted as if the brim shaded it, which no light in the scene would do
  add(loft(SKULL, 28, 22), (_, v) => v > 0.36 ? shade : skin, HEAD)
  add(tube([[0, 0.135, 0.118, 0.004, 0.003], [0, 0.112, 0.132, 0.009, 0.008], [0, 0.1, 0.118, 0.006, 0.004]], vec(0, 0, 1), 6, 6), skin, HEAD)
  add(tube([-1, 0, 1].map((t) => [...onFace(t * 0.02 + 0.004, 0.066 + 0.003 * t, 0.001).toArray(), 0.003]), vec(0, 0, 1), 5, 4), shade, HEAD)
  for (const s of SIDES) {
    const mid = (u: number) => EYE_Y + 0.013 * u - 0.004
    const upper = (u: number) => mid(u) + 0.021 * sn(PI * (0.12 + 0.76 * u)) ** 0.6
    const lower = (u: number) => mid(u) - 0.019 * Math.max(0, sn(PI * THREE.MathUtils.clamp(u, 0, 1))) ** 0.7
    light.push(piece(cloth((u, v) => onFace(s * (0.021 + 0.054 * u), THREE.MathUtils.lerp(lower(u), upper(u), v), 0.003), 10, 4, 0.004), 0xffffff, EYES, place(0, -EYE_Y, 0)))
    add(tube([-0.06, 0.2, 0.5, 0.8, 1.02, 1.28].map((u, k) => [...onFace(s * (0.021 + 0.054 * u), upper(Math.min(u, 1)) + (u > 1 ? 0.012 : 0.003), 0.006).toArray(), [0.002, 0.005, 0.007, 0.008, 0.007, 0.001][k], 0.004]), vec(0, 0, 1), 6, 12), ink, HEAD)
    add(tube([0, 0.5, 1].map((u, k) => [...onFace(s * (0.014 + 0.066 * u), 0.193 + 0.02 * u, 0.003).toArray(), [0.007, 0.006, 0.001][k], 0.004]), vec(0, 0, 1), 6, 6), hairDark, HEAD)
  }

  // Hair: a cap under the hat and a few bold locks
  add(cloth((u, v) => {
    const a = THREE.MathUtils.lerp(1.25, PI * 2 - 1.25, u)
    return vec(sn(a) * (0.128 + 0.012 * v), 0.33 - 0.27 * v, cs(a) * (0.136 + 0.01 * v))
  }, 18, 6, 0.02), hairDark, HEAD)
  const lock = (a: number, length: number, width: number, flare: number, curl = 0, top = 0.3) => {
    const at = (r: number, y: number, turn: number, w: number) => [sn(a + turn) * r * 0.96, y, cs(a + turn) * r, w, w * 0.42]
    add(tube([
      at(0.118, top, 0, width * 0.6), at(0.146, top - length * 0.28, curl * 0.2, width), at(0.15 + flare * 0.15, top - length * 0.6, curl * 0.6, width * 0.85),
      at(0.142 + flare * 0.5, top - length * 0.86, curl, width * 0.5), at(0.146 + flare, top - length, curl * 1.5, 0.002),
    ], vec(sn(a), 0, cs(a)), 8, 12), a > -1 && a < 1 ? hair : abs(sn(a * 5)) > 0.6 ? hair : hairDark, HEAD, undefined, (p) => smooth(0.12, -0.15, p.y) * 0.16)
  }
  lock(-0.78, 0.16, 0.04, 0.01, -0.35); lock(-0.3, 0.15, 0.036, 0.008, -0.3); lock(0.12, 0.17, 0.034, 0.008, -0.35); lock(0.55, 0.15, 0.04, 0.01, 0.35)
  lock(1.12, 0.36, 0.042, 0.02, -0.18); lock(-1.12, 0.32, 0.042, 0.02, 0.18)
  lock(1.6, 0.4, 0.05, 0.05); lock(-1.6, 0.38, 0.05, 0.055); lock(2.1, 0.42, 0.055, 0.075, 0.1); lock(-2.1, 0.44, 0.055, 0.07, -0.1)
  lock(2.65, 0.46, 0.058, 0.08, 0.1); lock(-2.6, 0.43, 0.058, 0.09, -0.1); lock(PI, 0.48, 0.06, 0.07)

  // Hat: wavy brim, crooked crown, a band and a bell on the tip
  const hat = place(0, 0.268, -0.012, -0.1, 0, 0.06)
  const BRIM = [[0.1, -0.012], [0.2, -0.014], [0.32, -0.014], [0.425, -0.008], [0.44, 0.002], [0.428, 0.012], [0.4, 0.013], [0.3, 0.013], [0.2, 0.02], [0.12, 0.03]]
  add(surface(40, BRIM.length - 1, (i, j) => {
    const a = (i / 40) * PI * 2, [r, y] = BRIM[j], k = (r / 0.44) ** 2
    const reach = 1 + 0.05 * sn(a * 2 + 0.6) * k
    return vec(sn(a) * r * reach, y + k * (-0.045 * cs(2 * a) + 0.02 * sn(a * 3 + 1)), cs(a) * r * reach)
  }, (i, j) => [i / 40, j, false]), (_, v) => v >= 3 && v <= 5 ? trim : v < 3 ? blend(coat, night, 0.55) : coat, HEAD, hat)
  add(tube([
    [0, -0.005, 0, 0.17], [0, 0.07, -0.002, 0.158], [0.004, 0.17, -0.008, 0.132], [0.016, 0.27, -0.03, 0.115], [0.036, 0.37, -0.075, 0.08],
    [0.03, 0.47, -0.14, 0.068], [-0.015, 0.54, -0.225, 0.042], [-0.06, 0.545, -0.31, 0.026], [-0.085, 0.5, -0.37, 0.006],
  ], vec(0, 0, 1), 20, 26), coat, HEAD, hat, (p) => smooth(0.25, 0.55, p.y) * 0.22)
  add(loft([[0.012, 0.168, 0.168], [0.016, 0.178, 0.178], [0.062, 0.17, 0.17], [0.066, 0.155, 0.155]], 28, 5), (_, v) => v < 0.25 || v > 0.75 ? trim : accent, HEAD, hat)
  add(new THREE.OctahedronGeometry(0.03, 0), trim, HEAD, hat.clone().multiply(place(-0.09, 0.47, -0.385)), 0.22)
  add(new THREE.TorusGeometry(0.03, 0.007, 6, 16), trim, HEAD, hat.clone().multiply(place(-0.1, 0.045, 0.148, 0, -0.6, 0)))
  gem(hat.clone().multiply(place(-0.1, 0.045, 0.152, 0, -0.6, 0)), 0.02, 0.026, HEAD)

  // Free hand: wrist at the origin, fingers up +y, palm facing +z
  add(tube([[0, -0.03, 0, 0.026, 0.02], [0, 0.02, 0, 0.034, 0.019], [0, 0.06, 0, 0.042, 0.017], [0, 0.092, 0, 0.034, 0.012]], vec(0, 0, 1), 10, 6), glove, HAND)
  const finger = (x: number, y: number, dx: number, length: number, r: number) => add(tube([
    [x, y, 0, r], [x + dx * 0.5, y + length * 0.5, -0.004, r * 0.95], [x + dx, y + length, 0.012, r * 0.55],
  ], vec(0, 0, 1), 6, 5), glove, HAND)
  finger(-0.03, 0.08, -0.016, 0.082, 0.0105); finger(-0.01, 0.086, -0.004, 0.092, 0.011); finger(0.011, 0.084, 0.01, 0.086, 0.0105); finger(0.03, 0.076, 0.026, 0.068, 0.0095)
  finger(-0.028, 0.02, -0.052, 0.056, 0.0125)

  // Staff: the grip is the origin. The gripping hand is part of it
  add(tube([[0, -0.9, 0, 0.012], [0.01, -0.5, 0.004, 0.015], [-0.008, -0.1, 0, 0.0165], [0.006, 0.35, -0.004, 0.016], [0, 0.7, 0, 0.0175], [0, 0.82, 0, 0.021]], vec(0, 0, 1), 8, 18), wood, STAFF)
  add(tube([[0, -0.93, 0, 0.004], [0, -0.9, 0, 0.018], [0, -0.84, 0, 0.022], [0, -0.82, 0, 0.012]], vec(0, 0, 1), 8, 6), trim, STAFF)
  add(tube([[0, 0.73, 0, 0.014], [0, 0.75, 0, 0.032], [0, 0.77, 0, 0.022], [0, 0.8, 0, 0.024], [0, 0.83, 0, 0.036], [0, 0.85, 0, 0.012]], vec(0, 0, 1), 10, 14), trim, STAFF)
  add(tube([[0, 0.08, 0, 0.018], [0, 0.1, 0, 0.022], [0, 0.18, 0, 0.022], [0, 0.2, 0, 0.018]], vec(0, 0, 1), 8, 4), accent, STAFF)
  const headTurn = place(0, CRYSTAL_Y, 0, 0, 0.6, 0)
  const moon = (reach: number, radius: number, size: number, lean: number) => tube(Array.from({ length: 9 }, (_, k) => {
    const a = (k / 4 - 1) * reach + lean
    return [0, -cs(a) * radius, sn(a) * radius, size * cs((k / 4 - 1) * 1.45), size * 0.5 * cs((k / 4 - 1) * 1.4)]
  }), vec(1, 0, 0), 8, 30)
  add(moon(2.55, 0.165, 0.036, 0.35), trim, STAFF, headTurn)
  add(tube([[0, -0.13, 0.11, 0.012], [0, -0.2, 0.14, 0.01], [0, -0.21, 0.2, 0.002]], vec(1, 0, 0), 6, 6), trim, STAFF, headTurn)
  add(tube([[0, -0.13, -0.11, 0.012], [0, -0.2, -0.14, 0.01], [0, -0.21, -0.2, 0.002]], vec(1, 0, 0), 6, 6), trim, STAFF, headTurn)
  add(tube([[0, 0.74, -0.02, 0.012, 0.006], [0, 0.66, -0.07, 0.024, 0.005], [0.01, 0.52, -0.1, 0.028, 0.004], [0, 0.4, -0.15, 0.03, 0.004]], vec(0, 0, 1), 6, 12), accent, STAFF, undefined, (p) => smooth(0.72, 0.4, p.y) * 0.4)
  add(tube([[-0.03, -0.045, -0.018, 0.018, 0.026], [-0.034, 0, -0.018, 0.02, 0.034], [-0.03, 0.045, -0.018, 0.016, 0.028]], vec(0, 0, 1), 8, 5), glove, STAFF)
  for (let k = 0; k < 4; k++) add(tube([[-0.034, 0, 0.004], [-0.018, 0, 0.03], [0.012, 0, 0.032], [0.031, 0, 0.012], [0.022, 0, -0.01]].map(([x, , z]) => [x, 0.036 - k * 0.0235, z, 0.0115]), vec(0, 1, 0), 6, 8), glove, STAFF)
  add(tube([[-0.03, 0.03, -0.03, 0.014], [0.002, 0.045, -0.034, 0.013], [0.028, 0.052, -0.014, 0.009]], vec(0, 1, 0), 6, 5), glove, STAFF)

  gem(place(0, 0, 0), 0.058, 0.13, CRYSTAL)
  for (let k = 0; k < 3; k++) gem(place(sn(k * 2.1) * 0.098, 0.05 - k * 0.045, cs(k * 2.1) * 0.098, 0.3), 0.012, 0.03, CRYSTAL)
  return { body: join(body), light: join(light) }
}

// ---- poses ----
// Everything in root space, metres and radians. Hands and feet are targets that the limbs reach for.
type Stance = {
  hips: number[]; pelvis: number[]; chest: number[]; head: number[]
  left: number[]; palm: number[]; grip: number[]; staff: number[]
  /** x, y, z of the ankle, then pitch and yaw. */
  feet: [number[], number[]]
  float?: number; slide?: number; lift?: number; eyes?: number
}
const flat = (s: Stance) => [s.hips, s.pelvis, s.chest, s.head, s.left, s.palm, s.grip, s.staff, s.feet[0], s.feet[1], s.float ?? 0, s.slide ?? 0, s.lift ?? 0, s.eyes ?? 1].flat()
const FLOAT = 34, SLIDE = 35, LIFT = 36, OPEN = 37, DRAG = 38, CHANNELS = 41
// The body leads; head, staff and cloth follow through.
const PACE = [1, 1, 1, 1, 1, 1, 0.9, 0.9, 0.9, 0.75, 0.75, 0.75, 1.1, 1.1, 1.1, 1, 1, 1, 0.95, 0.95, 0.95, 0.75, 0.75, 0.75, 1.4, 1.4, 1.4, 1.4, 1.4, 1.4, 1.4, 1.4, 1.4, 1.4, 0.7, 0.8, 0.8, 2.5]

const IDLE = flat({
  hips: [0, 0.955, 0], pelvis: [0, -0.3, 0.05], chest: [0.02, -0.2, -0.04], head: [0.02, 0, 0],
  left: [0.33, 0.93, 0.12], palm: [2.6, 0.9, 0], grip: [-0.34, 0.94, 0.2], staff: [0.06, 0, 0.08],
  feet: [[0.12, 0.1, 0.14, 0, 0.15], [-0.13, 0.1, -0.13, 0, -0.6]],
})
const CAST = flat({
  hips: [0, 1, -0.04], pelvis: [-0.08, -0.4, 0], chest: [-0.12, -0.45, 0], head: [0.04, 0, 0.03],
  left: [0.12, 1.42, 0.44], palm: [-0.1, 0, -0.08], grip: [-0.42, 1.2, 0.02], staff: [-0.22, 0, 0.32],
  feet: [[0.08, 0.13, 0.04, 0.5, 0.1], [-0.08, 0.24, -0.2, 0.95, -0.2]], float: 0.2, lift: 1,
})
const WINDUP = flat({
  hips: [0, 0.84, -0.16], pelvis: [-0.05, 0.25, 0], chest: [-0.12, 0.6, 0], head: [0.1, 0, 0],
  left: [0.3, 1.32, 0], palm: [-0.3, 0.3, 0], grip: [-0.3, 1.1, 0.36], staff: [0.3, 0, 0.2],
  feet: [[0.1, 0.16, 0.1, -0.2, 0], [-0.12, 0.1, -0.3, 0, -0.5]], lift: 0.4,
})
const STRIKE = flat({
  hips: [0, 0.74, 0.27], pelvis: [0.3, -0.75, 0], chest: [0.36, -1, 0], head: [0.05, 0, 0.04],
  left: [0.05, 1.31, 0.93], palm: [-0.05, 0, 0], grip: [-0.4, 1.02, -0.2], staff: [-0.95, 0, 0.25],
  feet: [[0.07, 0.1, 0.62, 0, 0], [-0.12, 0.17, -0.34, 0.75, -0.4]], lift: 0.35,
})
const WARD = flat({
  hips: [0, 0.77, -0.08], pelvis: [0.12, -0.4, 0], chest: [0.2, -0.35, 0], head: [0.06, 0, 0],
  left: [0.2, 1.4, 0.4], palm: [-0.1, 0, -0.15], grip: [-0.16, 1.16, 0.38], staff: [0.35, 0, -0.95],
  feet: [[0.2, 0.1, 0.26, 0, 0.2], [-0.2, 0.1, -0.32, 0, -0.7]],
})
const HIT = flat({
  hips: [0, 0.86, -0.06], pelvis: [-0.3, 0.1, 0.1], chest: [-0.5, 0.25, 0.12], head: [-0.4, 0.1, 0.1],
  left: [0.42, 1.3, 0.34], palm: [0.6, -0.4, -0.6], grip: [-0.46, 1.16, 0.26], staff: [0.5, 0, 0.45],
  feet: [[0.12, 0.13, 0.3, -0.35, 0.1], [-0.15, 0.1, -0.16, 0, -0.5]], slide: 0.5, lift: 0.3, eyes: 0.25,
})
const DEFEAT = flat({
  hips: [0, 0.5, -0.06], pelvis: [0.15, -0.1, 0], chest: [0.55, -0.1, 0.06], head: [0.75, 0, 0.1],
  left: [0.17, 0.56, 0.3], palm: [2.2, 0.6, 0], grip: [-0.17, 0.87, 0.3], staff: [-0.3, 0, -0.06],
  feet: [[0.12, 0.1, 0.26, 0, 0.1], [-0.1, 0.1, -0.42, 1.25, 0]], eyes: 0.3,
})

/** Seconds after the pose began, target, spring frequency in Hz, damping ratio. */
type Beat = [number, number[], number, number]
const MOVES: Record<Pose, Beat[]> = {
  idle: [[0, IDLE, 1.9, 0.75]],
  cast: [[0, CAST, 2.4, 0.6]],
  strike: [[0, WINDUP, 9, 0.9], [0.05, STRIKE, 5, 0.52]],
  ward: [[0, WARD, 4.2, 0.6]],
  hit: [[0, HIT, 6.5, 0.55], [0.4, IDLE, 1.5, 0.8]],
  defeat: [[0, HIT, 5, 0.6], [0.16, DEFEAT, 1.7, 0.72]],
}

const PALETTES: Record<'player' | 'rival', MagePalette> = {
  player: { coat: 0x2b2f6b, trim: 0xe8b04a, accent: 0xd1452f, glow: 0xffa040 },
  rival: { coat: 0x5b1f3a, trim: 0xbfd0e8, accent: 0x1f7d86, glow: 0x54e0ff },
}

export async function createMage(who: 'player' | 'rival'): Promise<Mage> {
  const palette = PALETTES[who]
  const root = new THREE.Group(), rig = new THREE.Group()
  root.add(rig)
  const bones = Array.from({ length: BONES }, () => new THREE.Bone())
  rig.add(...bones)
  const skeleton = new THREE.Skeleton(bones, restPose.map((m) => m.clone().invert()))
  const hand = new THREE.Object3D(), chest = new THREE.Object3D()
  chest.position.set(0, 0.17, 0.1)
  bones[CHEST].add(chest)
  rig.add(hand)

  const { body, light } = sculpt(palette)
  const time = uniform(0), drag = uniform(vec()), lift = uniform(0)
  const material = toonMaterial()
  const sway = attribute<'float'>('sway', 'float'), g = positionGeometry
  const phase = time.mul(3.4).add(g.z.mul(5)).add(g.y.mul(4)).add(g.x.mul(3))
  const wind = vec3(sin(phase).mul(0.11), cos(phase.mul(0.8).add(1)).mul(0.08), sin(phase.mul(0.6)).mul(0.07))
  const billow = vec3(g.x.mul(1.1), 0.32, g.z.mul(0.8)).mul(lift)
  const moved = positionLocal.add(wind.add(drag).add(billow).mul(sway))
  material.positionNode = vec3(moved.x, max(moved.y, 0.012), moved.z) // cloth rests on the floor when he kneels
  const glow = glowMaterial(palette.glow, 3)
  glow.vertexColors = true
  for (const mesh of [new THREE.SkinnedMesh(body, material), new THREE.SkinnedMesh(light, glow)]) {
    mesh.bind(skeleton, new THREE.Matrix4())
    mesh.boundingSphere = new THREE.Sphere(vec(0, 1.2, 0), 2)
    mesh.castShadow = true
    root.add(mesh)
  }

  const now = Float64Array.from([...IDLE, 0, 0, 0]), speed = new Float64Array(CHANNELS), goal = new Float64Array(CHANNELS)
  const seed = palette.glow % 7 // so two mages never breathe in step
  let move = MOVES.idle, age = 0, beat = 0

  const euler = new THREE.Euler(), from = vec(), to = vec(), bend = vec(), joint = vec(), before = vec(), offset = vec()
  const turn = (bone: number, c: number) => bones[bone].quaternion.setFromEuler(euler.set(now[c], now[c + 1], now[c + 2]))
  /** Hang a bone from a point on another. */
  const hang = (bone: number, parent: number, x: number, y: number, z: number) =>
    bones[bone].position.set(x, y, z).applyQuaternion(bones[parent].quaternion).add(bones[parent].position)
  /** Two-bone reach from `from` to `to`. Pulls `to` in when it is out of range. */
  const reach = (first: number, second: number, a: number, b: number) => {
    joint.subVectors(to, from)
    const span = Math.min(Math.max(joint.length(), abs(a - b) + 0.02), a + b - 0.002)
    joint.normalize()
    to.copy(from).addScaledVector(joint, span)
    bend.addScaledVector(joint, -bend.dot(joint)).normalize()
    const lean = (a * a + span * span - b * b) / (2 * a * span)
    joint.multiplyScalar(a * lean).addScaledVector(bend, a * Math.sqrt(Math.max(0, 1 - lean * lean))).add(from)
    aim(bones[first].quaternion, offset.subVectors(joint, from), bend)
    aim(bones[second].quaternion, offset.subVectors(to, joint), bend)
    bones[first].position.copy(from)
    bones[second].position.copy(joint)
  }

  function update() {
    const dt = clock.dt, t = clock.time + seed
    age += dt
    while (beat + 1 < move.length && age >= move[beat + 1][0]) beat++
    const [, target, rate, damping] = move[beat]
    for (let i = 0; i < DRAG; i++) goal[i] = target[i]

    // Life on top of the pose: breath, weight shift, small glances, blinks
    const breath = sn(t * 1.9), shift = sn(t * 0.75), calm = target === IDLE ? 1 : 0.3
    goal[0] += shift * 0.022 * calm
    goal[1] += breath * 0.007 - abs(shift) * 0.008 * calm
    goal[5] += shift * 0.035 * calm
    goal[6] -= breath * 0.025
    goal[8] -= shift * 0.04 * calm
    goal[9] += sn(t * 0.9 + 1) * 0.03
    goal[10] += sn(t * 0.43) * 0.1 * calm
    goal[11] += sn(t * 0.6) * 0.04
    goal[13] += breath * 0.012
    goal[14] += shift * 0.02
    goal[21] += sn(t * 1.1) * 0.02
    goal[23] += shift * 0.025
    goal[FLOAT] += target === CAST ? sn(t * 2.1) * 0.035 : 0
    if (t % 3.9 < 0.11) goal[OPEN] = 0.05
    for (let k = 0; k < 3; k++) goal[DRAG + k] = 0

    if (dt > 0) for (let i = 0; i < CHANNELS; i++) {
      const cloth = i >= DRAG, z = cloth ? 0.28 : damping, w = PI * 2 * (cloth ? 1.5 : rate * PACE[i]), wd = w * Math.sqrt(1 - z * z)
      const e = Math.exp(-z * w * dt), c = cs(wd * dt), s = sn(wd * dt), d = now[i] - goal[i], v = speed[i]
      now[i] = goal[i] + e * (d * c + ((v + z * w * d) / wd) * s)
      speed[i] = e * (v * c - ((z * w * v + w * w * d) / wd) * s)
    }

    rig.position.set(0, now[FLOAT], -now[SLIDE])
    before.copy(bones[CHEST].position)
    bones[HIPS].position.set(now[0], now[1], now[2])
    turn(HIPS, 3)
    turn(CHEST, 6)
    turn(HEAD, 9)
    hang(CHEST, HIPS, 0, CHEST_Y - HIPS_Y, 0)
    hang(HEAD, CHEST, 0, HEAD_Y - CHEST_Y, 0)
    hang(EYES, HEAD, 0, EYE_Y, 0)
    bones[EYES].quaternion.copy(bones[HEAD].quaternion)
    bones[EYES].scale.y = Math.max(0.05, now[OPEN])

    turn(HAND, 15)
    turn(STAFF, 21)
    bones[STAFF].position.set(now[18], now[19], now[20])
    for (let i = 0; i < 2; i++) {
      from.copy(SHOULDER[i]).applyQuaternion(bones[CHEST].quaternion).add(bones[CHEST].position)
      if (i === 0) to.set(now[12], now[13], now[14])
      else to.copy(offset.set(-0.035, 0, -0.055)).applyQuaternion(bones[STAFF].quaternion).add(bones[STAFF].position)
      joint.copy(to)
      bend.set(SIDES[i] * 0.55, -0.65, -0.6)
      reach(ARM + i, FOREARM + i, UPPER_ARM, LOWER_ARM)
      if (i === 0) bones[HAND].position.copy(to)
      else bones[STAFF].position.add(to.sub(joint.set(-0.035, 0, -0.055).applyQuaternion(bones[STAFF].quaternion).add(bones[STAFF].position)))

      const f = 24 + i * 5
      from.copy(HIP_JOINT[i]).applyQuaternion(bones[HIPS].quaternion).add(bones[HIPS].position)
      to.set(now[f], now[f + 1], now[f + 2])
      bend.set(sn(now[f + 4]) * 0.6, 0, 1)
      reach(THIGH + i, SHIN + i, THIGH_LENGTH, SHIN_LENGTH)
      bones[FOOT + i].position.copy(to)
      bones[FOOT + i].quaternion.setFromEuler(euler.set(now[f + 3], now[f + 4], 0))
    }
    bones[CRYSTAL].position.set(0, CRYSTAL_Y + 0.012 * sn(t * 2.3), 0).applyQuaternion(bones[STAFF].quaternion).add(bones[STAFF].position)
    bones[CRYSTAL].quaternion.setFromEuler(euler.set(0, t * 1.2, 0)).premultiply(bones[STAFF].quaternion)

    hand.position.set(0, 0.07, 0).applyQuaternion(bones[HAND].quaternion).add(bones[HAND].position)
    hand.position.z += 0.45

    // Cloth trails behind the chest's movement
    if (dt > 0) {
      speed[DRAG] -= (bones[CHEST].position.x - before.x) * 9
      speed[DRAG + 1] -= (bones[CHEST].position.y - before.y + speed[FLOAT] * dt) * 9
      speed[DRAG + 2] -= (bones[CHEST].position.z - before.z - speed[SLIDE] * dt) * 9
    }
    drag.value.set(now[DRAG], now[DRAG + 1], now[DRAG + 2])
    lift.value = now[LIFT]
    time.value = t
  }
  update()

  return {
    root, hand, chest,
    pose(name) { move = MOVES[name]; age = 0; beat = 0 },
    update,
  }
}
