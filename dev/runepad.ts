import '@fontsource-variable/grenze-gotisch'
import { drawRune } from '../src/ui/runepad.ts'
import { FIRE, scoreRune } from '../src/rules/rune.ts'

document.body.style.cssText = 'margin:0;height:100vh;overflow:hidden;background:linear-gradient(#0b0a24,#1c1848 60%,#2e2560)'
const glyphs = Array.from({ length: Number(new URLSearchParams(location.search).get('n') ?? 1) }, () => FIRE)
const log: unknown[] = []
Object.assign(window, { log })
drawRune(document.body, glyphs, (index) => log.push({ stroke: index, at: Math.round(performance.now()) })).then((result) => {
  const ints = result.kind !== 'drawn' || result.strokes.flat().every((p) => Number.isInteger(p.x) && Number.isInteger(p.y))
  log.push({ kind: result.kind, at: Math.round(performance.now()), ints, left: document.querySelectorAll('dialog').length,
    ...(result.kind === 'drawn' && { ...scoreRune(glyphs, result.strokes), points: result.strokes.map((s) => s.length) }) })
})
