// The casting circle in front of a mage's hand: rings of script that draw themselves on, with the spell's rune in the middle.
// One mesh and one texture per mage, so a whole circle is a single draw call.
import * as THREE from 'three/webgpu'
import { attribute, float, int, mix, positionGeometry, smoothstep, texture, uniform, uniformArray, uv, varying, vec2, vec3 } from 'three/tsl'
import { GLYPHS } from '../rules/rune.ts'
import { hotter } from './particles.ts'

const TAU = Math.PI * 2
type Ctx = CanvasRenderingContext2D
type Trace = (g: Ctx) => void

// Mask channels: red is coverage, green marks the heavy lines that burn towards white.
function line(g: Ctx, width: number, trace: Trace, heavy = false): void {
  g.beginPath()
  trace(g)
  g.strokeStyle = 'rgba(255,0,0,0.07)'
  g.lineWidth = width * 4.5
  g.stroke()
  g.strokeStyle = heavy ? '#ff0' : '#d00'
  g.lineWidth = width
  g.stroke()
}
const ring = (g: Ctx, r: number, width: number, heavy = false, from = 0, to = TAU, x = 0, y = 0) =>
  line(g, width, () => g.arc(x, y, r, from, to), heavy)

// Fixed seed, so every visit shows the same script.
let seed = 7
const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n

/** An invented letter in a w by h box: a spine, some hooked strokes, sometimes a loop or dot. */
function glyph(g: Ctx, w: number, h: number, width: number): void {
  const point = () => [(rand(3) - 1) * w / 2, (rand(4) / 3 - 0.5) * h] as const
  line(g, width, () => {
    const x = (rand(3) - 1) * w / 2
    g.moveTo(x, -h / 2)
    g.quadraticCurveTo(x + (rand(3) - 1) * w * 0.3, 0, x, h / 2)
    for (let i = 0; i < 2; i++) {
      g.moveTo(...point())
      if (rand(2)) g.lineTo(...point())
      else g.quadraticCurveTo(...point(), ...point())
    }
    if (rand(3) === 0) {
      const [px, py] = point()
      g.moveTo(px + w * 0.18, py)
      g.arc(px, py, w * 0.18, 0, TAU)
    }
  })
}

/** Run draw in a frame at this angle and radius, with its up pointing outwards. */
function around(g: Ctx, angle: number, r: number, draw: () => void): void {
  g.save()
  g.rotate(angle)
  g.translate(0, -r)
  draw()
  g.restore()
}

const diamond = (g: Ctx, s: number) => line(g, 3, () => {
  g.moveTo(0, -s)
  g.lineTo(s * 0.6, 0)
  g.lineTo(0, s)
  g.lineTo(-s * 0.6, 0)
  g.closePath()
}, true)

const outer: Trace = (g) => {
  ring(g, 492, 6, true)
  ring(g, 475, 2.5)
  for (let i = 0; i < 144; i++) {
    around(g, (i / 144) * TAU, 475, () => line(g, i % 12 ? 2 : 4, () => {
      g.moveTo(0, 0)
      g.lineTo(0, i % 12 ? (i % 3 ? 7 : 11) : 17)
    }, i % 12 === 0))
  }
  ring(g, 415, 3)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU
    around(g, a, 444, () => glyph(g, 33, 40, 4))
    for (const side of [-1, 1]) around(g, a + side * 0.1, 444, () => line(g, 2, () => g.arc(0, 0, 2.5, 0, TAU)))
    around(g, a + TAU / 24, 444, () => diamond(g, 17))
  }
  // Heavy accents riding just outside the glyph band.
  for (let i = 0; i < 3; i++) ring(g, 463, 5, true, (i / 3) * TAU, (i / 3) * TAU + 0.34)
}

const script: Trace = (g) => {
  ring(g, 405, 3.5)
  ring(g, 398, 1.5)
  ring(g, 350, 2)
  const count = 64
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU
    if (i % 16 === 0) {
      around(g, a, 374, () => {
        ring(g, 17, 3, true)
        ring(g, 5, 4, true)
      })
      continue
    }
    around(g, a, 374, () => {
      glyph(g, 21, 31 + rand(8), 2.8)
      // Joining flourish, so the letters read as one running script.
      if (rand(3)) line(g, 2, () => {
        g.moveTo(8, 12)
        g.quadraticCurveTo(20, 24, 30, rand(2) ? 12 : -4)
      })
    })
  }
  for (let i = 0; i < 4; i++) ring(g, 337, 6, true, (i / 4) * TAU + 0.2, (i / 4) * TAU + 1.05)
}

