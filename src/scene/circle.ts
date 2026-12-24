// The casting circle in front of a mage's hand: line-art layers that draw themselves on and counter-rotate.
import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { atan, attribute, float, floor, fract, mix, positionGeometry, select, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import type { Element } from '../rules/spells.ts'
import { clock, damp } from './clock.ts'
import { MAGIC } from './particles.ts'
import type { Circle } from '../types.ts'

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

const flame: Trace = (g) => {
  line(g, 9, () => {
    g.moveTo(8, -128)
    g.bezierCurveTo(-4, -82, 30, -62, 52, -34)
    g.bezierCurveTo(66, -44, 70, -62, 62, -80)
    g.bezierCurveTo(112, -34, 108, 46, 66, 76)
    g.bezierCurveTo(30, 104, -30, 104, -66, 76)
    g.bezierCurveTo(-106, 44, -96, -12, -54, -52)
    g.bezierCurveTo(-58, -28, -48, -14, -34, -8)
    g.bezierCurveTo(-48, -58, -24, -94, 8, -128)
  }, true)
  line(g, 4, () => {
    g.moveTo(4, -38)
    g.bezierCurveTo(-2, -8, 40, 10, 36, 44)
    g.bezierCurveTo(32, 80, -32, 80, -36, 44)
    g.bezierCurveTo(-38, 20, -18, 8, -12, -8)
    g.bezierCurveTo(-8, 12, 2, 16, 8, 18)
    g.bezierCurveTo(14, -2, -6, -16, 4, -38)
  })
  ring(g, 11, 7, true, 0, TAU, 0, 46)
  line(g, 4, () => {
    g.moveTo(-70, 104)
    g.quadraticCurveTo(0, 134, 70, 104)
  })
}

const wave: Trace = (g) => {
  line(g, 9, () => {
    g.moveTo(0, -128)
    g.bezierCurveTo(18, -70, 84, -20, 84, 36)
    g.bezierCurveTo(84, 86, 46, 118, 0, 118)
    g.bezierCurveTo(-46, 118, -84, 86, -84, 36)
    g.bezierCurveTo(-84, -20, -18, -70, 0, -128)
  }, true)
  for (const y of [18, 54]) line(g, 5, () => {
    g.moveTo(-58, y)
    g.bezierCurveTo(-36, y - 30, -20, y - 30, 0, y)
    g.bezierCurveTo(20, y + 30, 36, y + 30, 58, y)
  }, true)
  line(g, 4, () => g.arc(0, 36, 66, 2.1, 3))
}

const peak: Trace = (g) => {
  line(g, 9, () => {
    g.moveTo(-118, 84)
    g.lineTo(-28, -112)
    g.lineTo(14, -34)
    g.lineTo(44, -78)
    g.lineTo(118, 84)
    g.closePath()
  }, true)
  line(g, 4, () => {
    g.moveTo(-28, -112)
    g.lineTo(-44, -20)
    g.lineTo(-12, 14)
    g.lineTo(-36, 84)
    g.moveTo(44, -78)
    g.lineTo(38, 8)
    g.lineTo(60, 84)
    g.moveTo(-92, 112)
    g.lineTo(92, 112)
  })
}

const gust: Trace = (g) => {
  for (let i = 0; i < 3; i++) {
    g.save()
    g.rotate((i / 3) * TAU)
    line(g, 9, () => {
      g.moveTo(0, 0)
      g.bezierCurveTo(10, -60, 60, -104, 96, -66)
      g.bezierCurveTo(116, -38, 84, -10, 62, -26)
      g.bezierCurveTo(48, -38, 58, -58, 72, -52)
    }, true)
    line(g, 4, () => g.arc(0, 0, 122, -1.9, -1.15))
    g.restore()
  }
}

// Secret magic: a closed eye of a moon, the same for every spell.
const veil: Trace = (g) => {
  line(g, 9, () => {
    g.arc(0, 0, 104, 0.9, TAU - 0.9)
    g.quadraticCurveTo(-34, 0, 104 * Math.cos(0.9), 104 * Math.sin(0.9))
  }, true)
  for (let i = -2; i <= 2; i++) ring(g, 7 - Math.abs(i) * 1.5, 4, true, 0, TAU, 72, i * 32)
}

const SIGILS = { fire: flame, water: wave, earth: peak, air: gust, veil }
const SIGIL_KEYS = Object.keys(SIGILS) as (keyof typeof SIGILS)[]
// Centre x, y and size of the sigils when there are one, two or three.
const PLACES = [[[0, 0, 1]], [[-0.14, 0, 0.52], [0.14, 0, 0.52]], [[0, 0.15, 0.48], [-0.14, -0.09, 0.48], [0.14, -0.09, 0.48]]]

// extent: half-size of the layer's plane in drawing units (500 = the circle's radius). rim: ring repeated as a
// thin upright band, which is what keeps the circle visible edge-on.
const LAYERS = [
  { draw: outer, extent: 506, size: 1024, rim: 492, depth: -0.08, speed: 0.22, heads: 1, turn: 0.25, glow: 1.45 },
  { draw: script, extent: 420, size: 1024, rim: 405, depth: 0, speed: -0.34, heads: 2, turn: 0.6, glow: 1.3 },
  { draw: figure, extent: 340, size: 1024, rim: 296, depth: 0.09, speed: 0.16, heads: 1, turn: 0, glow: 1.35 },
]
/** Delay between one layer starting and the next. */
const STAGGER = 0.13

/** All sigils on one sheet, four to a row. */
function sigilSheet() {
  const canvas = document.createElement('canvas')
  canvas.width = 1280
  canvas.height = 640
  const g = canvas.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, 1280, 640)
  g.globalCompositeOperation = 'lighter'
  g.lineCap = g.lineJoin = 'round'
  SIGIL_KEYS.forEach((key, i) => {
    g.save()
    g.translate(160 + (i % 4) * 320, 160 + Math.floor(i / 4) * 320)
    SIGILS[key](g)
    g.restore()
  })
  const map = new THREE.CanvasTexture(canvas)
  map.anisotropy = 4
  const planes = [0, 1, 2].map((slot) => {
    const plane = new THREE.PlaneGeometry(0.64, 0.64)
    plane.setAttribute('slot', new THREE.BufferAttribute(new Float32Array(4).fill(slot), 1))
    return plane
  })
  return { map, geometry: mergeGeometries(planes)! }
}
let sheet: ReturnType<typeof sigilSheet> | undefined

