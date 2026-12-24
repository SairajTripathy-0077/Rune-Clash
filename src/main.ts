import { Timer } from 'three/webgpu'
import { createSound } from './audio.ts'
import { chooseCast, type Difficulty } from './rules/ai.ts'
import { newDuel, resolve, type Cast, type DuelState } from './rules/duel.ts'
import { GLYPHS, scoreRune } from './rules/rune.ts'
import { ELEMENTS } from './rules/spells.ts'
import { clock, tick, wait } from './scene/clock.ts'
import { createDirector, type Charges } from './scene/director.ts'
import { createMage } from './scene/mage.ts'
import { createStage } from './scene/stage.ts'
import { createVfx } from './scene/vfx.ts'
import { PLAYER_X, RIVAL_X, type Countdown } from './types.ts'
import { createHud, showFatal } from './ui/hud.ts'
import { drawRune } from './ui/runepad.ts'
import { createScreens } from './ui/screens.ts'
import { chooseWeave } from './ui/weave.ts'

/** Seconds to choose a spell and draw it. */
const TURN = 25
const LOW_HEALTH = 30

async function start(): Promise<void> {
  const root = document.querySelector<HTMLElement>('#hud')!
  const [stage, player, rival] = await Promise.all([
    createStage(document.querySelector<HTMLCanvasElement>('#view')!), createMage('player'), createMage('rival'),
  ])
  player.root.position.x = PLAYER_X
  player.root.rotation.y = Math.PI / 2
  rival.root.position.x = RIVAL_X
  rival.root.rotation.y = -Math.PI / 2
  stage.scene.add(player.root, rival.root)
  const mages = [player, rival] as const

  const vfx = createVfx(stage)
  const hud = createHud(root)
  const sound = createSound()
  const screens = createScreens(root, ({ volume, music }) => sound.volume(volume, music))
  sound.volume(screens.settings.volume, screens.settings.music)
  const play = createDirector({ stage, vfx, hud, sound, mages: [player, rival] })

  for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, () => sound.unlock(), true)
  addEventListener('click', (e) => { if (e.target instanceof Element && e.target.closest('button')) sound.press() }, true)

  let time: Countdown = { left: 0, total: TURN }
  let ticking = false
  function countDown(): void {
    if (!ticking || screens.paused) return
    const before = Math.ceil(time.left)
    time.left = Math.max(0, time.left - clock.realDt)
    const now = Math.ceil(time.left)
    if (now < before && now > 0 && now <= 5) sound.tick(now)
  }

  async function playerCast(state: DuelState, charges: Charges): Promise<Cast> {
    for (;;) {
      stage.shot('wide')
      player.pose('idle')
      let picked = 0
      const spell = await chooseWeave(root, state, time, (weave) => {
        sound.pick(weave.length > picked ? ELEMENTS.indexOf(weave[weave.length - 1]) : -1)
        picked = weave.length
      })
      if (!spell) return null

      stage.shot('cast')
      player.pose('cast')
      const charge = vfx.charge(player.hand, spell.weave)
      const swell = (amount: number) => {
        charge.grow(amount)
        sound.charge(amount)
      }
      swell(0.25)
      const drawn = await drawRune(root, spell.weave, time, (index, accuracy) => {
        swell((index + 1) / spell.weave.length)
        sound.stroke(index, accuracy)
      })
      sound.charge(0)
      if (drawn.kind === 'cancelled' || drawn.kind === 'timeout') {
        charge.cancel()
        if (drawn.kind === 'timeout') return null
        continue
      }
      const score = drawn.kind === 'steady' ? { tier: 'steady' as const, accuracy: null } : scoreRune(spell.weave.map((e) => GLYPHS[e]), drawn.strokes)
      hud.verdict(score.tier, score.accuracy)
      sound.verdict(score.tier)
      charges[0] = charge
      return { spell, tier: score.tier }
    }
  }

  async function duel(difficulty: Difficulty): Promise<'rematch' | 'title'> {
    let state = newDuel()
    let left = false
    screens.inDuel(true, () => {
      left = true
      time.left = 0 // ends whatever the player was choosing or drawing
      clock.scale = 1
    })
    for (const mage of mages) {
      mage.pose('idle')
      vfx.afflict(mage, { burning: false, jinxed: false })
    }

    for (;;) {
      const tense = state.mages.some((m) => m.health <= LOW_HEALTH)
      sound.music(tense ? 'tense' : 'duel')
      hud.show(state)

      // Chosen from what both sides can see, never from what the player is doing this turn.
      const theirs = chooseCast(state, 1, difficulty, Math.random)
      const charges: Charges = [null, null]
      time = { left: screens.settings.timer ? TURN : Infinity, total: TURN }
      ticking = true
      hud.countdown(screens.settings.timer ? time : null)
      const thinking = wait(0.8 + Math.random() * 1.6).then(() => {
        rival.pose('cast')
        charges[1] = vfx.charge(rival.hand, null)
        charges[1].grow(0.5)
      })

      const mine = await playerCast(state, charges)
      ticking = false
      hud.countdown(null)
      await thinking
      if (left) {
        for (const charge of charges) charge?.cancel()
        break
      }
      if (!mine) hud.say('Out of time. You cast nothing this turn.')
      charges[1]?.grow(1)
      await wait(0.9)
      hud.say('')

      const result = resolve(state, [mine, theirs])
      await play(result.events, charges)
      state = result.state
      if (left) break
      hud.show(state)
      state.mages.forEach((mage, side) => vfx.afflict(mages[side], mage))
      if (result.outcome === null) {
        for (const mage of mages) mage.pose('idle')
        continue
      }

      const { outcome } = result
      sound.music(null)
      sound.outcome(outcome === 'draw' ? 'draw' : outcome === 0 ? 'win' : 'lose')
      if (outcome !== 'draw') mages[outcome].pose('idle')
      stage.shot(outcome === 0 ? 'victory' : outcome === 1 ? 'defeat' : 'clash')
      screens.inDuel(false, () => {})
      hud.show(null)
      await wait(1.4)
      return screens.result(outcome, state.turn - 1)
    }
    screens.inDuel(false, () => {})
    hud.show(null)
    return 'title'
  }

  const timer = new Timer()
  timer.connect(document)
  await stage.renderer.setAnimationLoop(() => {
    timer.update()
    tick(timer.getDelta())
    countDown()
    player.update()
    rival.update()
    vfx.update()
    stage.render()
  })
  if (new URLSearchParams(location.search).has('stats')) showStats(stage.stats)

  for (;;) {
    for (const mage of mages) {
      mage.pose('idle')
      vfx.afflict(mage, { burning: false, jinxed: false })
    }
    stage.shot('title')
    sound.music('title')
    const difficulty = await screens.title()
    while ((await duel(difficulty)) === 'rematch');
  }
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
