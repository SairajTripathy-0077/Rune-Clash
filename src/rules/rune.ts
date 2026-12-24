// Runes and how a hand-drawn stroke is told apart. Pure: no Three.js, no DOM, no randomness.

export type Point = { x: number; y: number }
export type Tier = 'fizzle' | 'steady' | 'perfect'

export const POWER_PERCENT: Record<Tier, number> = { fizzle: 50, steady: 100, perfect: 125 }

/** One stroke per spell, on a 0-1000 square with y pointing down. */
export const GLYPHS: Record<string, Point[]> = {
  // Quick: a single gesture each, bulging down, up, left and right.
  // A struck spark.
  'ember': straight([[180, 500], [390, 820], [820, 180]]),
  // A splinter of ice.
  'frost-shard': straight([[290, 850], [500, 150], [710, 850]]),
  // A chipped flint.
  'stone-shot': straight([[760, 170], [240, 500], [760, 830]]),
  // A swung blade.
  'gust-blade': curve([[330, 120], [570, 250], [670, 500], [570, 750], [330, 880]]),

  // Normal: a small figure.
  // A ball of fire with its tail curling up.
  'fireball': curve([[310, 70], [530, 190], [710, 420], [770, 660], [660, 870], [440, 920], [260, 800], [260, 610], [420, 530], [580, 620]]),
  // Up, down and through.
  'ice-lance': straight([[200, 880], [260, 220], [740, 780], [800, 120]]),
  // Ripples in sand.
  'sandblast': curve([[60, 560], [180, 390], [310, 500], [400, 610], [520, 560], [600, 420], [720, 400], [830, 560], [940, 510]]),
  // Three sparks in a row.
  'ember-volley': straight([[80, 260], [290, 780], [500, 260], [710, 780], [920, 260]]),
  // A will-o'-the-wisp looping past.
  'wisp': curve([[80, 780], [370, 720], [630, 520], [670, 290], [500, 180], [330, 290], [370, 520], [630, 720], [920, 780]]),
  // A flame with two tongues.
  'firestorm': curve([
    [330, 890], [170, 680], [250, 450], [430, 280], [470, 90],
    [600, 260], [620, 430], [740, 330], [830, 560], [800, 760], [660, 890],
  ]),
  // A battlement.
  'stone-wall': straight([[60, 720], [300, 720], [300, 280], [700, 280], [700, 720], [940, 720]]),
  // A wave that rears up and curls back.
  'healing-tide': curve([
    [60, 800], [220, 770], [350, 640], [430, 450], [550, 280], [730, 210], [890, 300], [930, 470], [840, 610], [690, 600], [650, 480],
  ]),
  // A dome closed by the ground it stands on.
  'magma-shell': [...curve([[100, 740], [130, 500], [270, 310], [500, 240], [730, 310], [870, 500], [900, 740]]), ...straight([[900, 740], [100, 740]]).slice(1)],
  // A twister, narrowing to its foot.
  'whirlwind': curve([[110, 200], [500, 120], [880, 190], [740, 330], [330, 420], [250, 530], [480, 580], [690, 640], [600, 750], [480, 900]]),
  // Steam winding upwards.
  'steam-veil': curve([[720, 170], [500, 90], [300, 200], [340, 380], [500, 500], [660, 620], [700, 800], [500, 910], [280, 830]]),
  // A path that never leads out.
  'quagmire': curve([[500, 500], [690, 330], [860, 340], [930, 500], [860, 660], [690, 670], [500, 500], [310, 330], [140, 340], [70, 500], [140, 660], [310, 670], [500, 500]]),

  // Grand: a flourish.
  // A shield, then its spine.
  'obsidian-aegis': [...curve([[500, 130], [330, 190], [130, 200], [150, 480], [270, 720], [500, 920]]), ...curve([[500, 920], [730, 720], [850, 480], [870, 200], [670, 190], [500, 130]]).slice(1), ...straight([[500, 130], [500, 700]]).slice(1)],
  // A falling star.
  'meteor': straight([[245, 850], [500, 80], [755, 850], [90, 375], [910, 375], [245, 850]]),
  // A cloud, then the bolt.
  'thunderhead': [...curve([[290, 480], [130, 420], [140, 270], [310, 250], [400, 110], [590, 100], [670, 230], [850, 250], [870, 410], [700, 470]]), ...straight([[700, 470], [430, 680], [610, 690], [400, 950]]).slice(1)],
  // A whirlpool.
  'maelstrom': curve([
    [900, 330], [760, 140], [500, 80], [230, 180], [90, 430], [140, 710], [370, 890], [650, 860], [820, 660],
    [800, 430], [640, 290], [430, 310], [310, 470], [360, 650], [530, 690], [630, 560], [530, 470],
  ]),
}