let cache: { map: THREE.CanvasTexture; geometry: THREE.BufferGeometry }[] | undefined

function assets() {
  return (cache ??= LAYERS.map(({ draw, extent, size, rim }) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const g = canvas.getContext('2d')!
    g.fillStyle = '#000'
    g.fillRect(0, 0, size, size)
    g.translate(size / 2, size / 2)
    g.scale(size / 2 / extent, size / 2 / extent)
    g.globalCompositeOperation = 'lighter'
    g.lineCap = g.lineJoin = 'round'
    draw(g)
    const map = new THREE.CanvasTexture(canvas)
    map.anisotropy = 8

    // Plane and rim band in one geometry, sized for a circle of radius 1.
    const half = extent / 500
    const plane = new THREE.PlaneGeometry(half * 2, half * 2)
    const band = new THREE.CylinderGeometry(rim / 500, rim / 500, 0.022, 96, 1, true).rotateX(Math.PI / 2)
    const p = band.attributes.position
    for (let i = 0; i < p.count; i++) {
      // Every band vertex samples the ring line itself.
      band.attributes.uv.setXY(i, 0.5 + p.getX(i) / half / 2, 0.5 + p.getY(i) / half / 2)
    }
    return { map, geometry: mergeGeometries([plane, band])! }
  }))
}

export type WovenCircle = Circle & {
  /** Take the colours and sigils of these elements, or of veiled magic. flourish floods them in instead of switching. */
  wear(weave: Element[] | null, flourish?: boolean): void
}

