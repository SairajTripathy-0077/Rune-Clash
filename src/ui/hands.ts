// The player's hands: runes drawn as glowing ink, the guard button, and the keyboard.
import './hands.css'
import { GLYPHS, pathLength, recognise, type Point, type Tier } from '../rules/rune.ts'
import type { Element, Spell, Weight } from '../rules/spells.ts'
import type { DrawingEvents, Hands } from '../types.ts'
import { TYPE_ICON } from './icons.ts'

// Times are in seconds, lengths in CSS pixels.
const SNAP = 0.1
const FLY = 0.15
const CRUMBLE = 0.4
const FADE = 0.15
/** Holding a number key takes about as long as drawing the rune would. */
const HOLD: Record<Weight, number> = { quick: 0.45, normal: 0.8, grand: 1.4 }
/** Where the player's hand is on the screen, as a share of its size. */
const HAND = { x: 0.36, y: 0.56 }
const SPACING = 5
const MAX_SAMPLES = 400
const MAX_BITS = 140

type Ink = { edge: string; body: string; core: string; glow: string }
const VEILED: Ink = { edge: '#6a45d8', body: '#b9a8ff', core: '#ffffff', glow: '140 104 255' }
const SMOKE: Ink = { edge: '#2f2842', body: '#8d889b', core: '#cfc9dc', glow: '90 80 120' }
const INK: Record<Element, Ink> = {
  fire: { edge: '#f4480f', body: '#ff9a2b', core: '#fff3cf', glow: '255 104 24' },
  water: { edge: '#1450d2', body: '#3aa8ff', core: '#eafaff', glow: '36 116 255' },
  earth: { edge: '#7a5426', body: '#d9a63f', core: '#fff0c2', glow: '196 142 48' },
  air: { edge: '#17907c', body: '#8ff0c8', core: '#f4fff9', glow: '70 214 164' },
}

/** A botched rune keeps its colour but loses its fire. */
const DULL = Object.fromEntries(Object.entries(INK).map(([e, ink]) => [e, { ...ink, edge: SMOKE.edge, core: SMOKE.core, glow: SMOKE.glow }])) as Record<Element, Ink>
/** One for each element of a spell: double weaves are one colour. */
const inksOf = (spell: Spell, set = INK) => [...new Set(spell.weave)].map((e) => set[e])

type Line = { n: number; x: Float32Array; y: Float32Array; w: Float32Array; nx: Float32Array; ny: Float32Array }
type Bit = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; ink: Ink }
/** A finished stroke, on its way to the hand, to dust, or simply fading. */
type Trail = { end: 'fly' | 'crumble' | 'fade'; at: number; line: Line; to: Point[]; inks: Ink[]; tier: Tier; middle: Point }

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const easeOut = (t: number) => 1 - (1 - t) ** 3
const now = () => performance.now() / 1000
const swing = (amount: number) => (Math.random() - 0.5) * 2 * amount

const newLine = (): Line => {
  const [x, y, w, nx, ny] = Array.from({ length: 5 }, () => new Float32Array(MAX_SAMPLES))
  return { n: 0, x, y, w, nx, ny }
}
const copy = (l: Line): Line => ({ n: l.n, x: l.x.slice(), y: l.y.slice(), w: l.w.slice(), nx: l.nx.slice(), ny: l.ny.slice() })

/** A soft round light, painted once and stamped many times: far cheaper than shadowBlur. */
function light(rgb: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const g = canvas.getContext('2d')!
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  for (const [at, a] of [[0, 1], [0.2, 0.62], [0.4, 0.3], [0.6, 0.12], [0.8, 0.03], [1, 0]]) fade.addColorStop(at, `rgb(${rgb} / ${a})`)
  g.fillStyle = fade
  g.fillRect(0, 0, 64, 64)
  return canvas
}

