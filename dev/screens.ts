// ?at=title|win|lose|draw|duel  ?flat skips the 3D scene
import { Timer } from 'three/webgpu'
import { newDuel } from '../src/rules/duel.ts'
import { tick } from '../src/scene/clock.ts'
import { createMage } from '../src/scene/mage.ts'
import { createStage } from '../src/scene/stage.ts'
import { PLAYER_X, RIVAL_X } from '../src/types.ts'
import { createHud } from '../src/ui/hud.ts'
import { createScreens } from '../src/ui/screens.ts'
import { chooseWeave } from '../src/ui/weave.ts'

const query = new URLSearchParams(location.search)
const at = query.get('at') ?? 'title'
const root = document.querySelector<HTMLElement>('#hud')!
const log: unknown[] = []
const hud = createHud(root)
const screens = createScreens(root, (s) => log.push({ ...s }))
Object.assign(window, { log, screens })

if (!query.has('flat')) {
  const [stage, player, rival] = await Promise.all([createStage(document.querySelector('canvas')!), createMage('player'), createMage('rival')])
  player.root.position.x = PLAYER_X
  player.root.rotation.y = Math.PI / 2
  rival.root.position.x = RIVAL_X
  rival.root.rotation.y = -Math.PI / 2
  stage.scene.add(player.root, rival.root)
  if (at === 'lose') player.pose('defeat')
  if (at === 'win') rival.pose('defeat')
  const timer = new Timer()
  await stage.renderer.setAnimationLoop(() => {
    timer.update()
    tick(timer.getDelta())
    player.update()
    rival.update()
    stage.render()
  })
  stage.shot(({ title: 'title', win: 'victory', lose: 'defeat', draw: 'clash', duel: 'wide' } as const)[at as 'title'])
}

if (at === 'title') screens.title().then((choice) => log.push(choice))
else if (at === 'duel') {
  const state = newDuel()
  state.turn = 11
  state.mages[1].burning = state.mages[1].jinxed = true
  const time = { left: 25, total: 25 }
  hud.show(state)
  hud.countdown(time)
  screens.inDuel(true, () => {
    log.push('left')
    screens.inDuel(false, () => {})
  })
  chooseWeave(root, state, time, () => {})
} else screens.result(at === 'draw' ? 'draw' : at === 'win' ? 0 : 1, 7).then((choice) => log.push(choice))