const SAMPLES = 32
/** How far tilt and proportions are forgiven. */
const TILT = 0.38
const STRETCH = 1.3
/** What a wrong direction counts for, against a wrong place. */
const HEADING = 0.35
/** Beyond this it is no rune at all. */
const LIMIT = 0.42
/** How much gentler. */
const CORNERS = 3
/** Two pages closer than this are a coin toss, and guessing wrong is worse than a slip. */
const DOUBT = 0.02
const PERFECT = 87
const STEADY = 45

const cost = new Float64Array(SAMPLES * SAMPLES)

/** Evenly spaced samples around the middle, all runes the same size, with the heading at each. */
type Shape = { x: Float64Array; y: Float64Array; hx: Float64Array; hy: Float64Array; length: number }

/** Every way a page may be drawn: from either end, and for a closed figure from anywhere along it. */
const WAYS = new Map<string, Shape[]>()
/** Signs full of sharp corners are harder to get right, and are judged more gently for it. */
const EASE = new Map<string, number>()
for (const [id, glyph] of Object.entries(GLYPHS)) {
  const first = glyph[0], last = glyph[glyph.length - 1]
  const closed = Math.hypot(first.x - last.x, first.y - last.y) < 1
  const ways: Shape[] = []
  for (let from = 0; from < glyph.length - 1; from += closed ? Math.ceil(glyph.length / 20) : glyph.length) {
    const path = [...glyph.slice(from), ...glyph.slice(1, from + 1)]
    ways.push(shapeOf(path), shapeOf([...path].reverse()))
  }
  WAYS.set(id, ways)
  const cut = glyph.map((_, i) => {
    const near = glyph.slice(Math.max(0, i - 4), i + 5)
    return { x: near.reduce((sum, p) => sum + p.x, 0) / near.length, y: near.reduce((sum, p) => sum + p.y, 0) / near.length }
  })
  EASE.set(id, 1 / (1 + CORNERS * distance(shapeOf(cut), ways)))
}

/** Which page a stroke was meant to be, and how well it was drawn. null when it is none of them. */
export function recognise(stroke: Point[], book: string[]): { page: number; accuracy: number; tier: Tier } | null {
  if (stroke.length < 3) return null
  const drawn = shapeOf(stroke)
  if (!(drawn.length > 0)) return null
  let page = -1, best = Infinity, second = Infinity
  book.forEach((id, i) => {
    const error = distance(drawn, WAYS.get(id) ?? []) * (EASE.get(id) ?? 1)
    if (error < best) {
      second = best
      best = error
      page = i
    } else if (error < second) second = error
  })
  if (best > LIMIT || second - best < DOUBT) return null
  const accuracy = Math.max(0, Math.min(100, Math.round(107 - best * 190)))
  return { page, accuracy, tier: accuracy >= PERFECT ? 'perfect' : accuracy >= STEADY ? 'steady' : 'fizzle' }
}

function distance(a: Shape, ways: Shape[]): number {
  if (!ways.length || a.length > ways[0].length * 1.6 || a.length < ways[0].length * 0.6) return Infinity
  let best = ways[0], least = Infinity
  for (const way of ways) {
    let sum = 0
    for (let i = 0; i < SAMPLES; i++) sum += (a.x[i] - way.x[i]) ** 2 + (a.y[i] - way.y[i]) ** 2 + HEADING * (2 - 2 * (a.hx[i] * way.hx[i] + a.hy[i] * way.hy[i]))
    if (sum < least) {
      least = sum
      best = way
    }
  }
  return warped(straighten(a, best), best)
}

/** The stroke turned and stretched toward the glyph, as far as that is forgiven. */
function straighten(a: Shape, b: Shape): Shape {
  let dot = 0, cross = 0
  for (let i = 0; i < SAMPLES; i++) {
    dot += a.x[i] * b.x[i] + a.y[i] * b.y[i]
    cross += a.x[i] * b.y[i] - a.y[i] * b.x[i]
  }
  const turn = Math.max(-TILT, Math.min(TILT, Math.atan2(cross, dot)))
  const cos = Math.cos(turn), sin = Math.sin(turn)
  const x = a.x.map((v, i) => v * cos - a.y[i] * sin), y = a.y.map((v, i) => a.x[i] * sin + v * cos)
  const fit = (from: Float64Array, to: Float64Array) => {
    let top = 0, bottom = 1e-9
    for (let i = 0; i < SAMPLES; i++) {
      top += from[i] * to[i]
      bottom += from[i] ** 2
    }
    return Math.max(1 / STRETCH, Math.min(STRETCH, top / bottom))
  }
  const wide = fit(x, b.x), tall = fit(y, b.y)
  return withHeadings(x.map((v) => v * wide), y.map((v) => v * tall), a.length)
}

