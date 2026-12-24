import '@fontsource-variable/grenze-gotisch'
import { drawRune } from '../src/ui/runepad.ts'
import { GLYPHS, scoreRune } from '../src/rules/rune.ts'
import type { Element } from '../src/rules/spells.ts'

// ?w=water,earth picks the weave, ?t=8 the seconds left.
const q = new URLSearchParams(location.search)
document.body.style.cssText = 'margin:0;height:100vh;overflow:hidden;background:linear-gradient(#0b0a24,#1c1848 60%,#2e2560)'
const weave = (q.get('w') ?? 'fire').split(',') as Element[]
const time = { left: Number(q.get('t') ?? 600), total: 30 }
setInterval(() => { time.left = Math.max(0, time.left - 0.05) }, 50)
const log: unknown[] = []
Object.assign(window, { log, time, GLYPHS })
drawRune(document.body, weave, time, (index, accuracy) => log.push({ stroke: index, accuracy, at: Math.round(performance.now()) })).then((result) => {
  const ints = result.kind !== 'drawn' || result.strokes.flat().every((p) => Number.isInteger(p.x) && Number.isInteger(p.y))
  log.push({ kind: result.kind, at: Math.round(performance.now()), ints, open: document.querySelectorAll('dialog').length,
    ...(result.kind === 'drawn' && { ...scoreRune(weave.map((e) => GLYPHS[e]), result.strokes), points: result.strokes.map((s) => s.length) }) })
})
