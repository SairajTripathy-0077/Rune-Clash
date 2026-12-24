// ?poses shows all six side by side. window.go(pose, seconds) jumps to a moment, window.look(eye, target) moves the camera.
import * as THREE from 'three/webgpu'
import { harness } from './harness.ts'
import { createMage } from '../src/scene/mage.ts'
import { clock } from '../src/scene/clock.ts'
import { part, toonMaterial } from '../src/scene/toon.ts'
import type { Pose } from '../src/types.ts'

const q = new URLSearchParams(location.search)
const h = await harness({ eye: [0, 1.7, 6], look: [0, 1.15, 0] })
const floor = new THREE.Mesh(part(new THREE.CylinderGeometry(9, 9, 0.3, 40), 0x6d6a92), toonMaterial({ flat: true }))
floor.position.y = -0.15
floor.receiveShadow = true
h.scene.add(floor)
const player = { coat: 0x2b2f6b, trim: 0xe8b04a, accent: 0xd1452f, glow: 0xffa040 }
const rival = { coat: 0x5b1f3a, trim: 0xbfd0e8, accent: 0x1f7d86, glow: 0x54e0ff }
const names: Pose[] = ['idle', 'cast', 'strike', 'ward', 'hit', 'defeat']
const sheet = q.has('poses')
const mages = sheet ? names.map((_, i) => createMage(i % 2 ? rival : player)) : [createMage(player), createMage(rival)]
mages.forEach((m, i) => {
  m.root.position.x = sheet ? (i - 2.5) * 2.1 : i ? 1.6 : -1.6
  m.root.rotation.y = sheet ? Number(q.get('turn') ?? 90) * Math.PI / 180 : i ? -Math.PI / 2 : Math.PI / 2
  if (q.has('hand')) m.hand.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.08, 2), new THREE.MeshBasicMaterial({ color: 0x66ff66 })))
  h.scene.add(m.root)
})
const step = (seconds: number) => {
  for (let n = Math.round(seconds * 60); n > 0; n--) { clock.dt = 1 / 60; clock.time += clock.dt; mages.forEach((m) => m.update()) }
}
Object.assign(window, {
  step,
  mages,
  /** Settle in `before`, switch pose, and freeze that many seconds later. */
  go(name: Pose | 'all', seconds: number, before: Pose = 'idle') {
    clock.scale = 0
    mages.forEach((m) => m.pose(before)); step(2)
    mages.forEach((m, i) => m.pose(name === 'all' ? names[i] : name)); step(seconds)
  },
  look(eye: number[], at: number[], fov = 38) {
    h.camera.position.fromArray(eye); h.camera.lookAt(...at as [number, number, number]); h.camera.fov = fov; h.camera.updateProjectionMatrix()
  },
  silhouette() {
    h.scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0 }); floor.visible = false; h.scene.background = new THREE.Color(0xdddddd)
  },
  triangles: () => mages[0].root.children.map((c) => c instanceof THREE.Mesh ? c.geometry.index!.count / 3 : 0),
})
if (sheet) (window as unknown as { look: (e: number[], a: number[]) => void }).look([0, 1.7, 11], [0, 1.1, 0])
h.start(() => { if (clock.scale) mages.forEach((m) => m.update()) })
