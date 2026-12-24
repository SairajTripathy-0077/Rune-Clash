// Ward test bench. raise('stone-wall', 'steady') puts one on each mage; step(s) advances, then time stands still.
import * as THREE from 'three/webgpu'
import { harness } from './harness.ts'
import { createArena } from '../src/scene/arena.ts'
import { clock, tick } from '../src/scene/clock.ts'
import { createMage } from '../src/scene/mage.ts'
import { createParticles } from '../src/scene/particles.ts'
import { createSky } from '../src/scene/sky.ts'
import { part, toonMaterial } from '../src/scene/toon.ts'
import { createGuards } from '../src/scene/guard.ts'
import { createWards } from '../src/scene/wards.ts'
import { SPELLS } from '../src/rules/spells.ts'
import type { Tier } from '../src/rules/rune.ts'
import type { Guard, Stage, Ward } from '../src/types.ts'

// Camera, look-at and field of view, as in stage.ts.
const VIEWS = {
  clash: [0, 1.3, 9.5, 0, 2.1, 0, 46],
  cast: [-6.9, 2.3, 2.6, 1.2, 1.65, -0.4, 40],
  impact: [1.5, 0.85, 4.6, 3.1, 1.75, 0, 46],
  hurt: [-1.6, 0.85, 4.4, -3.2, 1.75, 0, 46],
  front: [0.6, 1.7, 1.2, -3.4, 1.5, 0, 46],
}
const h = await harness({ background: 0x2a2560 })
// ?arena shows the real scenery, which is slow on a busy computer.
const arena = new URLSearchParams(location.search).has('arena') ? createArena() : null
if (arena) h.scene.add(createSky(), arena.root)
else {
  const floor = new THREE.Mesh(part(new THREE.CylinderGeometry(7, 7, 0.3, 48), 0x5b587f), toonMaterial({ flat: true }))
  floor.position.y = -0.15
  floor.receiveShadow = true
  h.scene.add(floor)
}

const mages = await Promise.all([createMage('player'), createMage('rival')])
mages.forEach((mage, i) => {
  mage.root.position.x = i ? 4 : -4
  mage.root.rotation.y = i ? -Math.PI / 2 : Math.PI / 2
  h.scene.add(mage.root)
})
let lit = 0
const stage = {
  scene: h.scene, camera: h.camera, renderer: h.renderer,
  lightUp(at: THREE.Vector3, color: THREE.Color, intensity: number) {
    if (intensity < lit) return
    h.spellLight.position.copy(at)
    h.spellLight.color.copy(color)
    h.spellLight.intensity = lit = intensity
  },
} as unknown as Stage
const particles = createParticles()
h.scene.add(particles.object)
const wards = createWards(stage, particles), shields = createGuards(stage, particles)
const guards = mages.map((mage) => shields.guard(mage))
const update = () => {
  lit = h.spellLight.intensity = 0
  mages.forEach((mage) => mage.update())
  arena?.update()
  wards.update()
  shields.update()
  particles.update(h.camera)
}
const view = (name: keyof typeof VIEWS) => {
  const [x, y, z, a, b, c, fov] = VIEWS[name]
  h.camera.position.set(x, y, z)
  h.camera.lookAt(a, b, c)
  h.camera.fov = fov
  h.camera.updateProjectionMatrix()
  h.camera.updateMatrixWorld()
}
view('cast')
let up: Ward[] = []
const step = (seconds: number) => {
  clock.scale = 1
  for (let n = Math.round(seconds * 60); n > 0; n--) { tick(1 / 60); update() }
  clock.scale = 0
}
const raise = (left: string, tier: Tier = 'steady', right = left, tier2 = tier) => {
  up = [[left, tier], [right, tier2]].map(([id, t], i) => {
    mages[i].pose('ward')
    return wards.ward(mages[i], SPELLS.find((s) => s.id === id)!, t as Tier)
  })
}
const all = (action: (ward: Ward) => void) => up.forEach(action)
const both = (action: (guard: Guard) => void) => guards.forEach(action)
// A stand-in for a strike on its way to the player, to judge what the pane hides.
const bolt = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 2), new THREE.MeshBasicMaterial({ color: 0xff7a26 }))
bolt.visible = false
h.scene.add(bolt)
Object.assign(window, {
  view, step, raise, all, both,
  bolt(x: number) { bolt.visible = true; bolt.position.set(x, 1.3, 0) },
  /** Triangles per ward mesh. */
  sizes: () => h.scene.children.filter((o) => o.children.length === 4).map((o) => o.children.map((m) => (m instanceof THREE.Mesh ? (m.geometry.index ?? m.geometry.attributes.position).count / 3 : 0))),
  /** Resolves once what is on screen is up to date. */
  drawn: async () => { for (const end = frames + 3; frames < end;) await new Promise((r) => setTimeout(r, 30)) },
  draws: () => ({ draws: h.renderer.info.render.drawCalls, triangles: h.renderer.info.render.triangles }),
})
let frames = 0
h.start(() => { frames++; if (clock.scale) update() })
