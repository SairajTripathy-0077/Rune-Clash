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

let paused = false
const timer = new THREE.Timer()
stage.renderer.setAnimationLoop(() => {
  timer.update()
  tick(timer.getDelta())
  player.update()
  rival.update()
  if (ball.visible) stage.lightUp(ball.position, orange, 16)
  if (!paused) stage.render()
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
  pause: (on: boolean) => { paused = on },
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

// Compare the cost of parts: every variant in turn, many rounds, reporting the fastest and middle times in ms per frame.
async function bench(rounds = 40, frames = 6) {
  paused = true
  const p = (window as any).perf, { renderer, scenePass, bloomNode, moon, pipeline, scene } = p
  const gpu = renderer.backend.device?.queue
  const run = async (n: number) => {
    const t = performance.now()
    for (let i = 0; i < n; i++) { if (i % 2) moon.shadow.needsUpdate = true; renderer._nodes.nodeFrame.update(); player.update(); rival.update(); pipeline.render() }
    const cpu = (performance.now() - t) / n
    if (gpu) await gpu.onSubmittedWorkDone()
    else { const gl = renderer.backend.gl; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)) }
    return [(performance.now() - t) / n, cpu]
  }
  const variants: Record<string, [() => void, () => void]> = {
    all: [() => {}, () => {}],
  }
  renderer.setPixelRatio(1)
  const times: Record<string, number[][]> = {}
  for (let r = -1; r < rounds; r++) for (const [name, [on, off]] of Object.entries(variants)) {
    on()
    const t = await run(frames)
    off()
    if (r >= 0) (times[name] ??= []).push(t)
  }
  paused = false
  return Object.entries(times).map(([name, t]) => {
    const s = t.map((x) => x[0]).sort((a, b) => a - b), c = t.map((x) => x[1]).sort((a, b) => a - b)
    return `${name} min ${s[0].toFixed(1)} mid ${s[s.length >> 1].toFixed(1)} cpu ${c[0].toFixed(1)}`
  }).join(' | ')
}
Object.assign(window, { bench })
