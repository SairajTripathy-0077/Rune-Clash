// ?b=ember,meteor picks the book. path(id, size, wobble, x, y) gives a rune to draw.
import { GLYPHS, type Point } from '../src/rules/rune.ts'
import { SPELLS, spellOf } from '../src/rules/spells.ts'
import { createHands } from '../src/ui/hands.ts'

document.body.style.cssText = 'margin:0;height:100vh;overflow:hidden;background:linear-gradient(#0b0a24,#1c1848 60%,#2e2560)'
const ids = (new URLSearchParams(location.search).get('b') ?? 'ember,fireball,ice-lance,stone-wall,maelstrom,meteor').split(',')
const hands = createHands(document.querySelector<HTMLElement>('#hud')!)
const log: string[] = []
const book = ids.map(spellOf)
hands.open(book, { rune: (page, tier, accuracy) => log.push(`${ids[page]} ${tier} ${accuracy}`), slip: () => log.push('slip') })
Object.assign(window, { hands, log, all: SPELLS.map((s) => s.id),
  path: (id: string, size: number, wobble: number, x: number, y: number): Point[] =>
    GLYPHS[id].map((p, i) => ({ x: x + (p.x / 1000 - 0.5) * size + Math.sin(i * 0.31) * wobble, y: y + (p.y / 1000 - 0.5) * size + Math.cos(i * 0.23) * wobble })),
})
