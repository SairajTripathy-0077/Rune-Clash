// A battle mage: modelled in Blender (art/cast/), animated in code. One skeleton drives two meshes: the cel-shaded body and everything that glows.
import * as THREE from 'three/webgpu'
import { attribute, cos, max, positionGeometry, positionLocal, sin, uniform, vec3 } from 'three/tsl'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { Mage, Pose } from '../types.ts'
import { clock } from './clock.ts'
import { toonMaterial } from './toon.ts'

const { PI, sin: sn, cos: cs, abs } = Math
const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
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

const REST: Stance = {
  hips: [0, 0.955, 0], pelvis: [0, -0.3, 0.05], chest: [0.02, -0.2, -0.04], head: [0.02, 0, 0],
  left: [0.33, 0.93, 0.12], palm: [2.6, 0.9, 0], grip: [-0.34, 0.94, 0.2], staff: [0.06, 0, 0.08],
  feet: [[0.12, 0.1, 0.14, 0, 0.15], [-0.13, 0.1, -0.13, 0, -0.6]],
}
const IDLE = flat(REST)
const CAST = flat({
  hips: [0, 1, -0.04], pelvis: [-0.08, -0.4, 0], chest: [-0.12, -0.45, 0], head: [0.04, 0, 0.03],
  left: [0.34, 1.3, 0.4], palm: [-0.1, 0, -0.08], grip: [-0.42, 1.2, 0.02], staff: [-0.22, 0, 0.32],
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
  left: [0.3, 1.22, 0.4], palm: [-0.1, 0, -0.15], grip: [-0.16, 1.02, 0.38], staff: [0.3, 0, -1.12],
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

/** idle: where this mage's resting stance differs from the usual one. */
type Show = { glow: number; scale?: number; idle?: Partial<Stance> }

async function load(id: string) {
  const { scene } = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/${id}.glb`)
  const body = scene.getObjectByName('body') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  const light = scene.getObjectByName('light') as THREE.Mesh
  return { body: body.geometry, light: light.geometry, map: body.material.map, show: scene.userData as Show }
}

/** id: a file of public/models. */
export async function createMage(id: string): Promise<Mage> {
  const model = await load(id)
  const root = new THREE.Group(), rig = new THREE.Group()
  root.add(rig)
  const bones = Array.from({ length: BONES }, () => new THREE.Bone())
  rig.add(...bones)
  const skeleton = new THREE.Skeleton(bones, restPose.map((m) => m.clone().invert()))
  const hand = new THREE.Object3D(), chest = new THREE.Object3D()
  chest.position.set(0, 0.17, 0.1)
  bones[CHEST].add(chest)
  rig.add(hand)

  const time = uniform(0), drag = uniform(vec()), lift = uniform(0)
  const material = toonMaterial()
  material.map = model.map
  const sway = attribute<'float'>('_sway', 'float'), g = positionGeometry
  const phase = time.mul(3.4).add(g.z.mul(5)).add(g.y.mul(4)).add(g.x.mul(3))
  const wind = vec3(sin(phase).mul(0.11), cos(phase.mul(0.8).add(1)).mul(0.08), sin(phase.mul(0.6)).mul(0.07))
  const billow = vec3(g.x.mul(1.1), 0.32, g.z.mul(0.8)).mul(lift)
  const moved = positionLocal.add(wind.add(drag).add(billow).mul(sway))
  material.positionNode = vec3(moved.x, max(moved.y, 0.012), moved.z) // cloth rests on the floor when he kneels
  const tint = uniform(new THREE.Color())
  const glow = new THREE.MeshBasicNodeMaterial({ vertexColors: true })
  glow.colorNode = tint.mul(3) // brighter than white, for the glow pass
  const body = new THREE.SkinnedMesh(model.body, material), light = new THREE.SkinnedMesh(model.light, glow)
  for (const mesh of [body, light]) {
    mesh.bind(skeleton, new THREE.Matrix4())
    mesh.boundingSphere = new THREE.Sphere(vec(0, 1.2, 0), 2)
    mesh.castShadow = true
    root.add(mesh)
  }

  const now = Float64Array.from([...IDLE, 0, 0, 0]), speed = new Float64Array(CHANNELS), goal = new Float64Array(CHANNELS)
  let worn = id, idle = IDLE, seed = 0
  function present({ glow, scale = 1, idle: stance }: Show) {
    tint.value.set(glow)
    rig.scale.setScalar(scale)
    idle = flat({ ...REST, ...stance })
    seed = glow % 7 // so two mages never breathe in step
  }
  present(model.show)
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
    const aims = target === IDLE ? idle : target
    for (let i = 0; i < DRAG; i++) goal[i] = aims[i]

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
    // New clothes on the same body, so its materials and everything attached to it stay as they are.
    async wear(id) {
      if (id === worn) return
      worn = id
      const next = await load(id)
      if (id !== worn) return
      for (const old of [body.geometry, light.geometry, material.map]) old?.dispose()
      body.geometry = next.body
      light.geometry = next.light
      material.map = next.map
      present(next.show)
    },
    update,
  }
}