/** Compares in drawing order, but lets either side linger a little: hands speed up, slow down and cut corners. */
function warped(a: Shape, b: Shape): number {
  cost.fill(Infinity)
  for (let i = 0; i < SAMPLES; i++) {
    for (let j = Math.max(0, i - 4); j <= Math.min(SAMPLES - 1, i + 4); j++) {
      const here = (a.x[i] - b.x[j]) ** 2 + (a.y[i] - b.y[j]) ** 2 + HEADING * (2 - 2 * (a.hx[i] * b.hx[j] + a.hy[i] * b.hy[j]))
      const at = i * SAMPLES + j
      const slant = i && j ? cost[at - SAMPLES - 1] + here * 2 : Infinity
      const stay = i ? cost[at - SAMPLES] + here : Infinity
      const skip = j ? cost[at - 1] + here : Infinity
      cost[at] = i || j ? Math.min(slant, stay, skip) : here * 2
    }
  }
  // Rounding can leave a perfect match a hair below zero.
  return Math.sqrt(Math.max(0, cost[SAMPLES * SAMPLES - 1]) / (SAMPLES * 2))
}

function shapeOf(path: Point[]): Shape {
  const x = new Float64Array(SAMPLES), y = new Float64Array(SAMPLES)
  const total = pathLength(path), step = total / (SAMPLES - 1)
  let i = 1, passed = 0
  for (let s = 0; s < SAMPLES; s++) {
    let length = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y)
    while (passed + length < s * step && i < path.length - 1) {
      passed += length
      i++
      length = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y)
    }
    const t = length ? Math.min(1, (s * step - passed) / length) : 0
    x[s] = path[i - 1].x + (path[i].x - path[i - 1].x) * t
    y[s] = path[i - 1].y + (path[i].y - path[i - 1].y) * t
  }
  // A light smoothing takes out the tremor.
  for (const v of [x, y]) for (let s = 1, before = v[0]; s < SAMPLES - 1; s++) {
    const now = v[s]
    v[s] = (before + 2 * now + v[s + 1]) / 4
    before = now
  }
  let midX = 0, midY = 0, spread = 0
  for (let s = 0; s < SAMPLES; s++) {
    midX += x[s] / SAMPLES
    midY += y[s] / SAMPLES
  }
  for (let s = 0; s < SAMPLES; s++) spread += ((x[s] - midX) ** 2 + (y[s] - midY) ** 2) / SAMPLES
  spread = Math.sqrt(spread)
  let length = 0
  for (let s = 1; s < SAMPLES; s++) length += Math.hypot(x[s] - x[s - 1], y[s] - y[s - 1]) / spread
  return withHeadings(x.map((v) => (v - midX) / spread), y.map((v) => (v - midY) / spread), length)
}

function withHeadings(x: Float64Array, y: Float64Array, length: number): Shape {
  const hx = new Float64Array(SAMPLES), hy = new Float64Array(SAMPLES)
  for (let i = 0; i < SAMPLES; i++) {
    const a = Math.max(0, i - 1), b = Math.min(SAMPLES - 1, i + 1)
    const dx = x[b] - x[a], dy = y[b] - y[a], long = Math.hypot(dx, dy) || 1
    hx[i] = dx / long
    hy[i] = dy / long
  }
  return { x, y, hx, hy, length }
}

export function pathLength(path: Point[]): number {
  let length = 0
  for (let i = 1; i < path.length; i++) length += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y)
  return length
}

/** Catmull-Rom curve through the control points. */
function curve(control: [number, number][]): Point[] {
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

/** Straight edges with sharp corners. Points sit close together so smoothing a drawn line only softens the corners. */
function straight(corners: [number, number][]): Point[] {
  const out = corners.slice(1).flatMap(([x, y], i) => {
    const [fromX, fromY] = corners[i]
    return Array.from({ length: 16 }, (_, s) => ({ x: Math.round(fromX + ((x - fromX) * s) / 16), y: Math.round(fromY + ((y - fromY) * s) / 16) }))
  })
  const [x, y] = corners[corners.length - 1]
  return [...out, { x, y }]
}