/** Evenly spaced samples along a path. */
function spaced(path: Point[], count: number): Point[] {
  const step = pathLength(path) / (count - 1)
  let i = 1, passed = 0
  return Array.from({ length: count }, (_, s) => {
    let length = pathLength([path[i - 1], path[i]])
    while (passed + length < s * step && i < path.length - 1) {
      passed += length
      i++
      length = pathLength([path[i - 1], path[i]])
    }
    const t = length ? Math.min(1, (s * step - passed) / length) : 0
    return { x: mix(path[i - 1].x, path[i].x, t), y: mix(path[i - 1].y, path[i].y, t) }
  })
}

const middleOf = (points: Point[]): Point => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
})
const spreadOf = (points: Point[], m: Point) => Math.sqrt(points.reduce((sum, p) => sum + (p.x - m.x) ** 2 + (p.y - m.y) ** 2, 0) / points.length)

/** The true sign laid over a drawn one, sample by sample, whichever way round it was drawn. */
function trueShape(id: string, drawn: Point[]): Point[] {
  const glyph = GLYPHS[id], end = glyph.length - 1
  const closed = pathLength([glyph[0], glyph[end]]) < 1
  const at = middleOf(drawn), size = spreadOf(drawn, at)
  const lay = (path: Point[], count: number) => {
    const even = spaced(path, count), m = middleOf(even), scale = size / spreadOf(even, m)
    return even.map((p) => ({ x: at.x + (p.x - m.x) * scale, y: at.y + (p.y - m.y) * scale }))
  }
  const rough = spaced(drawn, 20)
  let best = glyph, least = Infinity
  for (let from = 0; from < end; from += closed ? 8 : end) {
    const turned = [...glyph.slice(from), ...glyph.slice(1, from + 1)]
    for (const path of [turned, turned.toReversed()]) {
      const off = lay(path, 20).reduce((sum, p, i) => sum + (p.x - rough[i].x) ** 2 + (p.y - rough[i].y) ** 2, 0)
      if (off < least) {
        least = off
        best = path
      }
    }
  }
  return lay(best, drawn.length)
}

