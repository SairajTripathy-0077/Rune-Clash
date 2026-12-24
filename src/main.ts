import { Timer } from 'three/webgpu'
import { createSound } from './audio.ts'
import { FIRE, scoreRune } from './rules/rune.ts'
import { tick, wait } from './scene/clock.ts'
import { createMage } from './scene/mage.ts'
import { createStage } from './scene/stage.ts'
import { createVfx } from './scene/vfx.ts'
import { PLAYER_X, RIVAL_X } from './types.ts'
import { createHud, showFatal } from './ui/hud.ts'

async function start(): Promise<void> {
  const stage = await createStage(document.querySelector<HTMLCanvasElement>('#view')!)
  const hud = createHud(document.querySelector<HTMLElement>('#hud')!)
  const sound = createSound()
  const vfx = createVfx(stage)

  const player = createMage({ coat: 0x2b2f6b, trim: 0xe8b04a, accent: 0xd1452f, glow: 0xffa040 })
  player.root.position.x = PLAYER_X
  player.root.rotation.y = Math.PI / 2
  const rival = createMage({ coat: 0x5b1f3a, trim: 0xbfd0e8, accent: 0x1f7d86, glow: 0x54e0ff })
  rival.root.position.x = RIVAL_X
  rival.root.rotation.y = -Math.PI / 2
  stage.scene.add(player.root, rival.root)

  async function cast(): Promise<void> {
    sound.unlock()
    hud.offerCast(null)
    stage.shot('cast')
    player.pose('cast')
    const charge = vfx.charge(player.hand)
    const swell = (amount: number) => {
      charge.grow(amount)
      sound.charge(amount)
    }
    swell(0.25)

    const glyphs = [FIRE, FIRE]
    const drawn = await hud.drawRune(glyphs, (index) => {
      swell((index + 1) / glyphs.length)
      sound.stroke(index, 100)
    })
    sound.charge(0)

    if (drawn.kind === 'cancelled') {
      charge.cancel()
    } else {
      const score = drawn.kind === 'steady' ? { tier: 'steady' as const, accuracy: null } : scoreRune(glyphs, drawn.strokes)
      hud.verdict(score.tier, score.accuracy)
      sound.verdict(score.tier)
      player.pose('strike')
      sound.launch(score.tier)
      await vfx.fireball(charge, rival.chest, score.tier)
      sound.impact(score.tier)
      rival.pose('hit')
      stage.shot('impact')
      await wait(1.5)
    }

    player.pose('idle')
    stage.shot('wide')
    await wait(0.5)
    hud.offerCast(cast)
  }

  const timer = new Timer()
  timer.connect(document)
  await stage.renderer.setAnimationLoop(() => {
    timer.update()
    tick(timer.getDelta())
    player.update()
    rival.update()
    vfx.update()
    stage.render()
  })
  hud.offerCast(cast)

  if (new URLSearchParams(location.search).has('stats')) showStats(stage.stats)
}

function showStats(read: () => object): void {
  const box = document.body.appendChild(document.createElement('pre'))
  box.style.cssText = 'position:fixed;top:0;left:0;margin:0;padding:8px;background:#000c;color:#fff;font:14px monospace;pointer-events:none'
  let frames = 0
  let since = performance.now()
  const count = () => {
    frames++
    const now = performance.now()
    if (now - since >= 1000) {
      box.textContent = JSON.stringify({ fps: Math.round((frames * 1000) / (now - since)), ...read() }, null, 1)
      frames = 0
      since = now
    }
    requestAnimationFrame(count)
  }
  count()
}

start().catch((error: unknown) => {
  console.error(error)
  showFatal('The 3D scene could not start. Try updating your browser or graphics driver, then reload.')
})
