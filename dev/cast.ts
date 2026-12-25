// One mage from all sides. ?id=pip, then window.view('turn' | 'poses' | 'face' | 'back'). ?id=pip&real shows the duel as the player sees it.
// Temporary: removed before release.
import * as THREE from 'three/webgpu'
import { harness } from './harness.ts'
import { clock, tick } from '../src/scene/clock.ts'
import { createMage } from '../src/scene/mage.ts'
import { createStage } from '../src/scene/stage.ts'
import { part, toonMaterial } from '../src/scene/toon.ts'
import { PLAYER_X, RIVAL_X, type Mage, type Pose } from '../src/types.ts'

const q = new URLSearchParams(location.search), id = q.get('id') ?? 'player'
const settle = (mages: Mage[], seconds: number) => {
  for (let n = Math.round(seconds * 60); n > 0; n--) { clock.dt = 1 / 60; clock.time += clock.dt; mages.forEach((m) => m.update()) }
}
if (q.has('real')) {
  document.body.innerHTML = '<style>body{margin:0;overflow:hidden}canvas{position:fixed;inset:0;width:100%;height:100%}</style><canvas></canvas>'
  const [stage, player, rival] = await Promise.all([createStage(document.querySelector('canvas')!), createMage('player'), createMage(id)])
  player.root.position.x = PLAYER_X; player.root.rotation.y = Math.PI / 2
  rival.root.position.x = RIVAL_X; rival.root.rotation.y = -Math.PI / 2
  stage.scene.add(player.root, rival.root)
  stage.shot('fight')
  await stage.warm()
  const timer = new THREE.Timer()
  await stage.renderer.setAnimationLoop(() => { timer.update(); tick(timer.getDelta()); player.update(); rival.update(); stage.render() })
  Object.assign(window, { ready: true, pose: (name: Pose) => rival.pose(name), shot: (name: 'fight' | 'victory' | 'defeat') => stage.shot(name) })
} else {
  const h = await harness({ background: 0x4a4468 })
  const floor = new THREE.Mesh(part(new THREE.CylinderGeometry(12, 12, 0.3, 40), 0x6d6a92), toonMaterial({ flat: true }))
  floor.position.y = -0.15
  h.scene.add(floor)
  const poses: Pose[] = ['cast', 'strike', 'ward', 'hit', 'defeat']
  const mages = await Promise.all(poses.map(() => createMage(id)))
  mages.forEach((m) => h.scene.add(m.root))
  const look = (eye: number[], at: number[], fov: number) => {
    h.camera.position.fromArray(eye); h.camera.lookAt(...at as [number, number, number]); h.camera.fov = fov; h.camera.updateProjectionMatrix()
  }
  const line = (turns: number[], gap: number) => mages.forEach((m, i) => {
    m.root.visible = i < turns.length
    m.root.position.x = (i - (turns.length - 1) / 2) * gap
    m.root.rotation.y = ((turns[i] ?? 0) * Math.PI) / 180
    m.pose('idle')
  })
  clock.scale = 0
  Object.assign(window, {
    ready: true,
    view(name: string) {
      if (name === 'turn') { line([0, -40, -90, 180], 1.6); settle(mages, 3); look([0, 1.5, 15], [0, 1.2, 0], 12) }
      if (name === 'poses') { line([-35, -35, -35, -35, -35], 1.5); settle(mages, 2); mages.forEach((m, i) => m.pose(poses[i])); settle(mages, 0.95); mages[3].pose('hit'); settle(mages, 0.25); look([0, 1.7, 15], [0, 1.2, 0], 13) }
      if (name === 'face') { line([-12], 1); settle(mages, 3); look([0.1, 1.75, 2.2], [0, 1.68, 0], 30) }
      if (name === 'back') { line([150], 1); settle(mages, 3); look([0.3, 1.9, 3.4], [0, 1.3, 0], 34) }
    },
    // [painted body, light]
    triangles: () => mages[0].root.children.flatMap((c) => (c instanceof THREE.Mesh ? c.geometry.index!.count / 3 : [])),
  })
  h.start(() => {})
}
