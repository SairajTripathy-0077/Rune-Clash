import * as THREE from 'three/webgpu'
import { clock, hitStop, tick, tween } from '../src/scene/clock.ts'
import { createGovernor, createStage } from '../src/scene/stage.ts'
import { createMage } from '../src/scene/mage.ts'
import { glowMaterial } from '../src/scene/toon.ts'
import { PLAYER_X, RIVAL_X } from '../src/types.ts'

const stage = await createStage(document.querySelector('canvas')!)
const player = await createMage('player')
player.root.position.x = PLAYER_X
player.root.rotation.y = Math.PI / 2
const rival = await createMage('rival')
rival.root.position.x = RIVAL_X
rival.root.rotation.y = -Math.PI / 2
stage.scene.add(player.root, rival.root)
const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 3), glowMaterial(0xff7a26, 4))
ball.position.set(PLAYER_X + 0.7, 1.4, 0)
ball.visible = false
stage.scene.add(ball)
const orange = new THREE.Color(0xff7a26)

const timer = new THREE.Timer()
stage.renderer.setAnimationLoop(() => {
  timer.update()
  tick(timer.getDelta())
  player.update()
  rival.update()
  if (ball.visible) stage.lightUp(ball.position, orange, 16)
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
  stage, THREE, clock, governorCheck, player, rival, ball,
  cam: () => [...stage.camera.position.toArray(), stage.camera.fov].map((n) => +n.toFixed(3)),
  /** Where each mage's feet and hat land on screen, 0-1 from the top left. */
  framing: () => [PLAYER_X, RIVAL_X].flatMap((x) => [0, 2.2].map((y) => {
    const p = new THREE.Vector3(x, y, 0).project(stage.camera)
    return [+(p.x / 2 + 0.5).toFixed(2), +(0.5 - p.y / 2).toFixed(2)]
  })),
  async fire(seconds = 0.8) {
    ball.visible = true
    stage.track(ball)
    await tween(seconds, (t) => {
      ball.position.x = PLAYER_X + 0.7 + (RIVAL_X - PLAYER_X - 1) * t
    })
    ball.visible = false
    stage.shot('impact')
    stage.track(null)
    stage.shake(0.9)
    hitStop(0.12)
  },
})
