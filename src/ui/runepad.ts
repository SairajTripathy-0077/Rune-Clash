import './runepad.css'
import { GLYPHS, GLYPH_SIZE, pathLength, scoreRune, type Point, type Tier } from '../rules/rune.ts'
import type { Element } from '../rules/spells.ts'
import type { Countdown, RuneResult } from '../types.ts'

// Everything on the canvas is drawn in glyph space (0-1000 across the pad), so a resize only changes one transform.
// Times are in seconds.
const GUIDE = 0.9
const GUIDE_FADE = 0.5
const SNAP = 0.2
const SHRINK = 0.3
const LEAVE = 0.12
const SLOT_SIZE = 0.058
const URGENT = 5
const HOLD = 1
const SLIP_FADE = 0.4
const SLIP_RATIO = 0.35
const DOTS = 7
const SPACING = 6
const MAX_SAMPLES = 900

/** How the edge of the line moves, and what flies off it. Speeds are in glyph units a second, y pointing down. */
type Paint = {
  kind: Element; edge: string; body: string; core: string; glow: string; hot: string
  bit: 'streak' | 'drop' | 'chip'; gravity: number; puffRise: number; puffSize: number
}
const PAINT: Record<Element, Paint> = {
  fire: { kind: 'fire', edge: '#f4480f', body: '#ff9a2b', core: '#fff3cf', glow: '255 104 24', hot: '255 214 140', bit: 'streak', gravity: 900, puffRise: -110, puffSize: 30 },
  water: { kind: 'water', edge: '#1450d2', body: '#3aa8ff', core: '#eafaff', glow: '36 116 255', hot: '150 224 255', bit: 'drop', gravity: 1500, puffRise: 30, puffSize: 26 },
  earth: { kind: 'earth', edge: '#6b4a26', body: '#d9a63f', core: '#fff0c2', glow: '196 142 48', hot: '255 222 146', bit: 'chip', gravity: 2300, puffRise: 60, puffSize: 48 },
  air: { kind: 'air', edge: '#17907c', body: '#8ff0c8', core: '#f4fff9', glow: '70 214 164', hot: '204 255 232', bit: 'streak', gravity: 0, puffRise: -10, puffSize: 24 },
}
/** A botched rune goes to smoke, whatever its element. */
const SMOKE = { edge: '#2f2842', body: '#8d889b', core: '#cfc9dc' }
const TIER: Record<Tier, { flare: number; bits: number; tighten: number }> = {
  perfect: { flare: 1, bits: 90, tighten: 1 },
  steady: { flare: 0.45, bits: 34, tighten: 0.85 },
  fizzle: { flare: 0, bits: 10, tighten: 0.3 },
}

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const easeOut = (t: number) => 1 - (1 - t) ** 3
const now = () => performance.now() / 1000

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

type Mote = { kind: 'bit' | 'ember' | 'puff'; paint: Paint; x: number; y: number; vx: number; vy: number; age: number; life: number; size: number }

