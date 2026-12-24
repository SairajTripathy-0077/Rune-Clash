// HUD test page. ?boot keeps the real loading state up, ?fatal shows the failure screen.
import { createHud, showFatal } from '../src/ui/hud.ts'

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

const query = new URLSearchParams(location.search)
const hud = createHud(document.querySelector<HTMLElement>('#hud')!)
let casts = 0
const cast = () => casts++
Object.assign(window, { hud, offer: () => hud.offerCast(cast), casts: () => casts })

if (query.has('boot')) {
  const page = new DOMParser().parseFromString(await (await fetch('/index.html')).text(), 'text/html')
  document.head.append(...page.querySelectorAll('style'))
  document.body.append(page.querySelector('#boot')!)
} else if (query.has('fatal')) showFatal('The 3D scene could not start. Try updating your browser or graphics driver, then reload.')
else hud.offerCast(cast)

// assert-based self-check: one offer fires once
if (query.has('check')) {
  const button = document.querySelector<HTMLButtonElement>('.cast')!
  button.click()
  button.click()
  console.assert(casts === 1, 'double activation')
  hud.offerCast(null)
  console.assert(button.hidden, 'null hides')
  hud.offerCast(cast)
}
