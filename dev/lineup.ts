// All eight rivals in a row. window.outlines() turns them black. window.swap() dresses one mage as each of them in turn and times the frames.
// Temporary: removed before release.
import * as THREE from 'three/webgpu'
import { harness } from './harness.ts'
import { RIVALS } from '../src/rules/ladder.ts'
import { clock } from '../src/scene/clock.ts'
import { createMage } from '../src/scene/mage.ts'
import { part, toonMaterial } from '../src/scene/toon.ts'

const h = await harness({ background: 0x2b2a5c })
const floor = new THREE.Mesh(part(new THREE.CylinderGeometry(14, 14, 0.3, 40), 0x6d6a92), toonMaterial({ flat: true }))
floor.position.y = -0.15
h.scene.add(floor)
const mages = await Promise.all(RIVALS.map((r) => createMage(r.id)))
mages.forEach((m, i) => { m.root.position.x = (i - 3.5) * 1.55; m.root.rotation.y = -0.25; h.scene.add(m.root) })
for (let n = 0; n < 180; n++) { clock.dt = 1 / 60; clock.time += clock.dt; mages.forEach((m) => m.update()) }
clock.scale = 0
h.camera.position.set(0, 1.7, 24)
h.camera.lookAt(0, 1.25, 0)
h.camera.fov = 16
h.camera.updateProjectionMatrix()
h.start(() => {})
Object.assign(window, {
  ready: true,
  outlines() {
    const black = new THREE.MeshBasicNodeMaterial({ color: 0 })
    floor.visible = false
    h.scene.background = new THREE.Color(0xffffff)
    mages.forEach((m) => m.root.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return
      const own = black.clone()
      own.positionNode = o.material.positionNode
      o.material = own
    }))
  },
  async swap() {
    const took: string[] = []
    for (const { id } of [...RIVALS].reverse()) {
      const start = performance.now()
      await mages[0].wear(id)
      const loaded = performance.now()
      let worst = 0
      for (let n = 0, last = loaded; n < 12; n++) {
        const now = await new Promise<number>((done) => requestAnimationFrame(() => done(performance.now())))
        worst = Math.max(worst, now - last)
        last = now
      }
      took.push(`${id} ${Math.round(loaded - start)}+${Math.round(worst)}`)
    }
    return took.join(', ')
  },
})