export function createHands(root: HTMLElement): Hands {
  const layer = document.createElement('div')
  layer.className = 'hands'
  layer.hidden = true
  layer.innerHTML = `<canvas aria-hidden="true"></canvas>
    <button type="button" class="hold-guard" aria-label="Hold to block"><svg viewBox="0 0 64 64" aria-hidden="true"><path fill-rule="evenodd" d="${TYPE_ICON.ward}"/></svg></button>`
  root.prepend(layer)
  const canvas = layer.querySelector('canvas')!
  const shield = layer.querySelector('button')!
  const ctx = canvas.getContext('2d')!
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const lights = new Map([VEILED, SMOKE, ...Object.values(INK), ...Object.values(DULL)].map((ink) => [ink, light(ink.glow)]))
  const white = light('255 255 255')

  let book: Spell[] = []
  let on: DrawingEvents | null = null
  let listeners = new AbortController()

  // --- State ---
  let ratio = 1
  /** Everything grows with the screen. */
  let unit = 1
  let pointer: number | null = null
  let stroke: Point[] = []
  let widths: number[] = []
  let length = 0
  let lastMove = 0
  let leftDown = false
  /** A page being cast by holding its key. */
  let key: { page: number; code: string; at: number; path: Point[] } | null = null
  const guards = new Set<string>()
  const live = newLine()
  const shown = newLine()
  const trails: Trail[] = []
  const bits: Bit[] = []
  let raf = 0
  let lastFrame = 0
  // What the last frame painted: the only part that needs wiping.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity

  const resize = () => {
    ratio = Math.min(devicePixelRatio, 1.5)
    unit = Math.min(1.2, Math.max(0.62, Math.min(innerWidth, innerHeight) / 720))
    canvas.width = Math.round(innerWidth * ratio)
    canvas.height = Math.round(innerHeight * ratio)
  }

  // --- Painting ---
  const mark = (x: number, y: number, r: number) => {
    x0 = Math.min(x0, x - r)
    y0 = Math.min(y0, y - r)
    x1 = Math.max(x1, x + r)
    y1 = Math.max(y1, y + r)
  }
  const stamp = (sprite: HTMLCanvasElement, x: number, y: number, r: number, alpha: number) => {
    ctx.globalAlpha = clamp(alpha)
    ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2)
    mark(x, y, r)
  }

  /** Quadratic curves between midpoints: smooth, never overshoots, and ends exactly under the pointer. */
  const trace = (l: Line, path: Point[], width: number[], total: number) => {
    const last = path.length - 1
    const step = Math.max(SPACING, (total * 1.02) / (MAX_SAMPLES - 4))
    let at = 0
    l.n = 0
    for (let i = 0; i <= last; i++) {
      const p = path[i], a = path[Math.max(0, i - 1)], c = path[Math.min(last, i + 1)]
      const ax = (a.x + p.x) / 2, ay = (a.y + p.y) / 2, cx = (c.x + p.x) / 2, cy = (c.y + p.y) / 2
      const long = Math.hypot(p.x - ax, p.y - ay) + Math.hypot(cx - p.x, cy - p.y)
      for (; at < long && l.n < MAX_SAMPLES - 1; at += step) {
        const t = at / long, u = 1 - t
        l.x[l.n] = u * u * ax + 2 * u * t * p.x + t * t * cx
        l.y[l.n] = u * u * ay + 2 * u * t * p.y + t * t * cy
        l.w[l.n++] = width[i]
      }
      at -= long
    }
    l.x[l.n] = path[last].x
    l.y[l.n] = path[last].y
    l.w[l.n++] = width[last]
    turn(l)
  }
  const turn = (l: Line) => {
    for (let i = 0; i < l.n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(l.n - 1, i + 1)
      const x = l.x[b] - l.x[a], y = l.y[b] - l.y[a], long = Math.hypot(x, y) || 1
      l.nx[i] = -y / long
      l.ny[i] = x / long
    }
  }

  /** A pointed lick of light that rises slowly and drops away fast. */
  const lick = (at: number) => {
    const f = at - Math.floor(at)
    return f < 0.72 ? (f / 0.72) ** 2 : (1 - f) / 0.28
  }
  const band = (l: Line, from: number, to: number, tail: number, tip: number, wild: number, t: number) => {
    const edge = (i: number, side: number) => {
      const start = (i - from) / 8, end = (to - i) / 5
      const width = l.w[i] * Math.min(1, Math.sqrt(start), 0.3 + 0.7 * end) * mix(tail, tip, Math.exp(-end / 9))
      const x = l.nx[i] * side, y = l.ny[i] * side
      const push = wild ? wild * l.w[i] * Math.min(1, start, end) * (lick(i * 0.075 - t * 1.7) * 0.75 + lick(i * 0.043 + side * 0.4 - t * 1.1) * 0.8) : 0
      // Licks climb, whichever way the line runs.
      ctx.lineTo(l.x[i] + x * (width + push * 0.45 * Math.abs(x)), l.y[i] + y * width - push * Math.max(Math.abs(x) * 0.6, -y))
    }
    ctx.beginPath()
    for (let i = from; i <= to; i++) edge(i, 1)
    for (let i = to; i >= from; i--) edge(i, -1)
    ctx.fill()
    // A hard turn pinches the outline, so round it off.
    for (let i = from + 1; i < to - 5; i++) {
      if (l.nx[i] * l.nx[i - 1] + l.ny[i] * l.ny[i - 1] > 0.75) continue
      ctx.beginPath()
      ctx.arc(l.x[i], l.y[i], l.w[i] * tail, 0, 7)
      ctx.fill()
    }
  }

  /** One colour, or one blending into the next from left to right. */
  const blend = (left: number, right: number, inks: Ink[], part: 'edge' | 'body' | 'core') => {
    if (inks.length === 1) return inks[0][part]
    const g = ctx.createLinearGradient(left, 0, right, 0)
    inks.forEach((ink, i) => g.addColorStop(i / (inks.length - 1), ink[part]))
    return g
  }

  /** The living line. heat widens the white core everywhere; without it only the tip is white-hot. */
  const burn = (l: Line, inks: Ink[], alpha: number, heat: number, t: number) => {
    let left = Infinity, right = -Infinity
    for (let i = 0; i < l.n; i++) {
      left = Math.min(left, l.x[i])
      right = Math.max(right, l.x[i])
    }
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < l.n; i += 3) {
      const ink = inks[Math.round(((l.x[i] - left) / (right - left || 1)) * (inks.length - 1))]
      stamp(lights.get(ink)!, l.x[i], l.y[i], l.w[i] * (3.2 + heat), alpha * (0.15 + heat * 0.06))
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = alpha
    ctx.fillStyle = blend(left, right, inks, 'edge')
    band(l, 0, l.n - 1, 0.46, 0.58, 0.9 + heat * 0.5, t)
    ctx.fillStyle = blend(left, right, inks, 'body')
    band(l, 0, l.n - 1, 0.33, 0.48, 0.42 + heat * 0.3, t)
    ctx.fillStyle = blend(left, right, inks, 'core')
    band(l, 0, l.n - 1, 0.13 + heat * 0.08, 0.36, 0, t)
  }

  const shed = (x: number, y: number, vx: number, vy: number, life: number, ink: Ink) => {
    if (still.matches || bits.length >= MAX_BITS) return
    bits.push({ x, y, vx, vy, ink, age: 0, life: life * mix(0.6, 1.3, Math.random()), size: unit * mix(1.6, 4, Math.random()) })
  }
  const drawBits = (dt: number) => {
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineCap = 'round'
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]
      b.age += dt
      if (b.age >= b.life) {
        bits[i] = bits[bits.length - 1]
        bits.pop()
        continue
      }
      const left = 1 - b.age / b.life
      b.vx *= Math.exp(-dt * 2.6)
      b.vy = b.vy * Math.exp(-dt * 2.6) + 500 * dt
      b.x += b.vx * dt
      b.y += b.vy * dt
      ctx.globalAlpha = Math.min(1, left * 2)
      ctx.strokeStyle = left > 0.6 ? b.ink.core : b.ink.body
      ctx.lineWidth = b.size * (0.3 + left * 0.7)
      ctx.beginPath()
      ctx.moveTo(b.x, b.y)
      ctx.lineTo(b.x - b.vx * 0.03, b.y - b.vy * 0.03)
      ctx.stroke()
      mark(b.x, b.y, 8 + (Math.abs(b.vx) + Math.abs(b.vy)) * 0.03)
    }
  }

  const drawTip = (x: number, y: number, ink: Ink) => {
    ctx.globalCompositeOperation = 'lighter'
    stamp(lights.get(ink)!, x, y, 72 * unit, 0.8)
    stamp(white, x, y, 26 * unit, 1)
  }

  /** Returns false once it is over. */
  const drawTrail = (trail: Trail, time: number): boolean => {
    const { line, to, inks, tier, middle } = trail
    const age = time - trail.at
    const flicker = still.matches ? 0 : time
    if (trail.end === 'fade' || still.matches) {
      if (trail.end === 'fly') place(line, to, 1)
      if (age < (trail.end === 'fade' ? FADE : SNAP + FLY)) burn(line, inks, 1 - age / (SNAP + FLY), 0.3, 0)
      return age < (trail.end === 'fade' ? FADE : SNAP + FLY)
    }
    if (trail.end === 'crumble') {
      if (age >= CRUMBLE) return false
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1 - (age / CRUMBLE) ** 2
      for (let from = 0, c = 0; from < line.n - 3; from += 9, c++) {
        const to = Math.min(line.n - 1, from + 8)
        const x = Math.sin(c * 47.3) * 70 * age, y = (20 + 40 * Math.abs(Math.sin(c * 91.7))) * age + 420 * age * age
        const angle = Math.sin(c * 12.9) * age * 3, mid = (from + to) >> 1
        ctx.save()
        ctx.translate(line.x[mid] + x, line.y[mid] + y)
        ctx.rotate(angle)
        ctx.translate(-line.x[mid], -line.y[mid])
        ctx.fillStyle = SMOKE.edge
        band(line, from, to, 0.5, 0.5, 0, 0)
        ctx.fillStyle = SMOKE.body
        band(line, from, to, 0.3, 0.3, 0, 0)
        ctx.restore()
        mark(line.x[mid] + x, line.y[mid] + y, 60 * unit)
      }
      return true
    }
    if (age >= SNAP + FLY) return false
    const snap = easeOut(clamp(age / SNAP)), fly = clamp((age - SNAP) / FLY) ** 2
    const flare = (tier === 'perfect' ? 1 : tier === 'steady' ? 0.45 : 0) * (1 - snap * 0.6)
    place(line, to, snap)
    const size = mix(1, 0.1, fly)
    const x = mix(middle.x, innerWidth * HAND.x, fly), y = mix(middle.y, innerHeight * HAND.y, fly) - Math.sin(fly * Math.PI) * 40 * unit
    for (let i = 0; i < shown.n; i++) {
      shown.x[i] = x + (shown.x[i] - middle.x) * size
      shown.y[i] = y + (shown.y[i] - middle.y) * size
      shown.w[i] *= mix(1, 0.35, fly) * (1 + flare * 0.5)
    }
    burn(shown, inks, 1, 0.5 + flare, flicker)
    if (tier === 'perfect') {
      // An echo of the true shape rings outward.
      const out = 1 + (age / (SNAP + FLY)) * 0.4
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 1 - age / (SNAP + FLY)
      ctx.strokeStyle = '#ffd773'
      ctx.lineWidth = 4 * unit
      ctx.beginPath()
      for (const p of to) {
        const px = middle.x + (p.x - middle.x) * out, py = middle.y + (p.y - middle.y) * out
        ctx.lineTo(px, py)
        mark(px, py, 6)
      }
      ctx.stroke()
    }
    return true
  }
  /** Sets the shown line part of the way from how it was drawn to its true shape. */
  const place = (line: Line, to: Point[], amount: number) => {
    shown.n = line.n
    for (let i = 0; i < line.n; i++) {
      shown.x[i] = mix(line.x[i], to[i].x, amount)
      shown.y[i] = mix(line.y[i], to[i].y, amount)
      shown.w[i] = mix(line.w[i], 21 * unit, amount)
    }
    turn(shown)
  }

  const frame = () => {
    const time = now()
    const dt = Math.min(0.05, time - lastFrame)
    lastFrame = time
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    if (x1 > x0) ctx.clearRect(x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8)
    x0 = y0 = Infinity
    x1 = y1 = -Infinity

    if (key) {
      const { page, path } = key
      const done = clamp((time - key.at) / HOLD[book[page].weight])
      stroke = path.slice(0, Math.max(2, Math.ceil(path.length * done)))
      widths = stroke.map(() => 21 * unit)
      length = pathLength(stroke)
      if (done === 1) {
        key = null
        accept(page, 'steady', null)
      }
    }
    for (let i = trails.length - 1; i >= 0; i--) if (!drawTrail(trails[i], time)) trails.splice(i, 1)
    if (stroke.length) {
      trace(live, stroke, widths, length)
      const inks = key ? inksOf(book[key.page]) : [VEILED] // nobody knows yet what a drawn line will be
      burn(live, inks, 1, 0.25, still.matches ? 0 : time)
      const tip = stroke[stroke.length - 1]
      drawTip(tip.x, tip.y, inks.at(-1)!)
    }
    drawBits(dt)
    if (stroke.length || trails.length || bits.length) raf = requestAnimationFrame(frame)
    else {
      raf = 0
      canvas.style.visibility = 'hidden'
    }
  }
  const wake = () => {
    if (raf) return
    lastFrame = now()
    canvas.style.visibility = 'visible'
    raf = requestAnimationFrame(frame)
  }

  // --- Strokes ---
  const clear = () => {
    pointer = null
    key = null
    stroke = []
    widths = []
    length = 0
  }
  /** Hands the live stroke over to a trail, so the next one can start at once. */
  const leave = (end: Trail['end'], spell: Spell | null, tier: Tier) => {
    trace(live, stroke, widths, length)
    const line = copy(live)
    const drawn = Array.from({ length: line.n }, (_, i) => ({ x: line.x[i], y: line.y[i] }))
    const inks = spell ? inksOf(spell, tier === 'fizzle' ? DULL : INK) : [end === 'crumble' ? SMOKE : VEILED]
    trails.push({ end, at: now(), line, to: spell ? trueShape(spell.id, drawn) : drawn, inks, tier, middle: middleOf(drawn) })
    const burst = end === 'fade' ? 0 : tier === 'perfect' ? 46 : tier === 'steady' ? 22 : 12
    for (let i = 0; i < burst; i++) {
      const p = drawn[Math.floor(Math.random() * drawn.length)]
      const angle = Math.random() * 7, speed = (spell ? 120 + Math.random() * 420 : 60) * unit
      shed(p.x, p.y, Math.cos(angle) * speed, Math.sin(angle) * speed - 60, 0.45, inks[i % inks.length])
    }
    clear()
    wake()
  }
  const accept = (page: number, tier: Tier, accuracy: number | null) => {
    leave('fly', book[page], tier)
    on?.rune(page, tier, accuracy)
  }
  const abandon = () => {
    if (stroke.length > 1) leave('fade', null, 'steady')
    else clear()
  }

  const begin = (e: PointerEvent) => {
    if (pointer !== null) return
    abandon() // a rune being cast by key gives way to the hand
    pointer = e.pointerId
    layer.setPointerCapture(pointer)
    stroke = [{ x: e.clientX, y: e.clientY }]
    widths = [18 * unit]
    lastMove = e.timeStamp
    wake()
  }
  const addPoint = (e: PointerEvent) => {
    const p = { x: e.clientX, y: e.clientY }, tip = stroke[stroke.length - 1]
    const moved = Math.hypot(p.x - tip.x, p.y - tip.y)
    if (!moved) return
    const ms = Math.max(1, e.timeStamp - lastMove)
    lastMove = e.timeStamp
    const width = mix(widths[widths.length - 1], mix(26, 13, clamp(moved / ms / (2.4 * unit))) * unit, 1 - Math.exp(-ms / 45))
    // Tiny moves slide the tip instead of piling up points.
    const before = stroke[stroke.length - 2]
    if (before && Math.hypot(tip.x - before.x, tip.y - before.y) < 3) {
      stroke.pop()
      widths.pop()
      length -= Math.hypot(tip.x - before.x, tip.y - before.y)
      length += Math.hypot(p.x - before.x, p.y - before.y)
    } else length += moved
    stroke.push(p)
    widths.push(width)
    for (let d = Math.random() * 22; d < Math.min(moved, 90); d += 22) shed(p.x, p.y, swing(150), swing(150) - 50, 0.4, VEILED)
  }
  const finish = () => {
    // A tap is neither a rune nor a mistake.
    if (length < 24 * unit) return abandon()
    const found = recognise(stroke, book.map((s) => s.id))
    if (found) return accept(found.page, found.tier, found.accuracy)
    leave('crumble', null, 'fizzle')
    on?.slip()
  }

  // --- Guard ---
  const guard = (by: string, up: boolean) => {
    if (up === guards.has(by)) return
    if (up) {
      guards.add(by)
      if (guards.size === 1) abandon()
    } else guards.delete(by)
    shield.classList.toggle('held', guards.size > 0)
  }

  /** The numbers one to six cast without drawing. */
  const press = (page: number, code: string) => {
    if (pointer !== null || key || !book[page]) return
    const size = 300 * unit
    const at = { x: innerWidth / 2, y: innerHeight * 0.44 }
    key = { page, code, at: now(), path: GLYPHS[book[page].id].map((p) => ({ x: at.x + (p.x / 1000 - 0.5) * size, y: at.y + (p.y / 1000 - 0.5) * size })) }
    stroke = key.path.slice(0, 2)
    widths = stroke.map(() => 21 * unit)
    length = pathLength(stroke)
    wake()
  }

  const listen = () => {
    listeners = new AbortController()
    const { signal } = listeners
    layer.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') layer.classList.add('touch')
      if (e.target === shield || shield.contains(e.target as Node)) return
      if (e.pointerType === 'mouse') mouse(e)
      else begin(e)
    }, { signal })
    layer.addEventListener('pointermove', (e) => {
      if (e.pointerId === pointer) {
        const steps = e.getCoalescedEvents?.() ?? []
        for (const step of steps.length ? steps : [e]) addPoint(step)
      }
      if (e.pointerType === 'mouse') mouse(e)
    }, { signal })
    layer.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse') mouse(e)
      else if (e.pointerId === pointer) {
        addPoint(e)
        finish()
      }
    }, { signal })
    layer.addEventListener('pointercancel', (e) => {
      if (e.pointerId === pointer) abandon()
      if (e.pointerType === 'mouse') guard('mouse', leftDown = false)
    }, { signal })
    // While one mouse button is down, the others only show up as moves: read them all from the event itself.
    const mouse = (e: PointerEvent) => {
      const left = (e.buttons & 1) > 0
      if (left && !leftDown) begin(e)
      else if (!left && e.pointerId === pointer) finish()
      leftDown = left
      guard('mouse', (e.buttons & 2) > 0)
      if (e.buttons && !layer.hasPointerCapture(e.pointerId)) layer.setPointerCapture(e.pointerId)
    }

    shield.addEventListener('pointerdown', (e) => {
      shield.setPointerCapture(e.pointerId)
      guard('button', true)
    }, { signal })
    shield.addEventListener('lostpointercapture', () => guard('button', false), { signal })
    layer.addEventListener('contextmenu', (e) => e.preventDefault(), { signal })

    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return
      const number = /^(?:Digit|Numpad)([1-6])$/.exec(e.code)
      if (number && !e.repeat) press(Number(number[1]) - 1, e.code)
      if (e.code === 'Space' || e.key === 'Shift') {
        // Otherwise space would also press whichever button has the focus.
        e.preventDefault()
        guard(e.code, true)
      }
    }, { signal })
    addEventListener('keyup', (e) => {
      if (e.code === 'Space' && guards.has('Space')) e.preventDefault()
      guard(e.code, false)
      if (key?.code === e.code) abandon()
    }, { signal })
    addEventListener('blur', () => {
      abandon()
      leftDown = false
      for (const by of [...guards]) guard(by, false)
    }, { signal })
    addEventListener('resize', resize, { signal })
  }

  const close = () => {
    listeners.abort()
    cancelAnimationFrame(raf)
    raf = 0
    clear()
    leftDown = false
    for (const by of [...guards]) guard(by, false)
    trails.length = bits.length = 0
    layer.hidden = true
    canvas.style.visibility = 'hidden'
    on = null
  }

  return {
    open(pages, events) {
      close()
      book = pages
      on = events
      layer.classList.toggle('touch', matchMedia('(pointer: coarse)').matches)
      layer.hidden = false
      resize()
      listen()
    },
    close,
    get guard() { return guards.size > 0 },
    get drawing() {
      if (key) return Math.max(0.05, clamp((now() - key.at) / HOLD[book[key.page].weight]))
      return pointer === null ? 0 : Math.max(0.05, clamp(length / (900 * unit)))
    },
  }
}
