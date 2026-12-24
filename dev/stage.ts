import * as THREE from 'three/webgpu'
import { clock, hitStop, tick, tween } from '../src/scene/clock.ts'
import { createGovernor, createStage } from '../src/scene/stage.ts'
import { glowMaterial, join, part, toonMaterial } from '../src/scene/toon.ts'
import { PLAYER_X, RIVAL_X } from '../src/types.ts'

const stage = await createStage(document.querySelector('canvas')!)
const cloth = toonMaterial()
for (const [x, coat, side] of [[PLAYER_X, 0xb5483c, 1], [RIVAL_X, 0x3a6fb0, -1]]) {
  const mage = new THREE.Mesh(join([
    part(new THREE.CapsuleGeometry(0.32, 1, 8, 24).translate(0, 0.82, 0), coat),
    part(new THREE.SphereGeometry(0.2, 24, 16).translate(0.04 * side, 1.62, 0), 0xf0c8b0),
    part(new THREE.ConeGeometry(0.34, 0.5, 24).translate(0, 1.95, 0), 0x33305e),
  ]), cloth)
  mage.position.x = x
  mage.castShadow = mage.receiveShadow = true
  stage.scene.add(mage)
}
const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 3), glowMaterial(0xff7a26, 4))
ball.position.set(PLAYER_X + 0.7, 1.4, 0)
stage.scene.add(ball)

const timer = new THREE.Timer()
stage.renderer.setAnimationLoop(() => {
  timer.update()
  tick(timer.getDelta())
  stage.render()
})

/** Feed the governor a steady frame time per level and list the ratios it settles through. */
function governorCheck(start: number, msAt: (ratio: number) => number, seconds: number): number[] {
  const g = createGovernor(start)
  const seen = [g.ratio]
  for (let t = 0; t < seconds;) {
    const s = msAt(g.ratio) / 1000
    g.add(s)
    t += s
    if (g.ratio !== seen.at(-1)) seen.push(g.ratio)
  }
  return seen.map((r) => +r.toFixed(3))
}

Object.assign(window, {
  stage, THREE, clock, governorCheck,
  cam: () => [...stage.camera.position.toArray(), stage.camera.fov].map((n) => +n.toFixed(3)),
  /** Where each mage's feet and hat land on screen, 0-1 from the top left. */
  framing: () => [PLAYER_X, RIVAL_X].flatMap((x) => [0, 2.2].map((y) => {
    const p = new THREE.Vector3(x, y, 0).project(stage.camera)
    return [+(p.x / 2 + 0.5).toFixed(2), +(0.5 - p.y / 2).toFixed(2)]
  })),
  async fire(seconds = 0.8) {
    stage.spellLight.intensity = 16
    stage.track(ball)
    await tween(seconds, (t) => {
      ball.position.x = PLAYER_X + 0.7 + (RIVAL_X - PLAYER_X - 1) * t
      stage.spellLight.position.copy(ball.position)
    })
    stage.shot('impact')
    stage.track(null)
    stage.shake(0.9)
    hitStop(0.12)
  },
})
