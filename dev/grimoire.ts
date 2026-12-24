// ?learn=meteor,maelstrom,wisp or browse. ?known=all or a number of pages.
import '../src/ui/hud.css'
import { STARTERS } from '../src/rules/ladder.ts'
import { GLYPHS } from '../src/rules/rune.ts'
import { SPELLS, spellOf } from '../src/rules/spells.ts'
import { createGrimoire } from '../src/ui/grimoire.ts'

document.body.style.cssText = 'margin:0;height:100vh;background:linear-gradient(#1a1050,#5a1a86 45%,#2b2f86 70%,#3d3a94) center/auto 100%'
const query = new URLSearchParams(location.search)
const more = SPELLS.map((s) => s.id).filter((id) => !STARTERS.includes(id)).slice(0, query.get('known') === 'all' ? 99 : Number(query.get('known') ?? 0))
const progress = { known: [...STARTERS, ...more], equipped: STARTERS.slice(0, Number(query.get('pages') ?? 6)), beaten: 0 }
const log: string[] = []
const note = (name: string) => (...args: unknown[]) => log.push([name, ...args].join(' '))
const book = createGrimoire(document.querySelector('#hud')!, { press: note('press'), learned: note('learned'), slip: note('slip'), verdict: note('verdict') })

/** Draw a rune on the open patch, as a slightly careless hand would. */
async function draw(id: string, slop = 14) {
  const patch = document.querySelector('.gr-field')!
  const box = patch.getBoundingClientRect()
  const send = (type: string, p: { x: number; y: number }, i: number) => patch.dispatchEvent(new PointerEvent(type, {
    pointerId: 1, bubbles: true, clientX: box.left + ((p.x + 110 + Math.sin(i / 5) * slop) / 1220) * box.width, clientY: box.top + ((p.y + 110 + Math.cos(i / 7) * slop) / 1220) * box.height,
  }))
  patch.setPointerCapture = () => {}
  GLYPHS[id].forEach((p, i) => send(i ? 'pointermove' : 'pointerdown', p, i))
  if (slop >= 0) send('pointerup', GLYPHS[id].at(-1)!, 0)
}
Object.assign(window, { log, progress, draw, press: (name: string) => document.querySelector<HTMLElement>(`[data-do="${name}"]`)!.click() })
const offered = query.get('learn')
;(offered ? book.learn(progress, offered.split(',').map(spellOf)) : book.browse(progress)).then(() => log.push('done'))
