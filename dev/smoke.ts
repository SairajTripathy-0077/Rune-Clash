import * as THREE from 'three/webgpu'
import { harness } from './harness.ts'
import { glowMaterial, join, part, toonMaterial } from '../src/scene/toon.ts'
const h = await harness()
const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number) => {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, 0); o.castShadow = o.receiveShadow = true; h.scene.add(o); return o
}
add(part(new THREE.CylinderGeometry(4, 4, 0.3, 40), 0x6d6a92), toonMaterial({ flat: true }), 0, -0.15)
add(join([part(new THREE.SphereGeometry(0.7, 32, 20), 0xb5483c), part(new THREE.ConeGeometry(0.6, 1.4, 24).translate(0, 1.1, 0), 0x33305e)]), toonMaterial(), -1.6, 0.8)
const box = add(part(new THREE.BoxGeometry(1, 1.6, 1), 0x8c88b8), toonMaterial({ flat: true }), 0.4, 0.8)
add(new THREE.IcosahedronGeometry(0.35, 3), glowMaterial(0xff7a26, 4), 2, 1.3)
h.spellLight.position.set(2, 1.3, 0.6); h.spellLight.intensity = 14
h.start(() => { box.rotation.y += 0.01 })
