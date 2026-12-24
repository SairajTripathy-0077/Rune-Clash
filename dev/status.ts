// Cue and affliction test bench, driven from shot steps: t.view, t.cue, t.afflict, t.step.
import * as THREE from 'three/webgpu'
import { harness } from './harness.ts'
import { clock, tick } from '../src/scene/clock.ts'
import { createMage } from '../src/scene/mage.ts'
import { createParticles } from '../src/scene/particles.ts'
import { createStatus } from '../src/scene/status.ts'
import { part, toonMaterial } from '../src/scene/toon.ts'
import type { Cue, Pose, Stage } from '../src/types.ts'
import type { Element } from '../src/rules/spells.ts'

// eye, look. wide and hurt copy stage.ts.
const VIEWS = {
  wide: [-4.9, 1.2, 7.6, 0.5, 2.55, -0.5],
  hurt: [-1.6, 0.85, 4.4, -3.2, 1.75, 0],
  near: [-1.8, 2.1, 3.9, -4, 1.55, 0],
  rival: [1.4, 2, 4.2, 4, 1.55, 0],
}
const h = await harness({ fov: 46 })
const floor = new THREE.Mesh(part(new THREE.CylinderGeometry(7, 7, 0.3, 48), 0x5b587f), toonMaterial({ flat: true }))
floor.position.y = -0.15
floor.receiveShadow = true
h.scene.add(floor)
const mages = await Promise.all((['player', 'rival'] as const).map(createMage))
mages.forEach((mage, i) => {
  mage.root.position.x = i ? 4 : -4
  mage.root.rotation.y = i ? -Math.PI / 2 : Math.PI / 2
  h.scene.add(mage.root)
})

const calls: string[] = []
const stage = {
  scene: h.scene, camera: h.camera, renderer: h.renderer,
  shake: (t: number) => calls.push('shake ' + t),
  lightUp(at: THREE.Vector3, color: THREE.Color, intensity: number) {
    h.spellLight.position.copy(at)
    h.spellLight.color.copy(color)
    h.spellLight.intensity = intensity
  },
} as unknown as Stage
const particles = createParticles()
h.scene.add(particles.object)
const status = createStatus(stage, particles)

const view = (name: keyof typeof VIEWS) => {
  h.camera.position.fromArray(VIEWS[name])
  h.camera.lookAt(new THREE.Vector3().fromArray(VIEWS[name], 3))
  h.camera.updateMatrixWorld()
}
view('wide')

const frame = () => {
  h.spellLight.intensity = 0
  for (const mage of mages) mage.update()
  h.scene.updateMatrixWorld()
  status.update()
  particles.update(h.camera)
}
/** Advance exactly this many scaled seconds, then hold still. */
const step = (seconds: number) => {
  clock.scale = 1
  for (const end = clock.time + seconds - 1e-6; clock.time < end;) {
    tick(1 / 60)
    frame()
  }
  clock.scale = 0
}
clock.scale = 0
h.start(frame)
Object.assign(window, {
  t: {
    view, step, calls,
    cue: (kind: Cue, side: number, element?: Element) => status.cue(kind, mages[side], element),
    afflict: (side: number, burning: boolean, jinxed: boolean) => status.afflict(mages[side], { burning, jinxed }),
    pose: (side: number, name: Pose) => mages[side].pose(name),
  },
})
step(1)
