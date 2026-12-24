import { Timer } from 'three/webgpu'
import { createSound } from './audio.ts'
import { MAX_HEALTH, newFight, step, type Input } from './rules/fight.ts'
import { RIVALS, type Rival } from './rules/ladder.ts'
import { createRival } from './rules/rival.ts'
import { RATE, spellOf } from './rules/spells.ts'
import { loadProgress, saveProgress } from './save.ts'
import { clock, tick, wait } from './scene/clock.ts'
import { createDirector } from './scene/director.ts'
import { createMage } from './scene/mage.ts'
import { createStage } from './scene/stage.ts'
import { createVfx } from './scene/vfx.ts'
import { PLAYER_X, RIVAL_X, type Mage, type Next, type Settings } from './types.ts'
import { createGrimoire } from './ui/grimoire.ts'
import { createHands } from './ui/hands.ts'
import { createHud, ready, showFatal } from './ui/hud.ts'
import { createScreens } from './ui/screens.ts'

const LOW_HEALTH = 0.3

async function start(): Promise<void> {
  const root = document.querySelector<HTMLElement>('#hud')!
  const [stage, player, rival] = await Promise.all([
    createStage(document.querySelector<HTMLCanvasElement>('#view')!), createMage('player'), createMage('rival'),
  ])
  const mages: [Mage, Mage] = [player, rival]
  player.root.position.x = PLAYER_X
  player.root.rotation.y = Math.PI / 2
  rival.root.position.x = RIVAL_X
  rival.root.rotation.y = -Math.PI / 2
  stage.scene.add(player.root, rival.root)

  const progress = loadProgress()
  const vfx = createVfx(stage)
  const hud = createHud(root)
  const sound = createSound()
  const hands = createHands(root)
  const book = createGrimoire(root, sound)
  const director = createDirector({ stage, vfx, hud, sound, mages })
  const browse = async () => {
    stage.shot('book')
    await book.browse(progress)
    stage.shot('title')
  }
  const apply = (s: Settings) => {
    sound.volume(s.volume, s.music)
    stage.quality(s.quality)
    root.classList.toggle('lefty', s.lefty)
  }
  const screens = createScreens(root, apply, browse)
  apply(screens.settings)

  for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, () => sound.unlock(), true)
  addEventListener('click', (e) => { if (e.target instanceof Element && e.target.closest('button')) sound.press() }, true)

  /** Runs once per frame while a duel is on. */
  let running: (() => void) | null = null
  const timer = new Timer()
  timer.connect(document)
  function frame(): void {
    timer.update()
    tick(screens.paused ? 0 : timer.getDelta() * (running ? screens.settings.pace : 1))
    running?.()
    player.update()
    rival.update()
    vfx.update()
    stage.render()
  }

  async function duel(foe: Rival): Promise<Next | 'left'> {
    const facts = { seconds: 0, parries: 0, perfects: 0 }
    let left = false
    let cast: Input['cast'] = null

    for (const mage of mages) mage.pose('idle')
    stage.shot('fight')
    await screens.versus(foe) // the pages can still be changed here, and the book moves the camera
    stage.shot('fight')
    const fight = newFight([progress.equipped, foe.book])
    const think = createRival(foe.style, Math.floor(Math.random() * 2 ** 31))
    hud.open(['You', foe.name])
    screens.inDuel(true, () => { left = true })
    sound.music('duel')
    for (const [i, word] of ['3', '2', '1'].entries()) {
      hud.shout(word)
      sound.count(3 - i)
      await wait(0.7)
    }
    hud.shout('Duel!')
    sound.count(0)

    hands.open(progress.equipped.map(spellOf), {
      rune(page, tier) {
        cast = { page, tier }
        if (tier === 'perfect') facts.perfects++
        sound.verdict(tier)
      },
      slip: () => sound.slip(),
    })
    await new Promise<void>((over) => {
      let owed = 0
      let tense = false
      running = () => {
        // A fixed step keeps every computer's fight identical, whatever its frame rate.
        owed += clock.dt * RATE
        for (; owed >= 1 && fight.outcome === null; owed--) {
          const mine: Input = { guard: hands.guard, drawing: hands.drawing > 0, cast }
          cast = null
          const events = step(fight, [mine, think(fight, 1)])
          for (const e of events) if (e.type === 'parry' && e.side === 0) facts.parries++
          director.show(fight, events)
        }
        director.update(fight, hands.drawing)
        if (!tense && fight.fighters.some((f) => f.health < MAX_HEALTH * LOW_HEALTH)) {
          tense = true
          sound.music('tense')
        }
        if (fight.outcome !== null || left) over()
      }
    })
    running = null
    hands.close()
    screens.inDuel(false, () => {})
    if (left) {
      hud.close()
      director.clear()
      return 'left'
    }

    sound.music(null)
    await director.finish(fight)
    hud.close()
    const outcome = fight.outcome === 'draw' ? 'draw' : fight.outcome === 0 ? 'win' : 'lose'
    sound.outcome(outcome)
    if (outcome !== 'draw') stage.shot(outcome === 'win' ? 'victory' : 'defeat')
    await wait(0.9)
    facts.seconds = Math.round(fight.tick / RATE)
    const next = await screens.result(outcome, foe, facts)
    if (outcome === 'win') await reward(foe)
    return next
  }

  /** The first win over a rival moves the ladder on. Any win can still teach a page that isn't known yet. */
  async function reward(foe: Rival): Promise<void> {
    const place = RIVALS.indexOf(foe)
    if (place === progress.beaten) progress.beaten++
    saveProgress(progress)
    const offered = foe.pages.filter((id) => !progress.known.includes(id)).map(spellOf)
    if (!offered.length) return
    stage.shot('book')
    await book.learn(progress, offered)
  }

  await stage.warm()
  await stage.renderer.setAnimationLoop(frame)
  if (new URLSearchParams(location.search).has('stats')) showStats(stage.stats)
  ready()

  for (;;) {
    for (const mage of mages) mage.pose('idle')
    stage.shot('title')
    sound.music('title')
    const foe = await screens.menu(progress)
    while ((await duel(foe)) === 'again');
  }
}

function showStats(read: () => object): void {
  const box = document.body.appendChild(document.createElement('pre'))
  box.style.cssText = 'position:fixed;top:0;left:0;margin:0;padding:8px;background:#000c;color:#fff;font:14px monospace;pointer-events:none;z-index:99'
  let frames = 0
  let worst = 0
  let since = performance.now()
  let last = since
  const count = () => {
    frames++
    const now = performance.now()
    worst = Math.max(worst, now - last)
    last = now
    if (now - since >= 1000) {
      box.textContent = JSON.stringify({ fps: Math.round((frames * 1000) / (now - since)), worstMs: Math.round(worst), ...read() }, null, 1)
      frames = worst = 0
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
