import * as THREE from 'three/webgpu'
import { harness } from './harness.ts'
import { createSky } from '../src/scene/sky.ts'
import { MOON, join, part, toonMaterial } from '../src/scene/toon.ts'

const h = await harness({ eye: [0, 2.2, 11], look: [0, 1.4, 0] })
h.scene.add(createSky())
const at = (g: THREE.BufferGeometry, x: number, y: number, z = 0) => part(g.translate(x, y, z), 0x2a2748)
h.scene.add(new THREE.Mesh(join([
  at(new THREE.CylinderGeometry(4.6, 1.2, 2.4, 14), 0, -1.2),
  at(new THREE.ConeGeometry(0.55, 1.9, 12), -2.6, 0.95),
  at(new THREE.SphereGeometry(0.28, 12, 10), -2.6, 2),
  at(new THREE.ConeGeometry(0.55, 1.9, 12), 2.6, 0.95),
  at(new THREE.SphereGeometry(0.28, 12, 10), 2.6, 2),
]), toonMaterial({ flat: true })))
const look = (eye: number[], target: number[]) => {
  h.camera.position.fromArray(eye)
  h.camera.lookAt(...(target as [number, number, number]))
}
Object.assign(window, {
  level: () => look([0, 2.2, 11], [0, 1.4, 0]),
  moon: () => look([0, 2.2, 11], [MOON.x * 50, 2.2 + MOON.y * 50, 11 + MOON.z * 50]),
  down: () => look([0, 5, 11], [0, 0, 0]),
  low: () => look([-3, 0.7, 8], [1.5, 3.4, 0]),
  back: () => look([0, 2.2, -11], [0, 1.4, 0]),
  pan: (deg: number) => h.camera.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), (deg * Math.PI) / 180),
})
h.start(() => {})