export function createCircle(radius: number): WovenCircle {
  const root = new THREE.Group()
  const tints = [0, 1, 2].map(() => uniform(new THREE.Color()))
  const goals = tints.map(() => new THREE.Color())
  const layers = assets().map(({ map, geometry }, i) => {
    const spec = LAYERS[i]
    const progress = uniform(0)
    const pulse = uniform(1)

    const mask = texture(map)
    const p = uv().sub(0.5)
    const angle = fract(atan(p.y, p.x).div(TAU).add(spec.turn).mul(spec.heads))
    const behind = progress.mul(1.12).sub(angle)
    const drawn = smoothstep(0, 0.006, behind)
    const edge = drawn.mul(smoothstep(0, 0.11, behind).oneMinus())
    const white = mask.g.mul(0.3).add(edge.mul(0.7)).min(1)

    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    material.forceSinglePass = true
    material.fog = false
    material.colorNode = mix(tints[i], vec3(1), white)
      .mul(mask.r.mul(drawn).mul(pulse).mul(float(spec.glow).add(mask.g.mul(0.25)).add(edge.mul(2.5))))

    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.z = spec.depth * radius
    mesh.visible = false
    root.add(mesh)
    return { mesh, progress, pulse, speed: spec.speed }
  })

  sheet ??= sigilSheet()
  const places = tints.map(() => uniform(new THREE.Vector4())) // x, y, size, cell on the sheet
  const slot = attribute<'float'>('slot', 'float')
  const second = slot.greaterThan(0.5), third = slot.greaterThan(1.5)
  const place = select(third, places[2], select(second, places[1], places[0]))
  const cell = place.w
  const mark = texture(sheet.map, vec2(uv().x.add(cell.mod(4)), uv().y.add(floor(cell.div(4)).oneMinus())).div(vec2(4, 2)))
  const sigilDrawn = uniform(0), sigilGlow = uniform(1)
  const traced = smoothstep(0, 0.02, sigilDrawn.mul(1.05).sub(fract(atan(uv().y.sub(0.5), uv().x.sub(0.5)).div(TAU).add(0.75))))
  const ink = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
  ink.forceSinglePass = true
  ink.fog = false
  ink.positionNode = positionGeometry.mul(place.z).add(vec3(place.xy, 0))
  ink.colorNode = mix(select(third, tints[2], select(second, tints[1], tints[0])), vec3(1), mark.g.mul(0.3)).mul(mark.r).mul(traced).mul(sigilGlow)
  const sigils = new THREE.Mesh(sheet.geometry, ink)
  sigils.position.z = 0.18 * radius
  root.add(sigils)
  let opened = 0, fresh = 1, flash = 0

  return {
    root,
    open(amount) {
      layers.forEach(({ mesh, progress }, i) => {
        const t = THREE.MathUtils.clamp((amount - i * STAGGER) / (1 - LAYERS.length * STAGGER), 0, 1)
        const back = 1 + 3.5 * (t - 1) ** 3 + 2.5 * (t - 1) ** 2
        progress.value = t
        mesh.visible = t > 0
        mesh.scale.setScalar(radius * (0.78 + 0.22 * back))
      })
      opened = THREE.MathUtils.clamp((amount - LAYERS.length * STAGGER) / (1 - LAYERS.length * STAGGER), 0, 1)
      sigilDrawn.value = Math.min(opened, fresh)
      sigils.visible = opened > 0
      sigils.scale.setScalar(radius)
    },
    wear(weave, flourish = false) {
      const keys: (keyof typeof SIGILS)[] = weave ?? ['veil']
      places.forEach(({ value }, i) => {
        const [x, y, size] = PLACES[keys.length - 1][i] ?? [0, 0, 0]
        value.set(x, y, size, SIGIL_KEYS.indexOf(keys[i % keys.length]))
        goals[i].copy(MAGIC[keys[i % keys.length]])
        if (!flourish) tints[i].value.copy(goals[i])
      })
      flash = flourish ? 1 : 0
      fresh = flourish ? 0 : 1
    },
    update() {
      flash *= 1 - damp(5)
      fresh = Math.min(1, fresh + clock.dt * 2.2)
      tints.forEach(({ value }, i) => value.lerp(goals[i], damp(9)))
      sigilDrawn.value = Math.min(opened, fresh)
      sigilGlow.value = 1.9 + flash * 1.5
      // The sigils stay upright and sway instead of spinning.
      sigils.rotation.z = Math.sin(clock.time * 1.3) * 0.05
      layers.forEach((layer, i) => {
        layer.mesh.rotation.z += clock.dt * layer.speed
        layer.pulse.value = 1 + 0.09 * Math.sin(clock.time * 3.1 - i * 0.9) + flash
      })
    },
  }
}
