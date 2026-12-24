// ?at=menu|versus|win|lose|draw|duel  ?beaten=3  ?rival=5  ?flat skips the 3D scene
import { Timer } from 'three/webgpu'
import { newFight } from '../src/rules/fight.ts'
import { RIVALS, STARTERS } from '../src/rules/ladder.ts'
import { tick } from '../src/scene/clock.ts'
import { createMage } from '../src/scene/mage.ts'
import { createStage } from '../src/scene/stage.ts'
import { PLAYER_X, RIVAL_X } from '../src/types.ts'
import { createHud } from '../src/ui/hud.ts'
import { createScreens } from '../src/ui/screens.ts'

const query = new URLSearchParams(location.search)
const at = query.get('at') ?? 'menu'
const rival = RIVALS[Number(query.get('rival') ?? 0)]
const root = document.querySelector<HTMLElement>('#hud')!
const log: unknown[] = []
const hud = createHud(root)
const screens = createScreens(root, (s) => log.push({ ...s }), async () => { log.push('book') })
Object.assign(window, { log, screens })

if (at === 'menu') screens.menu({ known: STARTERS, equipped: STARTERS, beaten: Number(query.get('beaten') ?? 0) }).then((r) => log.push(r.id))
else if (at === 'versus') screens.versus(rival).then(() => log.push('ready'))
else if (at === 'duel') {
  hud.open(['You', rival.name])
  hud.update(newFight([STARTERS, rival.book]), [{ x: innerWidth * 0.3, y: innerHeight * 0.4 }, { x: innerWidth * 0.7, y: innerHeight * 0.4 }])
  screens.inDuel(true, () => log.push('left'))
} else screens.result(at as 'win', rival, { seconds: 65, parries: 7, perfects: 12 }).then((next) => log.push(next))

if (!query.has('flat')) {
  const [stage, player, foe] = await Promise.all([createStage(document.querySelector('canvas')!), createMage('player'), createMage('rival')])
  player.root.position.x = PLAYER_X
  player.root.rotation.y = Math.PI / 2
  foe.root.position.x = RIVAL_X
  foe.root.rotation.y = -Math.PI / 2
  stage.scene.add(player.root, foe.root)
  if (at === 'lose') player.pose('defeat')
  if (at === 'win') foe.pose('defeat')
  const timer = new Timer()
  await stage.renderer.setAnimationLoop(() => {
    timer.update()
    tick(timer.getDelta())
    player.update()
    foe.update()
    stage.render()
  })
  if (at !== 'draw' && at !== 'duel') stage.shot(at === 'menu' ? 'title' : at === 'win' ? 'victory' : at === 'lose' ? 'defeat' : 'fight')
}
