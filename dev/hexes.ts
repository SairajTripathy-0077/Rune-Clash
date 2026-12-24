// Hex test bench, frozen between steps. hexTest.cast(id, tier, onPlayer), .step(seconds), .burst(), .view(name).
import * as THREE from 'three/webgpu'
import { harness } from './harness.ts'
import { RATE, SPELLS } from '../src/rules/spells.ts'
import type { Tier } from '../src/rules/rune.ts'
import { clock, tick } from '../src/scene/clock.ts'
import { createArena } from '../src/scene/arena.ts'
import { createSky } from '../src/scene/sky.ts'
import { createHexes } from '../src/scene/hexes.ts'
import { createMage } from '../src/scene/mage.ts'
import { createParticles } from '../src/scene/particles.ts'
import { part, toonMaterial } from '../src/scene/toon.ts'
import type { Bolt, Stage } from '../src/types.ts'

const VIEWS = {
  fight: [-6.9, 2.3, 2.6, 1.2, 1.65, -0.4],
  clash: [0, 1.3, 9.5, 0, 2.1, 0],
  impact: [1.5, 0.85, 4.6, 3.1, 1.75, 0],
  hurt: [-1.6, 0.85, 4.4, -3.2, 1.75, 0],
}
// ?arena stands on the real ruin instead of a plain floor.
const real = new URLSearchParams(location.search).has('arena')
const h = await harness({ fov: 40 })
const floor = new THREE.Mesh(part(new THREE.CylinderGeometry(9, 9, 0.3, 48), 0x5b587f), toonMaterial({ flat: true }))
floor.position.y = -0.15
floor.receiveShadow = true
if (real) h.scene.add(createSky(), createArena().root)
else h.scene.add(floor)
// Where a raised ward would stand.
for (const x of real ? [] : [-2.8, 2.8]) {
  const post = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.012, 4, 40), new THREE.MeshBasicMaterial({ color: 0x5566aa }))
  post.position.set(x, 1.1, 0)
  post.rotation.y = Math.PI / 2
  h.scene.add(post)
}
const mages = await Promise.all([createMage('player'), createMage('rival')])
mages.forEach((m, i) => {
  m.root.position.x = i ? 4 : -4
  m.root.rotation.y = i ? -Math.PI / 2 : Math.PI / 2
  h.scene.add(m.root)
})

const log: string[] = []
let bolt: Bolt
let brightest = 0
const stage = {
  scene: h.scene, camera: h.camera, renderer: h.renderer,
  shake: (t: number) => log.push(`shake ${t}`),
  lightUp(at: THREE.Vector3, color: THREE.Color, intensity: number) {
    if (intensity <= brightest) return
    brightest = intensity
    h.spellLight.position.copy(at)
    h.spellLight.color.copy(color)
  },
} as unknown as Stage
const particles = createParticles()
h.scene.add(particles.object)
const hexes = createHexes(stage, particles)

const update = () => {
  mages.forEach((m) => m.update())
  hexes.update()
  particles.update(h.camera)
  h.spellLight.intensity = brightest
  brightest = 0
}
const view = (name: keyof typeof VIEWS) => {
  const [x, y, z, ...look] = VIEWS[name]
  h.camera.position.set(x, y, z)
  h.camera.lookAt(...look as [number, number, number])
  h.camera.updateMatrixWorld()
}
view('fight')
Object.assign(window, {
  hexTest: {
    view, log,
    cast(id: string, tier: Tier = 'steady', onPlayer = false) {
      const spell = SPELLS.find((s) => s.id === id)!
      bolt = hexes.launch(spell, mages[onPlayer ? 0 : 1].chest, tier, spell.flight / RATE)
    },
    burst: () => bolt.burst(),
    /** Advance this many seconds, then hold still. */
    step(seconds: number) {
      clock.scale = 1
      for (let n = Math.round(seconds * 60); n > 0; n--) {
        tick(1 / 60)
        update()
      }
      clock.scale = 0
      return particles.object.count
    },
    visible: () => { let n = 0; h.scene.traverseVisible((o) => { if (o instanceof THREE.Mesh) n++ }); return n },
  },
})
h.start(() => { if (clock.scale) update() })
setTimeout(() => { clock.scale = 0 }, 1200)