const figure: Trace = (g) => {
  const at = (i: number, r: number) => [Math.sin((i / 7) * TAU) * r, -Math.cos((i / 7) * TAU) * r] as const
  const star = (step: number) => () => {
    for (let i = 0; i <= 7; i++) g[i ? 'lineTo' : 'moveTo'](...at(i * step, 296))
  }
  ring(g, 296, 2.5)
  line(g, 4.5, star(2), true)
  line(g, 1.5, star(3))
  ring(g, 185, 3)
  ring(g, 172, 1.5)
  for (let i = 0; i < 7; i++) {
    const [x, y] = at(i, 296)
    g.fillStyle = '#000'
    g.beginPath()
    g.arc(x, y, 30, 0, TAU)
    g.fill()
    ring(g, 30, 4, true, 0, TAU, x, y)
    around(g, (i / 7) * TAU, 296, () => glyph(g, 17, 24, 3))
    around(g, ((i + 0.5) / 7) * TAU, 232, () => diamond(g, 11))
  }
  ring(g, 160, 3)
  for (let i = 0; i < 24; i++) around(g, (i / 24) * TAU, 148, () => line(g, 2.5, () => g.arc(0, 0, 2, 0, TAU)))
}

// Secret magic: a closed eye of a moon, the same for every spell.
const veil: Trace = (g) => {
  line(g, 9, () => {
    g.arc(0, 0, 104, 0.9, TAU - 0.9)
    g.quadraticCurveTo(-34, 0, 104 * Math.cos(0.9), 104 * Math.sin(0.9))
  }, true)
  for (let i = -2; i <= 2; i++) ring(g, 7 - Math.abs(i) * 1.5, 4, true, 0, TAU, 72, i * 32)
}

/** Everything on one sheet: three quarters hold the rings, the last holds every rune in a grid, and the veil's closed eye after them. */
const SHEET = 2048, HALF = SHEET / 2, GRID = 5, CELL = Math.floor(HALF / GRID)
const RUNES = Object.keys(GLYPHS)
export const VEIL = 'veil'
const cellOf = (id: string) => (id === VEIL ? RUNES.length : Math.max(0, RUNES.indexOf(id)))

function bake(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SHEET
  const g = canvas.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, SHEET, SHEET)
  g.globalCompositeOperation = 'lighter'
  g.lineCap = g.lineJoin = 'round'
  const place = (x: number, y: number, scale: number, draw: Trace) => {
    g.save()
    g.translate(x, y)
    g.scale(scale, scale)
    draw(g)
    g.restore()
  }
  for (const { draw, x, y } of RINGS) place((x + 0.5) * HALF, (y + 0.5) * HALF, HALF / 1012, draw)
  const cell = (i: number, scale: number, draw: Trace) => place(HALF + (i % GRID + 0.5) * CELL, HALF + (Math.floor(i / GRID) + 0.5) * CELL, scale, draw)
  RUNES.forEach((id, i) => cell(i, CELL / 1240, () => line(g, 74, () => {
    for (const { x, y } of GLYPHS[id]) g.lineTo(x - 500, y - 500)
  }, true)))
  cell(RUNES.length, CELL / 310, veil)
  const map = new THREE.CanvasTexture(canvas)
  map.anisotropy = 4
  return map
}

// Radii in drawing units, 500 being the circle's edge. x and y: which quarter of the sheet.
const RINGS = [
  { draw: outer, x: 0, y: 0, from: 408, to: 498 },
  { draw: script, x: 1, y: 0, from: 330, to: 408 },
  { draw: figure, x: 0, y: 1, from: 138, to: 330 },
]
/** The layers of the mesh. HOOP closes in on the circle and touches it when the spell leaves. CROWN is only for a surge. */
const OUTER = 0, SCRIPT = 1, FIGURE = 2, RUNE = 3, HOOP = 4, CROWN = 5, LAYERS = 6
const RUNE_SIZE = 0.66

