import { harness } from './harness.ts'
import { createCircle } from '../src/scene/circle.ts'
const h = await harness({ eye: [0, 0, 5], look: [0, 0, 0] })
const circles = [0xff8a3c, 0x54e0ff].map((color, i) => {
  const c = createCircle({ radius: 1.15, color })
  c.root.position.x = i ? 1.4 : -1.4
  h.scene.add(c.root)
  return c
})
const view = (amount: number, degrees = 0) => circles.forEach((c) => { c.open(amount); c.root.rotation.y = degrees * Math.PI / 180 })
// Turned exactly edge-on to the camera, allowing for perspective.
const edge = () => circles.forEach((c) => c.root.rotation.y = Math.PI / 2 - Math.atan(c.root.position.x / 5))
Object.assign(window, { view, edge: () => (edge(), 0) })
view(1)
h.start(() => circles.forEach((c) => c.update()))
