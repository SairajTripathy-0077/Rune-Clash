// Hex test bench, frozen between steps. hexTest.cast(id, tier, onPlayer), hexTest.step(seconds), hexTest.view(name).
import * as THREE from 'three/webgpu'
import { harness } from './harness.ts'
import { SPELLS } from '../src/rules/spells.ts'
import type { Tier } from '../src/rules/rune.ts'
import { clock, tick } from '../src/scene/clock.ts'
import { createHexes } from '../src/scene/hexes.ts'
import { createMage } from '../src/scene/mage.ts'
import { createParticles } from '../src/scene/particles.ts'
import { part, toonMaterial } from '../src/scene/toon.ts'
import type { Stage } from '../src/types.ts'

const VIEWS = {
  clash: [0, 1.3, 9.5, 0, 2.1, 0],
  impact: [1.5, 0.85, 4.6, 3.1, 1.75, 0],
  hurt: [-1.6, 0.85, 4.4, -3.2, 1.75, 0],
}
const h = await harness({ fov: 46 })
const floor = new THREE.Mesh(part(new THREE.CylinderGeometry(9, 9, 0.3, 48), 0x5b587f), toonMaterial({ flat: true }))
floor.position.y = -0.15
floor.receiveShadow = true
h.scene.add(floor)
// Where a raised ward would stand.
for (const x of [-2.8, 2.8]) {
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
view('clash')
Object.assign(window, {
  hexTest: {
    view, log,
    cast(id: string, tier: Tier = 'steady', onPlayer = false) {
      const spell = SPELLS.find((s) => s.id === id)!
      const start = clock.time
      void hexes.hex(null as never, spell, mages[onPlayer ? 0 : 1], tier).then(() => log.push(`${id} held after ${(clock.time - start).toFixed(2)}`))
    },
    /** Advance this many seconds, then hold still. */
    async step(seconds: number) {
      clock.scale = 1
      for (let n = Math.round(seconds * 60); n > 0; n--) {
        tick(1 / 60)
        update()
        await null // promises settle between frames, as they do in the game
        await null
        await null
      }
      clock.scale = 0
      return particles.object.count
    },
    visible: () => { let n = 0; h.scene.traverseVisible((o) => { if (o instanceof THREE.Mesh) n++ }); return n },
  },
})
h.start(() => { if (clock.scale) update() })
setTimeout(() => { clock.scale = 0 }, 1200)
