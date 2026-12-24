// Pure rune scoring. No Three.js or DOM here: the future server runs this same file.

export type Point = { x: number; y: number }
export type Tier = 'fizzle' | 'steady' | 'perfect'
export type RuneScore = { accuracy: number; tier: Tier }

/** Glyphs live on a 0-1000 square, y pointing down. */
export const GLYPH_SIZE = 1000

export const POWER_PERCENT: Record<Tier, number> = { fizzle: 50, steady: 100, perfect: 125 }

const STEP = 20
const PERFECT_ERROR = 36
const STEADY_ERROR = 85
const MAX_LENGTH_RATIO = 1.7

/** One lopsided flame, drawn in a single stroke. */
export const FIRE: Point[] = smooth([
  [330, 890], [170, 680], [250, 450], [430, 280], [470, 90],
  [600, 260], [620, 430], [740, 330], [830, 560], [800, 760], [660, 890],
])

export function scoreRune(glyphs: Point[][], strokes: Point[][]): RuneScore {
  const total = glyphs.reduce((sum, glyph, i) => sum + strokeAccuracy(glyph, strokes[i] ?? []), 0)
  const accuracy = Math.round(total / glyphs.length)
  return { accuracy, tier: tierOf(accuracy) }
}

export function tierOf(accuracy: number): Tier {
  if (accuracy >= 100 - PERFECT_ERROR) return 'perfect'
  if (accuracy >= 100 - STEADY_ERROR) return 'steady'
  return 'fizzle'
}

/** 0-100. Each point lost is one unit of average distance from the glyph. */
function strokeAccuracy(glyph: Point[], stroke: Point[]): number {
  if (stroke.length < 2 || pathLength(stroke) > pathLength(glyph) * MAX_LENGTH_RATIO) return 0
  const a = resample(glyph)
  const b = resample(stroke)
  // The worse direction counts, so neither half a rune nor extra scribbles can score well.
  return Math.max(0, 100 - Math.round(Math.max(meanDistance(a, b), meanDistance(b, a))))
}

function meanDistance(from: Point[], to: Point[]): number {
  let sum = 0
  for (const p of from) {
    let best = Infinity
    for (const q of to) best = Math.min(best, (p.x - q.x) ** 2 + (p.y - q.y) ** 2)
    sum += Math.sqrt(best)
  }
  return sum / from.length
}

export function pathLength(path: Point[]): number {
  let length = 0
  for (let i = 1; i < path.length; i++) length += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y)
  return length
}

/** Evenly spaced points, so slow and fast drawing score the same. */
function resample(path: Point[]): Point[] {
  const out = [path[0]]
  let carry = 0
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]
    const b = path[i]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    let at = STEP - carry
    for (; at <= length; at += STEP) out.push({ x: a.x + ((b.x - a.x) * at) / length, y: a.y + ((b.y - a.y) * at) / length })
    carry = length - (at - STEP)
  }
  return out
}

/** Catmull-Rom curve through the control points. */
function smooth(control: [number, number][]): Point[] {
  const at = (i: number) => control[Math.max(0, Math.min(control.length - 1, i))]
  const out: Point[] = []
  for (let i = 0; i < control.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    for (let s = 0; s < 8; s++) {
      const t = s / 8
      const axis = (k: 0 | 1) =>
        0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t ** 2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t ** 3)
      out.push({ x: Math.round(axis(0)), y: Math.round(axis(1)) })
    }
  }
  const [x, y] = control[control.length - 1]
  return [...out, { x, y }]
}
