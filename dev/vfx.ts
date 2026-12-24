// Fireball test bench. ?tier=perfect&loop plays it over and over; otherwise drive it with the vfxTest functions below.
import * as THREE from 'three/webgpu'
import { harness } from './harness.ts'
import { clock, tick } from '../src/scene/clock.ts'
import { part, toonMaterial } from '../src/scene/toon.ts'
import { createVfx } from '../src/scene/vfx.ts'
import type { Charge, Stage } from '../src/types.ts'
import type { Tier } from '../src/rules/rune.ts'

const q = new URLSearchParams(location.search)
const VIEWS = {
  wide: { eye: [0, 2.6, 10.5], look: [0, 1.2, 0] },
  cast: { eye: [-6.6, 2.1, 1.9], look: [1, 1.2, -0.4] },
  impact: { eye: [0.4, 1.9, 4.6], look: [3.6, 1.2, 0] },
}
const h = await harness({ ...VIEWS.wide, fov: 38 })
const add = (g: THREE.BufferGeometry, hex: number, flat: boolean, x: number, y: number) => {
  const mesh = new THREE.Mesh(part(g, hex), toonMaterial({ flat }))
  mesh.position.set(x, y, 0)
  mesh.castShadow = mesh.receiveShadow = true
  h.scene.add(mesh)
}
add(new THREE.CylinderGeometry(7, 7, 0.3, 48), 0x5b587f, true, 0, -0.15)
add(new THREE.CapsuleGeometry(0.28, 1.1, 8, 20), 0x3b4a86, false, -4, 0.85)
add(new THREE.CapsuleGeometry(0.28, 1.1, 8, 20), 0x7a3550, false, 4, 0.85)
const hand = new THREE.Object3D(), chest = new THREE.Object3D()
hand.position.set(-3.35, 1.4, 0.15)
chest.position.set(4, 1.25, 0)
h.scene.add(hand, chest)

const calls: string[] = []
const stage = {
  scene: h.scene, camera: h.camera, renderer: h.renderer, spellLight: h.spellLight,
  shot() {}, floorGlow() {}, render() {},
  track: (o: unknown) => calls.push(o ? 'track' : 'untrack'),
  shake: (t: number) => calls.push('shake ' + t),
} as unknown as Stage
const vfx = createVfx(stage)

const view = (name: keyof typeof VIEWS) => {
  h.camera.position.fromArray(VIEWS[name].eye)
  h.camera.lookAt(new THREE.Vector3().fromArray(VIEWS[name].look))
  h.camera.updateMatrixWorld()
}
let charge: Charge
/** Advance exactly this many scaled seconds, then hold still. */
const step = (seconds: number) => {
  clock.scale = 1
  for (const end = clock.time + seconds - 1e-6; clock.time < end;) {
    tick(1 / 60)
    vfx.update()
  }
  clock.scale = 0
}
Object.assign(window, {
  vfxTest: {
    view, calls,
    begin(amount: number) {
      charge = vfx.charge(hand)
      step(0.3)
      for (let a = 1; a <= Math.round(amount * 3); a++) { charge.grow(a / 3); step(0.35) }
    },
    grow: (a: number) => charge.grow(a),
    cancel: () => charge.cancel(),
    launch(tier: Tier) { calls.length = 0; void vfx.fireball(charge, chest, tier).then(() => calls.push('contact')) },
    step,
  },
})
if (q.has('loop')) {
  let last = -9
  h.start(() => {
    if (clock.time - last > 4) {
      last = clock.time
      const c = vfx.charge(hand)
      for (const i of [1, 2, 3]) setTimeout(() => c.grow(i / 3), i * 400)
      setTimeout(() => void vfx.fireball(c, chest, (q.get('tier') ?? 'steady') as Tier), 1700)
    }
    vfx.update()
  })
} else {
  h.start(() => { if (clock.scale) vfx.update() })
}