export function drawRune(parent: HTMLElement, weave: Element[], time: Countdown, onStroke: (index: number, accuracy: number) => void): Promise<RuneResult> {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const glyphs = weave.map((element) => GLYPHS[element])
  const lights = Object.fromEntries(Object.values(PAINT).map(({ kind, glow, hot }) => [kind, { glow: light(glow), hot: light(hot) }])) as Record<Element, { glow: HTMLCanvasElement; hot: HTMLCanvasElement }>
  const coolLight = light('150 170 255')
  const emberLight = light('255 104 24')

  // A modal dialog gives focus trapping, focus return and Escape for free.
  const pad = document.createElement('dialog')
  pad.className = 'runepad'
  pad.ariaLabel = 'Draw the rune'
  pad.innerHTML = `<canvas aria-hidden="true"></canvas>
    <div class="runepad-foot">
      <p class="runepad-hint" role="status"></p>
      <button type="button" class="runepad-steady" aria-keyshortcuts="Space"><span>Hold to cast steadily</span><kbd aria-hidden="true">Space</kbd></button>
      <button type="button" class="runepad-cancel">Change spell</button>
    </div>`
  const canvas = pad.querySelector('canvas')!
  const hint = pad.querySelector('p')!
  const steady = pad.querySelector<HTMLButtonElement>('.runepad-steady')!
  const cancel = pad.querySelector<HTMLButtonElement>('.runepad-cancel')!
  const ctx = canvas.getContext('2d')!
  const paths = glyphs.map((glyph) => {
    const path = new Path2D()
    glyph.forEach((p, i) => {
      const next = glyph[Math.min(i + 1, glyph.length - 1)]
      path.quadraticCurveTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2)
    })
    return path
  })

  let scale = 1
  let left = 0
  let top = 0
  let ratio = 1
  const resize = () => {
    ratio = Math.min(devicePixelRatio, 2)
    const size = Math.min(innerHeight * 0.68, innerWidth * 0.88)
    scale = size / GLYPH_SIZE
    left = (innerWidth - size) / 2
    top = (innerHeight - size) / 2
    canvas.width = Math.round(innerWidth * ratio)
    canvas.height = Math.round(innerHeight * ratio)
  }

  // --- State ---
  let index = 0
  let guideAt = now()
  let guideEnd = guideAt + GUIDE
  let pointer: number | null = null
  let stroke: Point[] = []
  let widths: number[] = []
  let lastMove = 0
  let hover: Point | null = null
  let slipAt = 0
  let snapAt = 0
  let holdAt = 0
  let fill = 0
  let ending: { at: number; result: RuneResult } | null = null
  const strokes: Point[][] = []
  const slots: { at: number; tier: Tier }[] = []
  const lit = new Float32Array(DOTS)

  const say = (problem = '') => {
    const name = weave[index][0].toUpperCase() + weave[index].slice(1)
    hint.textContent = problem || `${name}, ${index + 1} of ${weave.length}. Trace it in one stroke.`
  }
  const showGuide = () => {
    guideAt = now()
    guideEnd = guideAt + GUIDE
    lit.fill(0)
  }

  // --- Ribbon: evenly spaced samples of a smooth curve through a path ---
  const rx = new Float32Array(MAX_SAMPLES)
  const ry = new Float32Array(MAX_SAMPLES)
  const rw = new Float32Array(MAX_SAMPLES)
  const nx = new Float32Array(MAX_SAMPLES)
  const ny = new Float32Array(MAX_SAMPLES)
  let n = 0

  /** Quadratic curves between midpoints: smooth, never overshoots, and still ends exactly under the pointer. */
  const trace = (path: Point[], width: number[] | number) => {
    const w = (i: number) => (typeof width === 'number' ? width : width[i])
    const last = path.length - 1
    const step = Math.max(SPACING, (pathLength(path) * 1.02) / (MAX_SAMPLES - 4))
    let at = 0
    n = 0
    for (let i = 0; i <= last; i++) {
      const p = path[i]
      const a = path[Math.max(0, i - 1)]
      const c = path[Math.min(last, i + 1)]
      const ax = (a.x + p.x) / 2, ay = (a.y + p.y) / 2, cx = (c.x + p.x) / 2, cy = (c.y + p.y) / 2
      const length = Math.hypot(p.x - ax, p.y - ay) + Math.hypot(cx - p.x, cy - p.y)
      for (; at < length && n < MAX_SAMPLES - 1; at += step) {
        const t = at / length, u = 1 - t
        rx[n] = u * u * ax + 2 * u * t * p.x + t * t * cx
        ry[n] = u * u * ay + 2 * u * t * p.y + t * t * cy
        rw[n++] = w(i)
      }
      at -= length
    }
    rx[n] = path[last].x
    ry[n] = path[last].y
    rw[n++] = w(last)
  }

  /** Pull the traced ribbon toward the true shape, matching whichever direction it was drawn in. */
  const tighten = (glyph: Point[], amount: number) => {
    const end = glyph.length - 1
    const flip = Math.hypot(rx[0] - glyph[0].x, ry[0] - glyph[0].y) > Math.hypot(rx[0] - glyph[end].x, ry[0] - glyph[end].y)
    const total = pathLength(glyph)
    let i = 0
    let passed = 0
    for (let s = 0; s < n; s++) {
      const target = (s / Math.max(1, n - 1)) * total
      let a = glyph[flip ? end - i : i], b = glyph[flip ? end - i - 1 : i + 1]
      let length = Math.hypot(b.x - a.x, b.y - a.y)
      while (passed + length < target && i < end - 1) {
        passed += length
        i++
        a = b
        b = glyph[flip ? end - i - 1 : i + 1]
        length = Math.hypot(b.x - a.x, b.y - a.y)
      }
      const t = clamp((target - passed) / length)
      rx[s] = mix(rx[s], mix(a.x, b.x, t), amount)
      ry[s] = mix(ry[s], mix(a.y, b.y, t), amount)
    }
  }

  /** A pointed flame that rises slowly and drops away fast. */
  const tongue = (at: number) => {
    const f = at - Math.floor(at)
    return f < 0.72 ? (f / 0.72) ** 2.2 : ((1 - f) / 0.28) ** 1.6
  }

  /** A fixed random number per step: rock does not flicker. */
  const chunk = (at: number) => Math.abs(Math.sin(Math.floor(at) * 91.7) * 437.5) % 1

  /** How far the edge reaches out at a sample, in line widths. */
  const reach = (kind: Element, i: number, side: number, t: number) => {
    if (kind === 'fire') return tongue(i * 0.045 - t * 1.7) * 0.75 + tongue(i * 0.026 + side * 0.4 - t * 1.1) * 0.8
    if (kind === 'water') return (0.5 + 0.5 * Math.sin(i * 0.1 - t * 7 + side)) * 0.42 + (0.5 + 0.5 * Math.sin(i * 0.043 - t * 4.5 - side * 2)) * 0.4
    if (kind === 'earth') return chunk(i / 9 + side * 31) * 0.85
    return tongue(i * 0.02 - t * 1.9 + side * 0.25) * 0.75
  }

  const band = (kind: Element, tail: number, tip: number, wild: number, colour: string, t: number) => {
    const edge = (i: number, side: number) => {
      const from = i / 12, to = (n - 1 - i) / 8
      const width = rw[i] * Math.min(1, Math.sqrt(from), 0.3 + 0.7 * to) * mix(tail, tip, Math.exp(-to / 9))
      const x = nx[i] * side, y = ny[i] * side
      const push = wild * rw[i] * Math.min(1, from, to) * reach(kind, i, side, t)
      // Flames climb whichever way the line runs; everything else pushes straight out from it.
      if (kind === 'fire') ctx.lineTo(rx[i] + x * (width + push * 0.45 * Math.abs(x)), ry[i] + y * width - push * Math.max(Math.abs(x) * 0.6, -y))
      else ctx.lineTo(rx[i] + x * (width + push * 0.6), ry[i] + y * (width + push * 0.6))
    }
    ctx.fillStyle = colour
    ctx.beginPath()
    for (let i = 0; i < n; i++) edge(i, 1)
    for (let i = n - 1; i >= 0; i--) edge(i, -1)
    ctx.fill()
    // A hard turn pinches the outline, so round it off.
    for (let i = 1; i < n - 8; i++) {
      if (nx[i] * nx[i - 1] + ny[i] * ny[i - 1] > 0.75) continue
      ctx.beginPath()
      ctx.arc(rx[i], ry[i], rw[i] * tail, 0, 7)
      ctx.fill()
    }
  }

  /** Thin threads of wind weaving round the line. */
  const threads = (colour: string, alpha: number, t: number) => {
    ctx.strokeStyle = colour
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.lineWidth = 5
    ctx.globalAlpha = alpha * 0.8
    ctx.beginPath()
    for (const strand of [0, 2.1, 4.2]) {
      for (let i = 0; i < n; i += 2) {
        const away = Math.sin(i * 0.045 - t * 6 + strand) * rw[i] * 1.15 * Math.min(1, i / 20)
        const x = rx[i] + nx[i] * away, y = ry[i] + ny[i] * away
        // Broken into gusts, so they read as streaks and not as rails.
        if (i === 0 || Math.sin(i * 0.05 - t * 9 + strand * 3) < -0.2) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
    }
    ctx.stroke()
  }

  const stamp = (sprite: HTMLCanvasElement, x: number, y: number, r: number, alpha: number) => {
    ctx.globalAlpha = clamp(alpha)
    ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2)
  }

  /** The living line itself. heat widens the white core everywhere; without it only the tip is white-hot. */
  const burn = (paint: Paint, tier: Tier | null, alpha: number, heat: number, t: number) => {
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1)
      const x = rx[b] - rx[a], y = ry[b] - ry[a], length = Math.hypot(x, y) || 1
      nx[i] = -y / length
      ny[i] = x / length
    }
    const { kind } = paint
    const { edge, body, core } = tier === 'fizzle' ? SMOKE : paint
    const thin = kind === 'air' ? 0.72 : 1
    ctx.globalCompositeOperation = 'lighter'
    if (tier !== 'fizzle') for (let i = 0; i < n; i += 3) stamp(lights[kind].glow, rx[i], ry[i], 50 + rw[i] * (2 + heat), alpha * (0.12 + heat * 0.05))
    ctx.globalCompositeOperation = 'source-over'
    if (kind === 'air') threads(body, alpha, t)
    ctx.globalAlpha = alpha
    band(kind, 0.48 * thin, 0.6 * thin, 1.15 + heat * 0.5, edge, t)
    band(kind, 0.33 * thin, 0.48 * thin, 0.55 + heat * 0.3, body, t)
    band(kind, (0.12 + heat * 0.08) * thin, 0.34 * thin, 0, core, t)
    ctx.globalAlpha = 1
  }

  // --- What flies off the line ---
  const motes: Mote[] = []
  const shed = (kind: Mote['kind'], x: number, y: number, vx: number, vy: number, life: number, size: number) => {
    if (!calm && motes.length < 320) motes.push({ kind, paint: PAINT[weave[index]], x, y, vx, vy, age: 0, life: life * mix(0.6, 1.3, Math.random()), size: size * mix(0.6, 1.3, Math.random()) })
  }
  const swing = (amount: number) => (Math.random() - 0.5) * 2 * amount
  let bitDue = 0
  let puffDue = 0
  /** Let go of embers, drops, chips or wisps all along the traced ribbon. */
  const smoulder = (dt: number, amount: number) => {
    const { kind, puffSize, puffRise } = PAINT[weave[index]]
    for (bitDue += dt * (4 + n * 0.055) * amount; bitDue > 1; bitDue--) {
      const i = Math.floor(Math.random() * n)
      const x = rx[i] + swing(14), y = ry[i]
      if (kind === 'fire') shed('ember', x, y, swing(40), -50 - Math.random() * 90, 1.1, 5)
      else if (kind === 'air') shed('bit', x, y + swing(30), 500 + Math.random() * 500, swing(60), 0.4, 4)
      else shed('bit', x, y + 14, swing(50), kind === 'water' ? 20 : 60, 0.55, 7)
    }
    for (puffDue += dt * n * 0.2 * amount; puffDue > 1; puffDue--) {
      const i = Math.floor(Math.random() * n)
      shed('puff', rx[i] + swing(8), ry[i] - 6, swing(20), puffRise, 0.42, puffSize)
    }
  }
  const moveMotes = (dt: number) => {
    for (let i = motes.length - 1; i >= 0; i--) {
      const m = motes[i]
      m.age += dt
      if (m.age >= m.life) {
        motes[i] = motes[motes.length - 1]
        motes.pop()
        continue
      }
      const drag = Math.exp(-dt * (m.kind === 'bit' ? 2.6 : 0.8))
      m.vx = m.vx * drag + (m.kind === 'ember' ? Math.sin(m.age * 7 + m.size * 9) * 160 * dt : 0)
      m.vy = m.vy * drag + (m.kind === 'bit' ? m.paint.gravity : -60) * dt
      m.x += m.vx * dt
      m.y += m.vy * dt
    }
  }
  const drawPuffs = () => {
    ctx.globalCompositeOperation = 'lighter'
    for (const m of motes) if (m.kind === 'puff') stamp(lights[m.paint.kind].glow, m.x, m.y, m.size * (1.4 - m.age / m.life), (1 - m.age / m.life) * 0.5)
  }
  const drawBits = () => {
    ctx.lineCap = 'round'
    for (const m of motes) {
      const left = 1 - m.age / m.life
      const { kind, bit, edge, body, core } = m.paint
      if (m.kind === 'ember') {
        const glow = Math.min(1, left * 2, m.age * 8)
        ctx.globalCompositeOperation = 'lighter'
        stamp(lights[kind].glow, m.x, m.y, m.size * 3.4, glow * 0.7)
        stamp(lights[kind].hot, m.x, m.y, m.size * 1.3, glow)
      } else if (m.kind === 'bit') {
        ctx.globalAlpha = Math.min(1, left * 2.5)
        ctx.globalCompositeOperation = bit === 'streak' ? 'lighter' : 'source-over'
        ctx.beginPath()
        if (bit === 'streak') {
          const long = kind === 'air' ? 0.085 : 0.03
          ctx.strokeStyle = left > 0.65 ? core : left > 0.35 ? body : edge
          ctx.lineWidth = m.size * (0.3 + left * 0.7) * (kind === 'air' ? 0.7 : 1)
          ctx.moveTo(m.x, m.y)
          ctx.lineTo(m.x - m.vx * long, m.y - m.vy * long)
          ctx.stroke()
        } else if (bit === 'drop') {
          ctx.fillStyle = body
          ctx.arc(m.x, m.y, m.size * (0.5 + left * 0.6), 0, 7)
          ctx.fill()
          ctx.fillStyle = core
          ctx.beginPath()
          ctx.arc(m.x - m.size * 0.25, m.y - m.size * 0.3, m.size * 0.35, 0, 7)
          ctx.fill()
        } else {
          const turn = m.size * 5 + m.age * m.vx * 0.02
          for (let c = 0; c < 4; c++) {
            const r = m.size * (c % 2 ? 1.5 : 1)
            ctx.lineTo(m.x + Math.cos(turn + c * 1.6) * r, m.y + Math.sin(turn + c * 1.6) * r)
          }
          ctx.closePath()
          ctx.fillStyle = m.size > 7 ? edge : body
          ctx.fill()
        }
      }
    }
  }

  // --- Input ---
  const addPoint = (e: PointerEvent) => {
    const p = { x: Math.round((e.clientX - left) / scale), y: Math.round((e.clientY - top) / scale) }
    const tip = stroke.at(-1)
    if (!tip) {
      stroke = [p]
      widths = [40]
      lastMove = e.timeStamp
      return
    }
    const moved = Math.hypot(p.x - tip.x, p.y - tip.y)
    if (!moved) return
    const ms = Math.max(1, e.timeStamp - lastMove)
    lastMove = e.timeStamp
    const width = mix(widths.at(-1)!, mix(54, 24, clamp(moved / ms / 4.5)), 1 - Math.exp(-ms / 45))
    // Tiny moves slide the tip instead of piling up points.
    const before = stroke.at(-2)
    if (before && Math.hypot(tip.x - before.x, tip.y - before.y) < 7) {
      stroke.pop()
      widths.pop()
    }
    stroke.push(p)
    widths.push(width)
    for (let d = Math.random() * 16; d < Math.min(moved, 200); d += 16) {
      const t = d / moved
      const pull = Math.min(700, (moved / ms) * 160) / moved
      shed('bit', mix(tip.x, p.x, t), mix(tip.y, p.y, t), (p.x - tip.x) * pull * Math.random() + swing(260), (p.y - tip.y) * pull * Math.random() + swing(260) - 120, 0.45, 6)
    }
  }

  const slip = (message: string) => {
    pointer = null
    slipAt = now()
    showGuide()
    say(message)
  }

  const nextGlyph = () => {
    snapAt = 0
    stroke = []
    slots[index].at = now()
    index++
    showGuide()
    say()
  }

  const accept = () => {
    const { tier, accuracy } = scoreRune([glyphs[index]], [stroke])
    pointer = null
    snapAt = now()
    strokes.push(stroke)
    slots.push({ at: Infinity, tier })
    trace(stroke, widths)
    for (let i = 0; i < TIER[tier].bits; i++) {
      const at = Math.floor(Math.random() * n)
      const angle = Math.random() * 7, speed = tier === 'fizzle' ? 80 : 250 + Math.random() * 800
      shed('bit', rx[at], ry[at], Math.cos(angle) * speed, Math.sin(angle) * speed - 150, 0.55, 7)
    }
    if (index === glyphs.length - 1) ending = { at: snapAt + SNAP + LEAVE, result: { kind: 'drawn', strokes } }
    onStroke(index, accuracy)
  }

  const listeners = new AbortController()
  const { signal } = listeners

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || pointer !== null || holdAt || ending) return
    // Pressing during the snap starts the next glyph at once, so a quick hand never loses a stroke.
    if (snapAt) nextGlyph()
    pointer = e.pointerId
    canvas.setPointerCapture(pointer)
    slipAt = 0
    stroke = []
    say()
    guideEnd = Math.min(guideEnd, now())
    addPoint(e)
  }, { signal })
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch') hover = { x: (e.clientX - left) / scale, y: (e.clientY - top) / scale }
    if (e.pointerId !== pointer) return
    const batch = e.getCoalescedEvents?.() ?? []
    for (const step of batch.length ? batch : [e]) addPoint(step)
  }, { signal })
  canvas.addEventListener('pointerleave', () => { hover = null }, { signal })
  canvas.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pointer) return
    addPoint(e)
    if (pathLength(stroke) < pathLength(glyphs[index]) * SLIP_RATIO) slip('Too short. Trace the whole shape.')
    else accept()
  }, { signal })
  canvas.addEventListener('pointercancel', (e) => { if (e.pointerId === pointer) slip('Interrupted. Trace it again.') }, { signal })

  const hold = () => { if (pointer === null && !ending && !holdAt) holdAt = now() }
  const release = () => { holdAt = 0 }
  steady.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    steady.setPointerCapture(e.pointerId)
    hold()
  }, { signal })
  steady.addEventListener('lostpointercapture', release, { signal })
  // Screen readers and voice control click without holding: count it as a full hold.
  steady.addEventListener('click', (e) => { if (e.detail === 0) hold() }, { signal })
  const isHoldKey = (e: KeyboardEvent) =>
    (e.code === 'Space' && document.activeElement !== cancel) || (e.key === 'Enter' && document.activeElement === steady)
  addEventListener('keydown', (e) => {
    if (!isHoldKey(e)) return
    e.preventDefault()
    if (!e.repeat) hold()
  }, { signal })
  addEventListener('keyup', (e) => {
    if (!isHoldKey(e)) return
    e.preventDefault()
    release()
  }, { signal })
  addEventListener('blur', () => {
    release()
    if (pointer !== null) slip('Interrupted. Trace it again.')
  }, { signal })
  addEventListener('resize', resize, { signal })
  pad.addEventListener('contextmenu', (e) => e.preventDefault(), { signal })

  // --- Drawing ---
  const line = (path: Path2D, colour: string, layers: [width: number, alpha: number][], alpha: number) => {
    ctx.strokeStyle = colour
    ctx.lineCap = ctx.lineJoin = 'round'
    for (const [width, a] of layers) {
      ctx.lineWidth = width
      ctx.globalAlpha = a * alpha
      ctx.stroke(path)
    }
  }

  // The turn clock owns the top centre of a wide screen, so there the slots sit beside the pad.
  const slotAt = (i: number) => {
    const wide = innerWidth > innerHeight
    const angle = (i - (weave.length - 1) / 2) * 0.21 * (wide ? -1 : 1) - (wide ? Math.PI / 2 : 0)
    return { x: 500 + Math.sin(angle) * 600, y: 500 - Math.cos(angle) * 600 }
  }

  const drawSlots = (t: number) => {
    ctx.globalCompositeOperation = 'source-over'
    const middle = innerWidth > innerHeight ? Math.PI : -Math.PI / 2
    ctx.strokeStyle = '#0c0820'
    ctx.globalAlpha = 1
    for (const [colour, width] of [['#0c0820', 11], ['#e8b04a', 4]] as const) {
      ctx.strokeStyle = colour
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.arc(500, 500, 600, middle - 0.105 * weave.length - 0.06, middle + 0.105 * weave.length + 0.06)
      ctx.stroke()
    }
    for (let i = 0; i < weave.length; i++) {
      const { x, y } = slotAt(i)
      const paint = PAINT[weave[i]]
      const landed = slots[i] ? t - slots[i].at - SHRINK : -1
      const { body, core } = slots[i]?.tier === 'fizzle' ? SMOKE : paint
      const now = i === index
      if (landed >= 0 && slots[i].tier !== 'fizzle') {
        ctx.globalCompositeOperation = 'lighter'
        stamp(lights[paint.kind].glow, x, y, 105, 0.5 + Math.exp(-landed * 6) * 0.5)
        ctx.globalCompositeOperation = 'source-over'
      }
      ctx.globalAlpha = 1
      for (const [r, colour] of [[57, '#0c0820'], [51, landed >= 0 ? body : now ? '#f2e6cf' : '#e8b04a'], [now ? 43 : 46, '#0c0820'], [now ? 40 : 43, '#1d1538']] as const) {
        ctx.beginPath()
        ctx.arc(x, y, r, 0, 7)
        ctx.fillStyle = colour
        ctx.fill()
      }
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(SLOT_SIZE, SLOT_SIZE)
      ctx.translate(-500, -500)
      line(paths[i], landed >= 0 ? body : paint.body, [[landed >= 0 ? 150 : 90, 1]], landed >= 0 ? 1 : now ? 0.85 : 0.5)
      if (landed >= 0) line(paths[i], core, [[60, 1]], 1)
      ctx.restore()
    }
  }

  /** The last seconds burn down round the pad like a fuse, outside the drawing itself. */
  const drawFuse = (t: number) => {
    if (time.left > URGENT || time.left <= 0) return
    const alpha = clamp((URGENT - time.left) * 3)
    const start = -Math.PI / 2
    const end = start + (time.left / URGENT) * Math.PI * 2
    const beat = calm ? 0 : (time.left % 1) ** 3
    ctx.globalCompositeOperation = 'source-over'
    ctx.lineCap = 'butt'
    for (const [colour, width, a] of [['#0c0820', 15, 0.75], ['#ff4a24', 7 + beat * 5, 1]] as const) {
      ctx.globalAlpha = alpha * a
      ctx.strokeStyle = colour
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.arc(500, 500, 548, start, end)
      ctx.stroke()
    }
    ctx.globalCompositeOperation = 'lighter'
    const x = 500 + Math.cos(end) * 548, y = 500 + Math.sin(end) * 548
    stamp(emberLight, x, y, 75 + (calm ? 0 : Math.sin(t * 40) * 8), alpha)
    stamp(lights.fire.hot, x, y, 26, alpha)
  }

  const COOL_LAYERS: [number, number][] = [[58, 0.03], [46, 0.035], [35, 0.04], [25, 0.06], [16, 0.12], [6, 0.95]]
  const drawGuide = (t: number) => {
    const age = t - guideAt
    const paint = PAINT[weave[index]]
    const { glow, hot } = lights[paint.kind]
    const visible = Math.min(clamp(age / 0.2), 1 - clamp((t - guideEnd) / GUIDE_FADE))
    const path = paths[index]
    trace(glyphs[index], 30)
    const total = pathLength(glyphs[index])
    ctx.globalCompositeOperation = 'lighter'
    if (visible > 0) {
      const reveal = calm ? 1 : easeOut(clamp(age / 0.55))
      ctx.setLineDash([total * reveal, total * 2])
      line(path, '#b9c5ff', COOL_LAYERS, visible)
      if (!calm) {
        // A glint runs ahead along the shape.
        ctx.setLineDash([130, total * 2])
        ctx.lineDashOffset = -total * clamp(age / GUIDE) + 65
        line(path, '#ffffff', [[30, 0.14], [12, 0.7]], visible)
        ctx.lineDashOffset = 0
      }
      ctx.setLineDash([])
    }

    const dots = clamp(age / 0.4) * (snapAt ? 0 : 1)
    for (let d = 0; d < DOTS; d++) {
      const i = Math.round((d / (DOTS - 1)) * (n - 1))
      const x = rx[i], y = ry[i]
      if (!lit[d] && stroke.length && !slipAt) {
        const tip = stroke.at(-1)!
        if (Math.hypot(tip.x - x, tip.y - y) < 75) lit[d] = t
      }
      const pop = lit[d] ? Math.exp(-(t - lit[d]) * 5) : 0
      // A dot the fire has reached flares up and burns away.
      const alpha = lit[d] ? pop : dots
      stamp(lit[d] ? glow : coolLight, x, y, 34 + pop * 70, alpha * 0.6)
      ctx.globalAlpha = alpha
      ctx.fillStyle = lit[d] ? paint.core : '#dfe5ff'
      ctx.beginPath()
      ctx.arc(x, y, 8 + pop * 9, 0, 7)
      ctx.fill()
    }

    if (pointer === null && !snapAt) {
      const wave = calm ? 0.45 : (t * 0.9) % 1
      const { x, y } = glyphs[index][0]
      stamp(hot, x, y, 80, dots * 0.6)
      ctx.strokeStyle = paint.body
      ctx.lineWidth = 6 * (1 - wave * 0.7)
      ctx.globalAlpha = dots * clamp((1 - wave) * 1.2)
      ctx.beginPath()
      ctx.arc(x, y, 24 + wave * 46, 0, 7)
      ctx.stroke()
      ctx.globalAlpha = dots
      ctx.fillStyle = paint.core
      ctx.beginPath()
      ctx.arc(x, y, 17, 0, 7)
      ctx.fill()
    }

    if (fill > 0) {
      n = Math.max(2, Math.round(fill * n))
      burn(paint, null, 1, 0, calm ? 0 : t)
      drawTip(rx[n - 1], ry[n - 1], 0.8)
    }
  }

  const drawTip = (x: number, y: number, size: number) => {
    const { glow, hot } = lights[weave[index]]
    ctx.globalCompositeOperation = 'lighter'
    stamp(glow, x, y, 150 * size, 0.75)
    stamp(hot, x, y, 62 * size, 1)
    stamp(hot, x, y, 30 * size, 1)
  }

  let raf = 0
  let lastFrame = now()
  const frame = () => {
    raf = requestAnimationFrame(frame)
    const t = now()
    const dt = Math.min(0.05, t - lastFrame)
    lastFrame = t
    const flicker = calm ? 0 : t

    if (snapAt && !ending && t - snapAt >= SNAP) nextGlyph()
    if (slipAt && t - slipAt >= SLIP_FADE) {
      slipAt = 0
      stroke = []
    }
    const before = fill
    fill = holdAt ? clamp((t - holdAt) / HOLD) : ending ? fill : Math.max(0, fill - dt * 5)
    if (fill !== before) steady.style.setProperty('--fill', String(fill))
    if (fill === 1 && !ending) ending = { at: t + LEAVE, result: { kind: 'steady' } }
    if (time.left <= 0 && !ending) {
      pointer = null
      holdAt = 0
      ending = { at: t + LEAVE, result: { kind: 'timeout' } }
    }
    if (ending) {
      if (t >= ending.at) return finish(ending.result)
      pad.style.opacity = String(clamp((ending.at - t) / LEAVE))
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.setTransform(scale * ratio, 0, 0, scale * ratio, left * ratio, top * ratio)
    drawSlots(t)
    drawFuse(t)
    drawGuide(t)
    moveMotes(dt)

    // The accepted glyph flying to its slot, while the next one is already open for drawing.
    const flying = index > 0 ? slots[index - 1] : null
    const flight = flying ? (t - flying.at) / SHRINK : 1
    if (flying && flight < 1 && !calm) {
      const k = flight * flight * (3 - 2 * flight)
      const to = slotAt(index - 1)
      const size = mix(1, SLOT_SIZE, k)
      ctx.save()
      ctx.translate(mix(500, to.x, k), mix(500, to.y, k))
      ctx.scale(size, size)
      ctx.translate(-500, -500)
      trace(glyphs[index - 1], mix(44, 120, k))
      burn(PAINT[weave[index - 1]], flying.tier, 1, 0.5, flicker)
      ctx.restore()
    }

    const paint = PAINT[weave[index]]
    if (stroke.length) {
      trace(stroke, widths)
      if (snapAt) {
        const { tier } = slots[index]
        const feel = TIER[tier]
        const k = clamp((t - snapAt) / SNAP)
        const flare = feel.flare * (1 - k) ** 1.5
        tighten(glyphs[index], feel.tighten * easeOut(clamp(k * 1.5)))
        for (let i = 0; i < n; i++) rw[i] = mix(rw[i], 44, easeOut(k)) * (1 + flare * 0.7)
        drawPuffs()
        burn(paint, tier, 1, 0.5 + flare * 1.5, flicker)
        if (feel.flare && !calm) {
          // An echo of the true shape rings outward.
          const size = 1 + easeOut(k) * 0.22 * (0.5 + feel.flare)
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          ctx.translate(500, 500)
          ctx.scale(size, size)
          ctx.translate(-500, -500)
          line(paths[index], tier === 'perfect' ? '#ffd773' : paint.body, [[40, 0.1], [24, 0.18], [7, 0.8]], (1 - k) * (0.3 + feel.flare * 0.7))
          ctx.restore()
        }
      } else {
        const alpha = slipAt ? 1 - clamp((t - slipAt) / SLIP_FADE) : 1
        smoulder(dt, alpha)
        drawPuffs()
        burn(paint, null, alpha, 0, flicker)
        const tip = stroke.at(-1)!
        if (pointer !== null) drawTip(tip.x, tip.y, calm ? 1 : 1 + Math.sin(t * 31) * 0.08)
      }
    } else {
      drawPuffs()
      if (hover && !holdAt && !ending) drawTip(hover.x, hover.y, 0.55)
    }
    drawBits()
    ctx.globalAlpha = 1
  }

  let settle: (result: RuneResult) => void
  const finish = (result: RuneResult) => {
    cancelAnimationFrame(raf)
    listeners.abort()
    pad.close()
    pad.remove()
    settle(result)
  }
  // Escape and the Android back gesture close a modal dialog by themselves.
  pad.addEventListener('close', () => finish({ kind: 'cancelled' }), { signal })
  cancel.addEventListener('click', () => finish({ kind: 'cancelled' }), { signal })

  parent.append(pad)
  pad.showModal()
  resize()
  say()
  raf = requestAnimationFrame(frame)
  return new Promise((done) => { settle = done })
}
