// HUD test page: the real rules against the real rival. sim.pose(name) freezes a chosen moment for a screenshot.
import { IDLE, newFight, step, type Fight, type FightEvent, type Input } from '../src/rules/fight.ts'
import { createRival } from '../src/rules/rival.ts'
import { createHud, ready, showFatal } from '../src/ui/hud.ts'
import type { ScreenPoint } from '../src/types.ts'

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
canvas.width = innerWidth
canvas.height = innerHeight
const g = canvas.getContext('2d')!
const heads: [ScreenPoint, ScreenPoint] = [{ x: innerWidth * 0.3, y: innerHeight * 0.45 }, { x: innerWidth * 0.66, y: innerHeight * 0.42 }]
const colors = ['#fff6d8', '#ff7a2e', '#54e0ff', '#e8b04a', '#ff4fa0']
for (let i = 0; i < 60; i++) {
  g.fillStyle = colors[i % 5]
  g.beginPath()
  g.arc((i * 337) % innerWidth, (i * 191) % innerHeight, 5 + ((i * 53) % 30), 0, 7)
  g.fill()
}
for (const head of heads) {
  g.fillStyle = '#4a2b6e'
  g.fillRect(head.x - 30, head.y, 60, innerHeight * 0.3)
}

const hud = createHud(document.querySelector<HTMLElement>('#hud')!)
const books: [string[], string[]] = [['ember', 'fireball', 'ice-lance', 'stone-wall', 'whirlwind', 'meteor'], ['frost-shard', 'firestorm', 'quagmire', 'magma-shell', 'thunderhead', 'ember-volley']]
let fight: Fight = newFight(books)
let think = createRival({}, 7)
const at = (e: FightEvent) => ('side' in e ? { x: heads[e.side].x, y: heads[e.side].y + 60 } : { x: innerWidth / 2, y: innerHeight * 0.4 })
function tick(mine: Input, theirs: Input): void {
  for (const e of step(fight, [mine, theirs])) hud.play(e, at(e))
}
let running = false
function frame(): void {
  if (running) {
    const next = fight.fighters[0].ready.findIndex((t) => t <= fight.tick)
    const soon = fight.shots.some((s) => s.side === 1 && s.lands - fight.tick < 8)
    tick({ guard: soon, drawing: false, cast: fight.tick % 90 === 1 && next >= 0 ? { page: next, tier: 'perfect' } : null }, think(fight, 1))
    hud.update(fight, heads)
  }
  requestAnimationFrame(frame)
}

/** A still moment: what the rival winds up (or 'veiled'), and a strike or hex this many ticks from landing. */
function pose(winding: string, incoming = 'fireball', left = 40): void {
  running = false
  hud.close()
  fight = newFight(books)
  hud.open(['You', 'Morwen'])
  hud.update(fight, heads)
  fight.tick = 600
  const [me, foe] = fight.fighters
  Object.assign(me, { health: 64, mana: 1500, focus: 6000, guard: 2400, ready: [600, 600 + 40, 600 + 130, 0, 0, 0], jinxed: 900 })
  Object.assign(foe, { health: 22, mana: 3000, focus: 2500, ready: [0, 700, 640, 0, 0, 0], burn: { left: 3, next: 700 }, drawing: winding === 'veiled' })
  me.casting = { spell: 'ice-lance', tier: 'steady', surged: false, from: 590, until: 630, left: 1 }
  if (winding && winding !== 'veiled') foe.casting = { spell: winding, tier: 'steady', surged: false, from: 570, until: 630, left: 1 }
  fight.shots = incoming ? [{ id: 1, side: 1, spell: incoming, tier: 'steady', power: 10, from: 560, lands: 600 + left, rally: 0 }] : []
  hud.update(fight, heads)
}

Object.assign(window, {
  sim: {
    hud, heads, pose,
    words() {
      hud.play({ type: 'damage', side: 1, amount: 16, source: 'spell', health: 20 }, heads[1])
      hud.play({ type: 'damage', side: 1, amount: 1, source: 'burn', health: 19 }, heads[1])
      hud.play({ type: 'parry', side: 0, shot: { ...fight.shots[0], rally: 2 }, back: true }, heads[0])
      hud.play({ type: 'drop', side: 1, reason: 'hit' }, heads[1])
      hud.play({ type: 'windup', side: 0, spell: { id: 'ember' } as never, tier: 'perfect', surged: false, ticks: 1 }, heads[0])
    },
    live() {
      hud.close()
      fight = newFight(books)
      think = createRival({}, 7)
      hud.open(['You', 'Morwen'])
      running = true
    },
    state: () => ({ tick: fight.tick, health: fight.fighters.map((f) => f.health) }),
  },
})

if (new URLSearchParams(location.search).has('fatal')) showFatal('The 3D scene could not start. Try updating your browser or graphics driver, then reload.')
else {
  ready()
  pose('fireball')
  frame()
}