/** Only the bands that hold lines, so nothing is spent on the empty middle. Cut into chunks that can fly apart. */
function build(): THREE.BufferGeometry {
  const position: number[] = [], at: number[] = [], extra: number[] = [], chunk: number[] = [], index: number[] = []
  const SEGMENTS = 64
  const vertex = (x: number, y: number, u: number, v: number, layer: number, turn: number, a: number, wild: number) => {
    position.push(x, y, 0)
    at.push(u / SHEET, 1 - v / SHEET)
    extra.push(layer, turn)
    chunk.push(Math.sin(a), Math.cos(a), wild)
  }
  const quad = () => {
    const n = position.length / 3
    index.push(n - 4, n - 3, n - 2, n - 2, n - 3, n - 1)
  }
  const band = (layer: number, source: number, from: number, to: number, line?: number) => {
    const { x, y } = RINGS[source]
    let wild = 0
    for (let i = 0; i < SEGMENTS; i++) {
      if (i % 4 === 0) wild = Math.random()
      const middle = ((Math.floor(i / 4) * 4 + 2) / SEGMENTS) * TAU
      for (const turn of [i / SEGMENTS, (i + 1) / SEGMENTS]) for (const r of [from, to]) {
        const a = turn * TAU, reach = ((line ?? r) / 1012) * HALF
        vertex(Math.sin(a) * r / 500, Math.cos(a) * r / 500, (x + 0.5) * HALF + Math.sin(a) * reach, (y + 0.5) * HALF - Math.cos(a) * reach, layer, turn, middle, wild)
      }
      quad()
    }
  }
  RINGS.forEach(({ from, to }, i) => band(i, i, from, to))
  // The hoop is a plain bright line: every corner reads the heavy ring of the outer band.
  band(HOOP, 0, 488, 500, 492)
  band(CROWN, 0, 408, 498)
  for (const [i, x] of [-1, 1].entries()) {
    for (const [j, y] of [-1, 1].entries()) vertex(x * RUNE_SIZE, y * RUNE_SIZE, HALF + i * CELL, HALF + (1 - j) * CELL, RUNE, 0, x * 0.8 + (y < 0 ? 3 : 0), 0.4)
  }
  quad()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(at, 2))
  geometry.setAttribute('extra', new THREE.Float32BufferAttribute(extra, 2))
  geometry.setAttribute('chunk', new THREE.Float32BufferAttribute(chunk, 3))
  geometry.setIndex(index)
  return geometry
}

let shared: { map: THREE.CanvasTexture; geometry: THREE.BufferGeometry } | undefined

export type Circle = ReturnType<typeof createCircle>

export function createCircle(radius: number) {
  const { map, geometry } = (shared ??= { map: bake(), geometry: build() })
  // Per layer: angle, size, depth, how much of it is drawn. And: colour, brightness.
  const shapes = Array.from({ length: LAYERS }, () => new THREE.Vector4(0, 1, 0, 0))
  const paints = Array.from({ length: LAYERS }, () => new THREE.Vector4(1, 1, 1, 0))
  const crack = uniform(0), cell = uniform(new THREE.Vector2())

  const extra = attribute<'vec2'>('extra', 'vec2'), chunk = attribute<'vec3'>('chunk', 'vec3')
  const layer = int(extra.x.add(0.5))
  const shape = uniformArray<'vec4'>(shapes, 'vec4').element(layer) as unknown as THREE.Node<'vec4'>
  const paint = varying(uniformArray<'vec4'>(paints, 'vec4').element(layer) as unknown as THREE.Node<'vec4'>)
  const isRune = smoothstep(0.4, 0.6, extra.x.sub(RUNE).abs()).oneMinus()

  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })
  material.forceSinglePass = true
  material.fog = false
  const c = shape.x.cos(), s = shape.x.sin()
  const thrown = chunk.xy.mul(crack.mul(chunk.z.mul(0.55).add(0.12)))
  const flat = positionGeometry.xy.add(thrown)
  material.positionNode = vec3(vec2(flat.x.mul(c).sub(flat.y.mul(s)), flat.x.mul(s).add(flat.y.mul(c))).mul(shape.y), shape.z.add(crack.mul(chunk.z.sub(0.5)).mul(0.9)))

  const mask = texture(map, varying(uv().add(cell.mul(isRune))))
  // Bright lines go to the hot shade of their own colour: tone mapping would turn an orange pushed towards white pink.
  const hot = varying(hotter(paint.rgb).mul(0.62))
  const behind = varying(shape.w.mul(1.12).sub(extra.y))
  const drawn = smoothstep(0, 0.006, behind)
  const edge = drawn.mul(smoothstep(0, 0.11, behind).oneMinus())
  material.colorNode = mix(paint.rgb, hot, mask.g.mul(0.55).add(edge.mul(0.6)).min(1)).mul(mask.r.mul(drawn).mul(paint.w).mul(float(1).add(mask.g.mul(0.2)).add(edge.mul(1.5))))

  // Everything adds light, except that the rune darkens what is behind it: it must read against a bright mage too.
  material.opacityNode = smoothstep(0.42, 0.64, varying(positionGeometry.xy).length()).oneMinus().mul(varying(isRune)).mul(paint.w.min(1)).mul(0.62)

  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.scale.setScalar(radius)
  return {
    mesh, shapes, paints, crack,
    /** The spell whose rune stands in the middle, or VEIL. Only moves a window over the sheet. */
    show(id: string) {
      const i = cellOf(id)
      cell.value.set((i % GRID) * CELL / SHEET, -Math.floor(i / GRID) * CELL / SHEET)
    },
  }
}

export const LAYER = { OUTER, SCRIPT, FIGURE, RUNE, HOOP, CROWN }
