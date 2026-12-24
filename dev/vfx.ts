// Strike test bench. ?spell=meteor&tier=perfect&loop plays it over and over; otherwise drive it with vfxTest below.
import * as THREE from 'three/webgpu'
import { harness } from './harness.ts'
import { clock, tick } from '../src/scene/clock.ts'
import { part, toonMaterial } from '../src/scene/toon.ts'
import { createVfx } from '../src/scene/vfx.ts'
import { SPELLS, type Element } from '../src/rules/spells.ts'
import type { Charge, Stage } from '../src/types.ts'
import type { Tier } from '../src/rules/rune.ts'

// Others save files while this page is being photographed: don't let that reload it.
import.meta.hot?.on('vite:beforeFullReload', (payload) => { payload.path = '/none.html' })

const q = new URLSearchParams(location.search)
const VIEWS = {
  wide: { eye: [0, 2.6, 10.5], look: [0, 1.2, 0] },
  clash: { eye: [0, 1.3, 9.5], look: [0, 2.1, 0] },
  cast: { eye: [-6.9, 2.3, 2.6], look: [1.2, 1.65, -0.4] },
  impact: { eye: [1.5, 0.85, 4.6], look: [3.1, 1.75, 0] },
}
const h = await harness({ ...VIEWS.wide, fov: 46 })
const add = (g: THREE.BufferGeometry, hex: number, flat: boolean, x: number, y: number) => {
  const mesh = new THREE.Mesh(part(g, hex), toonMaterial({ flat }))
  mesh.position.set(x, y, 0)
  mesh.castShadow = mesh.receiveShadow = true
  h.scene.add(mesh)
}
add(new THREE.CylinderGeometry(7, 7, 0.3, 48), 0x5b587f, true, 0, -0.15)
add(new THREE.CapsuleGeometry(0.28, 1.1, 8, 20), 0x3b4a86, false, -4, 0.85)
add(new THREE.CapsuleGeometry(0.28, 1.1, 8, 20), 0x7a3550, false, 4, 0.85)
const spot = (x: number, y: number, z = 0) => {
  const o = new THREE.Object3D()
  o.position.set(x, y, z)
  h.scene.add(o)
  return o
}
const hands = [spot(-3.35, 1.5, 0.15), spot(3.35, 1.5, -0.15)], chests = [spot(-4, 1.3), spot(4, 1.3)], middle = spot(0, 1.5)

const calls: string[] = []
const stage = {
  scene: h.scene, camera: h.camera, renderer: h.renderer, spellLight: h.spellLight,
  shot() {}, render() {},
  lightUp(at: THREE.Vector3, color: THREE.Color, intensity: number) {
    if (intensity < h.spellLight.intensity) return
    h.spellLight.position.copy(at)
    h.spellLight.color.copy(color)
    h.spellLight.intensity = intensity
  },
  track: (o: unknown) => calls.push(o ? 'track' : 'untrack'),
  shake: (t: number) => calls.push('shake ' + t),
} as unknown as Stage
const vfx = createVfx(stage)

const view = (name: keyof typeof VIEWS) => {
  h.camera.position.fromArray(VIEWS[name].eye)
  h.camera.lookAt(new THREE.Vector3().fromArray(VIEWS[name].look))
  h.camera.updateMatrixWorld()
}
const charges: Charge[] = []
const spellOf = (id: string) => SPELLS.find((s) => s.id === id)!
/** Advance exactly this many scaled seconds, then hold still. */
const step = (seconds: number) => {
  clock.scale = 1
  for (const end = clock.time + seconds - 1e-6; clock.time < end;) {
    h.spellLight.intensity *= 0.9
    tick(1 / 60)
    vfx.update()
  }
  clock.scale = 0
}
Object.assign(window, {
  vfxTest: {
    view, calls,
    begin(side: number, weave: Element[] | null, amount = 1) {
      charges[side] = vfx.charge(hands[side], weave)
      charges[side].grow(amount)
    },
    charges, step,
    launch(id: string, tier: Tier, side = 0, meet = false) {
      calls.length = 0
      void vfx.strike(charges[side], spellOf(id), meet ? middle : chests[1 - side], tier).then(() => calls.push('contact'))
    },
    onward(id: string, tier: Tier, side = 0) { void vfx.strike(middle, spellOf(id), chests[1 - side], tier) },
  },
})
if (q.has('loop')) {
  let last = -9
  h.start(() => {
    if (clock.time - last > 4) {
      last = clock.time
      const spell = spellOf(q.get('spell') ?? 'fireball')
      const c = vfx.charge(hands[0], spell.weave)
      for (const i of [1, 2, 3]) setTimeout(() => c.grow(i / 3), i * 400)
      setTimeout(() => void vfx.strike(c, spell, chests[1], (q.get('tier') ?? 'steady') as Tier), 1700)
    }
    h.spellLight.intensity *= 0.9
    vfx.update()
  })
} else {
  h.start(() => { if (clock.scale) vfx.update() })
}
