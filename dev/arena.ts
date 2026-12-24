import * as THREE from 'three/webgpu'
import { harness } from './harness.ts'
import { createArena } from '../src/scene/arena.ts'
import { MOON, part, toonMaterial } from '../src/scene/toon.ts'

const h = await harness({ eye: [0, 2.2, 11], look: [0, 0, 0] })
const arena = createArena()
h.scene.add(arena.root)
// Stand-ins for the mages, and a marker disc for the moon.
for (const x of [-4, 4]) {
  const body = new THREE.Mesh(part(new THREE.CapsuleGeometry(0.28, 1.2, 6, 16).translate(0, 0.88, 0), x < 0 ? 0x3a5ea8 : 0x9a3a4a), toonMaterial())
  body.position.x = x
  body.castShadow = body.receiveShadow = true
  h.scene.add(body)
}
const moon = new THREE.Mesh(new THREE.CircleGeometry(7, 48), new THREE.MeshBasicMaterial({ color: 0xdfe6ff }))
moon.position.copy(MOON).multiplyScalar(120)
moon.lookAt(0, 0, 0)
h.scene.add(moon)
let triangles = 0
let meshes = 0
arena.root.traverse((o) => {
  if (o instanceof THREE.Mesh) {
    meshes++
    triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3
  }
})
console.log('arena', { meshes, triangles })
document.title = JSON.stringify({ meshes, triangles })
Object.assign(window, {
  view(eye: number[], look: number[], fov = 38) {
    h.camera.position.fromArray(eye)
    h.camera.fov = fov
    h.camera.updateProjectionMatrix()
    h.camera.lookAt(new THREE.Vector3().fromArray(look))
  },
  glow: (amount: number, hex?: number) => arena.glow(amount, hex === undefined ? undefined : new THREE.Color(hex)),
  spell: (x: number, y: number, z: number, intensity: number) => { h.spellLight.position.set(x, y, z); h.spellLight.intensity = intensity },
})
h.start(() => arena.update())
