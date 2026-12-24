import './runepad.css'
import { GLYPH_SIZE, pathLength, scoreRune, type Point, type Tier } from '../rules/rune.ts'
import type { RuneResult } from '../types.ts'

// Everything on the canvas is drawn in glyph space (0-1000 across the pad), so a resize only changes one transform.
// Times are in seconds.
const GUIDE = 1.1
const GUIDE_FADE = 0.6
const SNAP = 0.24
const SHRINK = 0.34
const LEAVE = 0.1
const HOLD = 1
const SLIP_FADE = 0.4
const SLIP_RATIO = 0.35
const DOTS = 7
const SPACING = 6
const MAX_SAMPLES = 900

type Paint = { edge: string; body: string; core: string; flare: number; sparks: number; tighten: number }
const PAINT: Record<Tier, Paint> = {
  perfect: { edge: '#ff6a14', body: '#ffc23d', core: '#ffffff', flare: 1, sparks: 90, tighten: 1 },
  steady: { edge: '#f4480f', body: '#ff9a2b', core: '#fff3cf', flare: 0.45, sparks: 34, tighten: 0.85 },
  fizzle: { edge: '#6e2436', body: '#b04a35', core: '#f0b48c', flare: 0, sparks: 10, tighten: 0.3 },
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

type Mote = { kind: 'spark' | 'ember' | 'flame'; x: number; y: number; vx: number; vy: number; age: number; life: number; size: number }

export function drawRune(parent: HTMLElement, glyphs: Point[][], onStroke: (index: number) => void): Promise<RuneResult> {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const FIRE_LIGHT = light('255 104 24')
  const HOT_LIGHT = light('255 214 140')
  const COOL_LIGHT = light('150 170 255')

  // A modal dialog gives focus trapping, focus return and Escape for free.
  const pad = document.createElement('dialog')
  pad.className = 'runepad'
  pad.ariaLabel = 'Draw the rune'
  pad.innerHTML = `<canvas aria-hidden="true"></canvas>
    <div class="runepad-foot">
      <p class="runepad-hint" role="status"></p>
      <button type="button" class="runepad-steady" aria-keyshortcuts="Space"><span>Hold to cast steadily</span><kbd aria-hidden="true">Space</kbd></button>
      <button type="button" class="runepad-cancel">Cancel</button>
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
    const which = glyphs.length > 1 ? `Rune ${index + 1} of ${glyphs.length}. ` : ''
    hint.textContent = problem || which + 'Trace it in one stroke.'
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

  const band = (tail: number, tip: number, flames: number, colour: string, time: number) => {
    const edge = (i: number, side: number) => {
      const from = i / 12, to = (n - 1 - i) / 8
      const width = rw[i] * Math.min(1, Math.sqrt(from), 0.3 + 0.7 * to) * mix(tail, tip, Math.exp(-to / 9))
      const x = nx[i] * side, y = ny[i] * side
      const lick = flames * rw[i] * Math.min(1, from, to) * (tongue(i * 0.045 - time * 1.7) * 0.75 + tongue(i * 0.026 + side * 0.4 - time * 1.1) * 0.8)
      ctx.lineTo(rx[i] + x * (width + lick * 0.45 * Math.abs(x)), ry[i] + y * width - lick * Math.max(Math.abs(x) * 0.6, -y))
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

  const stamp = (sprite: HTMLCanvasElement, x: number, y: number, r: number, alpha: number) => {
    ctx.globalAlpha = clamp(alpha)
    ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2)
  }

  /** The burning line itself. heat widens the white core everywhere; without it only the tip is white-hot. */
  const burn = (paint: Paint, alpha: number, heat: number, time: number) => {
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1)
      const x = rx[b] - rx[a], y = ry[b] - ry[a], length = Math.hypot(x, y) || 1
      nx[i] = -y / length
      ny[i] = x / length
    }
    ctx.globalCompositeOperation = 'lighter'
    const dim = paint === PAINT.fizzle ? 0.3 : 1
    for (let i = 0; i < n; i += 3) stamp(FIRE_LIGHT, rx[i], ry[i], 50 + rw[i] * (2 + heat), alpha * dim * (0.12 + heat * 0.05))
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = alpha
    band(0.48, 0.6, 1.15 + heat * 0.5, paint.edge, time)
    band(0.33, 0.48, 0.55 + heat * 0.3, paint.body, time)
    band(0.12 + heat * 0.08, 0.34, 0, paint.core, time)
    ctx.globalAlpha = 1
  }

  // --- Sparks, embers and flames ---
  const motes: Mote[] = []
  const shed = (kind: Mote['kind'], x: number, y: number, vx: number, vy: number, life: number, size: number) => {
    if (!calm && motes.length < 320) motes.push({ kind, x, y, vx, vy, age: 0, life: life * mix(0.6, 1.3, Math.random()), size: size * mix(0.6, 1.3, Math.random()) })
  }
  const swing = (amount: number) => (Math.random() - 0.5) * 2 * amount
  let emberDue = 0
  let flameDue = 0
  /** Let go of embers and flames all along the traced ribbon. */
  const smoulder = (dt: number, amount: number) => {
    for (emberDue += dt * (4 + n * 0.055) * amount; emberDue > 1; emberDue--) {
      const i = Math.floor(Math.random() * n)
      shed('ember', rx[i] + swing(14), ry[i], swing(40), -50 - Math.random() * 90, 1.1, 5)
    }
    for (flameDue += dt * n * 0.2 * amount; flameDue > 1; flameDue--) {
      const i = Math.floor(Math.random() * n)
      shed('flame', rx[i] + swing(8), ry[i] - 6, swing(20), -110, 0.42, 30)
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
      const drag = Math.exp(-dt * (m.kind === 'spark' ? 2.6 : 0.8))
      m.vx = m.vx * drag + (m.kind === 'ember' ? Math.sin(m.age * 7 + m.size * 9) * 160 * dt : 0)
      m.vy = m.vy * drag + (m.kind === 'spark' ? 900 : -60) * dt
      m.x += m.vx * dt
      m.y += m.vy * dt
    }
  }
  const drawFlames = () => {
    ctx.globalCompositeOperation = 'lighter'
    for (const m of motes) if (m.kind === 'flame') stamp(FIRE_LIGHT, m.x, m.y, m.size * (1.4 - m.age / m.life), (1 - m.age / m.life) * 0.5)
  }
  const drawSparks = () => {
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineCap = 'round'
    for (const m of motes) {
      const left = 1 - m.age / m.life
      if (m.kind === 'spark') {
        ctx.globalAlpha = Math.min(1, left * 2)
        ctx.strokeStyle = left > 0.65 ? '#fff2c9' : left > 0.35 ? '#ffb347' : '#ff5a1c'
        ctx.lineWidth = m.size * (0.3 + left * 0.7)
        ctx.beginPath()
        ctx.moveTo(m.x, m.y)
        ctx.lineTo(m.x - m.vx * 0.03, m.y - m.vy * 0.03)
        ctx.stroke()
      } else if (m.kind === 'ember') {
        const glow = Math.min(1, left * 2, m.age * 8)
        stamp(FIRE_LIGHT, m.x, m.y, m.size * 3.4, glow * 0.7)
        stamp(HOT_LIGHT, m.x, m.y, m.size * 1.3, glow)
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
      shed('spark', mix(tip.x, p.x, t), mix(tip.y, p.y, t), (p.x - tip.x) * pull * Math.random() + swing(260), (p.y - tip.y) * pull * Math.random() + swing(260) - 120, 0.45, 6)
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
    const { tier } = scoreRune([glyphs[index]], [stroke])
    pointer = null
    snapAt = now()
    strokes.push(stroke)
    slots.push({ at: Infinity, tier })
    trace(stroke, widths)
    for (let i = 0; i < PAINT[tier].sparks; i++) {
      const at = Math.floor(Math.random() * n)
      const angle = Math.random() * 7, speed = tier === 'fizzle' ? 80 : 250 + Math.random() * 800
      shed('spark', rx[at], ry[at], Math.cos(angle) * speed, Math.sin(angle) * speed - 150, 0.55, 7)
    }
    if (index === glyphs.length - 1) ending = { at: snapAt + SNAP + LEAVE, result: { kind: 'drawn', strokes } }
    onStroke(index)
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

  const slotAt = (i: number) => {
    const angle = (i - (glyphs.length - 1) / 2) * 0.21
    return { x: 500 + Math.sin(angle) * 600, y: 500 - Math.cos(angle) * 600 }
  }

  const drawSlots = (time: number) => {
    ctx.globalCompositeOperation = 'source-over'
    const fade = ctx.createLinearGradient(190, 0, 810, 0)
    fade.addColorStop(0, '#a9b4ff00')
    fade.addColorStop(0.5, '#a9b4ffb0')
    fade.addColorStop(1, '#a9b4ff00')
    ctx.strokeStyle = fade
    ctx.globalAlpha = 1
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(500, 500, 600, -Math.PI / 2 - 0.54, -Math.PI / 2 + 0.54)
    ctx.stroke()
    for (let i = 0; i < glyphs.length; i++) {
      const { x, y } = slotAt(i)
      const landed = slots[i] ? time - slots[i].at - SHRINK : -1
      const paint = slots[i] && PAINT[slots[i].tier]
      ctx.beginPath()
      ctx.arc(x, y, 46, 0, 7)
      ctx.globalAlpha = 1
      ctx.fillStyle = '#120d30'
      ctx.fill()
      ctx.lineWidth = i === index ? 5 : 3
      ctx.strokeStyle = landed >= 0 ? paint.body : i === index ? '#e4e8ff' : '#7f86c4'
      ctx.stroke()
      if (landed >= 0) {
        ctx.globalCompositeOperation = 'lighter'
        stamp(FIRE_LIGHT, x, y, 95, 0.35 + Math.exp(-landed * 6) * 0.65)
        ctx.globalCompositeOperation = 'source-over'
      }
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(0.066, 0.066)
      ctx.translate(-500, -500)
      if (landed >= 0) {
        line(paths[i], paint.body, [[120, 1]], 1)
        line(paths[i], paint.core, [[52, 1]], 1)
      } else line(paths[i], '#7f86c4', [[60, 0.6]], 1)
      ctx.restore()
    }
  }

  const COOL_LAYERS: [number, number][] = [[58, 0.03], [46, 0.035], [35, 0.04], [25, 0.06], [16, 0.12], [6, 0.95]]
  const drawGuide = (time: number) => {
    const age = time - guideAt
    const visible = Math.min(clamp(age / 0.2), 1 - clamp((time - guideEnd) / GUIDE_FADE))
    const path = paths[index]
    trace(glyphs[index], 30)
    const total = pathLength(glyphs[index])
    ctx.globalCompositeOperation = 'lighter'
    if (visible > 0) {
      const reveal = calm ? 1 : easeOut(clamp(age / 0.7))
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
        if (Math.hypot(tip.x - x, tip.y - y) < 75) lit[d] = time
      }
      const pop = lit[d] ? Math.exp(-(time - lit[d]) * 5) : 0
      // A dot the fire has reached flares up and burns away.
      const alpha = lit[d] ? pop : dots
      stamp(lit[d] ? FIRE_LIGHT : COOL_LIGHT, x, y, 34 + pop * 70, alpha * 0.6)
      ctx.globalAlpha = alpha
      ctx.fillStyle = lit[d] ? '#ffd58a' : '#dfe5ff'
      ctx.beginPath()
      ctx.arc(x, y, 8 + pop * 9, 0, 7)
      ctx.fill()
    }

    if (pointer === null && !snapAt) {
      const wave = calm ? 0.45 : (time * 0.9) % 1
      const { x, y } = glyphs[index][0]
      stamp(HOT_LIGHT, x, y, 80, dots * 0.6)
      ctx.strokeStyle = '#ffd58a'
      ctx.lineWidth = 6 * (1 - wave * 0.7)
      ctx.globalAlpha = dots * clamp((1 - wave) * 1.2)
      ctx.beginPath()
      ctx.arc(x, y, 24 + wave * 46, 0, 7)
      ctx.stroke()
      ctx.globalAlpha = dots
      ctx.fillStyle = '#fff3cf'
      ctx.beginPath()
      ctx.arc(x, y, 17, 0, 7)
      ctx.fill()
    }

    if (fill > 0) {
      n = Math.max(2, Math.round(fill * n))
      burn(PAINT.steady, 1, 0, calm ? 0 : time)
      drawTip(rx[n - 1], ry[n - 1], 0.8)
    }
  }

  const drawTip = (x: number, y: number, size: number) => {
    ctx.globalCompositeOperation = 'lighter'
    stamp(FIRE_LIGHT, x, y, 150 * size, 0.75)
    stamp(HOT_LIGHT, x, y, 62 * size, 1)
    stamp(HOT_LIGHT, x, y, 30 * size, 1)
  }

  let raf = 0
  let lastFrame = now()
  const frame = () => {
    raf = requestAnimationFrame(frame)
    const time = now()
    const dt = Math.min(0.05, time - lastFrame)
    lastFrame = time
    const flicker = calm ? 0 : time

    if (snapAt && !ending && time - snapAt >= SNAP) nextGlyph()
    if (slipAt && time - slipAt >= SLIP_FADE) {
      slipAt = 0
      stroke = []
    }
    const before = fill
    fill = holdAt ? clamp((time - holdAt) / HOLD) : ending ? fill : Math.max(0, fill - dt * 5)
    if (fill !== before) steady.style.setProperty('--fill', String(fill))
    if (fill === 1 && !ending) ending = { at: time + LEAVE, result: { kind: 'steady' } }
    if (ending) {
      if (time >= ending.at) return finish(ending.result)
      pad.style.opacity = String(clamp((ending.at - time) / LEAVE))
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.setTransform(scale * ratio, 0, 0, scale * ratio, left * ratio, top * ratio)
    drawSlots(time)
    drawGuide(time)
    moveMotes(dt)

    // The accepted glyph flying to its slot, while the next one is already open for drawing.
    const flying = index > 0 ? slots[index - 1] : null
    const flight = flying ? (time - flying.at) / SHRINK : 1
    if (flying && flight < 1 && !calm) {
      const k = flight * flight * (3 - 2 * flight)
      const to = slotAt(index - 1)
      const size = mix(1, 0.066, k)
      ctx.save()
      ctx.translate(mix(500, to.x, k), mix(500, to.y, k))
      ctx.scale(size, size)
      ctx.translate(-500, -500)
      trace(glyphs[index - 1], mix(44, 120, k))
      burn(PAINT[flying.tier], 1, 0.5, flicker)
      ctx.restore()
    }

    if (stroke.length) {
      trace(stroke, widths)
      if (snapAt) {
        const { tier } = slots[index]
        const paint = PAINT[tier]
        const t = clamp((time - snapAt) / SNAP)
        const flare = paint.flare * (1 - t) ** 1.5
        tighten(glyphs[index], paint.tighten * easeOut(clamp(t * 1.5)))
        for (let i = 0; i < n; i++) rw[i] = mix(rw[i], 44, easeOut(t)) * (1 + flare * 0.7)
        drawFlames()
        burn(paint, 1, 0.5 + flare * 1.5, flicker)
        if (paint.flare && !calm) {
          // An echo of the true shape rings outward.
          const size = 1 + easeOut(t) * 0.22 * (0.5 + paint.flare)
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          ctx.translate(500, 500)
          ctx.scale(size, size)
          ctx.translate(-500, -500)
          line(paths[index], paint.body, [[40, 0.1], [24, 0.18], [7, 0.8]], (1 - t) * (0.3 + paint.flare * 0.7))
          ctx.restore()
        }
      } else {
        const alpha = slipAt ? 1 - clamp((time - slipAt) / SLIP_FADE) : 1
        smoulder(dt, alpha)
        drawFlames()
        burn(PAINT.steady, alpha, 0, flicker)
        const tip = stroke.at(-1)!
        if (pointer !== null) drawTip(tip.x, tip.y, calm ? 1 : 1 + Math.sin(time * 31) * 0.08)
      }
    } else {
      drawFlames()
      if (hover && !holdAt && !ending) drawTip(hover.x, hover.y, 0.55)
    }
    drawSparks()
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
