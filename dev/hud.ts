// HUD test page: a whole duel through the real rules. ?boot keeps the loading state, ?fatal shows the failure screen.
import { newDuel, resolve, type Cast, type DuelState } from '../src/rules/duel.ts'
import type { Tier } from '../src/rules/rune.ts'
import { SPELLS } from '../src/rules/spells.ts'
import { createHud, ready, showFatal } from '../src/ui/hud.ts'

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
canvas.width = innerWidth
canvas.height = innerHeight
const g = canvas.getContext('2d')!
const colors = ['#fff6d8', '#ff7a2e', '#54e0ff', '#e8b04a', '#ff4fa0']
for (let i = 0; i < 90; i++) {
  g.fillStyle = colors[i % 5]
  g.beginPath()
  g.arc((i * 337) % innerWidth, (i * 191) % innerHeight, 6 + ((i * 53) % 40), 0, 7)
  g.fill()
}

const hud = createHud(document.querySelector<HTMLElement>('#hud')!)
const cast = (id: string, tier: Tier = 'steady'): Cast => ({ spell: SPELLS.find((s) => s.id === id)!, tier })
const script: [Cast, Cast][] = [
  [cast('fireball', 'perfect'), cast('stone-wall')],
  [cast('whirlwind'), cast('healing-tide')],
  [cast('ice-lance', 'perfect'), cast('sandblast')],
  [cast('magma-shell'), cast('firestorm')],
  [cast('quagmire', 'perfect'), cast('whirlwind')],
  [cast('healing-tide'), cast('sandblast', 'fizzle')],
  [cast('firestorm', 'perfect'), cast('steam-veil')],
  [cast('quagmire'), null],
  [cast('fireball'), cast('fireball', 'perfect')],
  [cast('stone-wall'), cast('ice-lance')],
  [cast('meteor', 'perfect'), cast('maelstrom')],
]
const at = () => {
  const y = innerHeight * 0.55
  return [{ x: innerWidth * 0.24, y }, { x: innerWidth * 0.76, y }]
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let state: DuelState = newDuel()
const time = { left: 20, total: 20 }

const legal = (s: DuelState, casts: [Cast, Cast]) =>
  casts.map((c, i) => (c && c.spell.weave.some((e) => s.mages[i].spent.includes(e)) ? null : c)) as [Cast, Cast]

/** Play one scripted turn. A cast that would need a spent element becomes no spell. */
async function turn(): Promise<string> {
  if (state.mages.some((m) => m.health <= 0)) return 'over'
  const casts = legal(state, script[(state.turn - 1) % script.length])
  const result = resolve(state, casts)
  hud.countdown(null)
  hud.say('')
  hud.reveal(casts)
  await sleep(1500)
  for (const event of result.events.slice(2)) {
    hud.play(event, at()[event.type === 'outcome' ? 0 : (event as { side: 0 | 1 }).side])
    await sleep(100)
  }
  await sleep(300)
  state = result.state
  return JSON.stringify(result.events.slice(2))
}
function rest(): void {
  hud.show(state)
  hud.say('Choose two or three elements')
  hud.countdown(time)
}
/** No two damage numbers may cover each other. */
function overlaps(): number {
  const boxes = [...document.querySelectorAll<HTMLElement>('.pop')].map((p) => p.getBoundingClientRect())
  let n = 0
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i], boxes[j]]
      if (a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom - 2 && a.bottom > b.top + 2) n++
    }
  return n
}
Object.assign(window, {
  duel: {
    hud, turn, rest, overlaps, time,
    skip: async (n: number) => {
      for (let i = 0; i < n && !state.mages.some((m) => m.health <= 0); i++) state = resolve(state, legal(state, script[(state.turn - 1) % script.length])).state
      rest()
      return state
    },
    set: (turnNumber: number) => hud.show({ ...state, turn: turnNumber }),
    burst: () => {
      const p = at()[1]
      const health = [80, 74, 70, 68]
      health.forEach((h, i) => setTimeout(() => hud.play({ type: 'damage', side: 1, amount: [20, 6, 4, 2][i], health: h, source: (['spell', 'reflect', 'burn', 'crumble'] as const)[i] }, p), i * 100))
      setTimeout(() => hud.play({ type: 'heal', side: 1, amount: 8, health: 76 }, p), 400)
      setTimeout(() => hud.play({ type: 'status', side: 1, status: 'burn' }, p), 500)
      setTimeout(() => hud.play({ type: 'status', side: 1, status: 'jinx' }, p), 600)
      setTimeout(() => hud.play({ type: 'drain', side: 1, element: 'water' }, p), 700)
    },
  },
})

const query = new URLSearchParams(location.search)
if (query.has('boot')) {
  const page = new DOMParser().parseFromString(await (await fetch('/index.html')).text(), 'text/html')
  document.head.append(...page.querySelectorAll('style'))
  document.body.append(page.querySelector('#boot')!)
} else if (query.has('fatal')) showFatal('The 3D scene could not start. Try updating your browser or graphics driver, then reload.')
else {
  ready()
  rest()
}
