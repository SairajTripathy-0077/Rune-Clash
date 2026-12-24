// One pooled particle system: sparks, stars, flames, smoke, shards and drops, drawn hard-edged in a single draw call.
import * as THREE from 'three/webgpu'
import { cameraProjectionMatrix, cameraViewMatrix, cos, float, Fn, fwidth, If, instancedDynamicBufferAttribute, mix, positionGeometry, pow, screenSize, sin, smoothstep, sqrt, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl'
import type { Element } from '../rules/spells.ts'
import { clock } from './clock.ts'

const TAU = Math.PI * 2
const MAX = 1500
const STRIDE = 16 // x y z size, r g b solid, age shape rotation seed, stretch ember(r g b)
const SIM = 12 // vx vy vz life, drag rise pull spin, size grow delay -

/** Middle band of each element, linear. veil is magic whose elements are still secret. */
export const MAGIC: Record<Element | 'veil', THREE.Color> = {
  fire: new THREE.Color(0.98, 0.25, 0.008), // kept below 1: tone mapping turns brighter oranges pink
  water: new THREE.Color(0x3aa8ff),
  earth: new THREE.Color(0xc8a24a),
  air: new THREE.Color(0x8ff0c8),
  veil: new THREE.Color(0xb9a8ff),
}

export const SPARK = 0
export const STAR = 1
export const FLAME = 2
export const SMOKE = 3
/** A tumbling chunk of rock or ice in two flat tones, inked at the edge. */
export const SHARD = 4
/** A water drop flying round end first, with a hard highlight. */
export const DROP = 5

export interface Style {
  shape: number
  /** Linear colour of the middle band. The hotter and darker bands are derived from it. */
  color: THREE.Color
  /** 0 adds light, 1 covers what is behind. */
  solid: number
  size: number
  life: number
  /** Speed lost per second. */
  drag?: number
  /** Upward acceleration. Negative falls. */
  rise?: number
  /** Strength of the spring towards the focus given to emit. */
  pull?: number
  /** Size gained over its life, as a fraction. -1 shrinks to nothing. */
  grow?: number
  spin?: number
  /** Smoke only: the colour still glowing along its torn undersides while it is young. */
  ember?: THREE.Color
}

/** Tileable noise. Red: round cells, for billows. Green: soft clouds, for erosion. */
export const noiseMap = (() => {
  const size = 128
  const data = new Uint8Array(size * size * 4)
  const lattice = (cells: number) => Array.from({ length: cells * cells }, () => Math.random())
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const cloud = (values: number[], cells: number, u: number, v: number) => {
    const x = u * cells, y = v * cells, i = Math.floor(x), j = Math.floor(y)
    const at = (a: number, b: number) => values[(a % cells) + (b % cells) * cells]
    const fx = smooth(x - i), fy = smooth(y - j)
    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy
  }
  const cells = 6
  const px = lattice(cells), py = lattice(cells), coarse = lattice(8), fine = lattice(20)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size
    let near = 9
    const ci = Math.floor(u * cells), cj = Math.floor(v * cells)
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      const k = ((i + cells) % cells) + ((j + cells) % cells) * cells
      near = Math.min(near, Math.hypot(i + 0.15 + px[k] * 0.7 - u * cells, j + 0.15 + py[k] * 0.7 - v * cells))
    }
    const o = (x + y * size) * 4
    data[o] = 255 * Math.max(0, 1 - near)
    data[o + 1] = 255 * (cloud(coarse, 8, u, v) * 0.65 + cloud(fine, 20, u, v) * 0.35)
    data[o + 3] = 255
  }
  const map = new THREE.DataTexture(data, size, size)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.minFilter = map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
})()

/** A crisp, antialiased edge where field crosses zero. */
export const edge = (field: THREE.Node<'float'>) => field.div(fwidth(field).max(1e-4)).add(0.5).clamp()

/** The same hue pushed towards white, for the hottest band. */
export const hotter = (c: THREE.Node<'vec3'>) => pow(c.div(c.r.max(c.g).max(c.b).max(1e-3)), vec3(0.35)).mul(1.9)
/** The same hue, dark and saturated, for the coolest band. */
export const deeper = (c: THREE.Node<'vec3'>) => c.mul(c).mul(0.5)

function createMaterial(buffer: THREE.InterleavedBuffer): THREE.SpriteNodeMaterial {
  const a = instancedDynamicBufferAttribute<'vec4'>(buffer, 'vec4', STRIDE, 0)
  const b = instancedDynamicBufferAttribute<'vec4'>(buffer, 'vec4', STRIDE, 4)
  const c = instancedDynamicBufferAttribute<'vec4'>(buffer, 'vec4', STRIDE, 8)
  const d = instancedDynamicBufferAttribute<'vec4'>(buffer, 'vec4', STRIDE, 12)
  const material = new THREE.SpriteNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  })
  material.positionNode = a.xyz
  material.scaleNode = vec2(a.w.mul(d.x), a.w)
  material.rotationNode = c.z

  // Worked out once per corner instead of once per pixel.
  const mid = varying(b.rgb), hot = varying(hotter(b.rgb)), deep = varying(deeper(b.rgb))
  const depth = cameraViewMatrix.mul(vec4(a.xyz, 1)).z.negate()
  /** How far one screen pixel reaches across the quad, which is 2 wide. */
  const pixel = varying(depth.mul(4).div(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y.mul(screenSize.y).mul(a.w.max(1e-4))))
  // Up on the screen, seen from the turned quad.
  const up = varying(vec2(sin(c.z), cos(c.z)))
  const seed = c.w
  // Five random cuts make a shard. Each is linear across the quad, so the corners do the trigonometry.
  const corner = positionGeometry.xy.mul(2)
  const cut = (i: number) => {
    const angle = seed.mul(97.3 + i * 31).sin().mul(0.55).add(i * TAU / 5)
    return float(0.62).add(seed.mul(61.7 + i * 47).sin().mul(0.2)).sub(corner.dot(vec2(cos(angle), sin(angle))))
  }
  const cuts = varying(vec4(cut(0), cut(1), cut(2), cut(3)))
  const ridge = seed.mul(40)
  const last = varying(vec2(cut(4), corner.dot(vec2(cos(ridge), sin(ridge))).add(seed.mul(77).sin().mul(0.2)).mul(sin(ridge.add(c.z)).sign())))

  // One branch per shape, so a pixel only pays for its own. That rules out fwidth, hence the pixel size from above.
  material.outputNode = Fn(() => {
    const p = uv().mul(2).sub(1).toVar()
    const age = c.x.toVar(), shape = c.y.toVar(), size = pixel.toVar()
    const sharp = (field: THREE.Node<'float'>, slope = 1) => field.div(size.mul(slope)).add(0.5).clamp()
    const noise = (at: THREE.Node<'vec2'>) => texture(noiseMap, at.add(vec2(seed, seed.mul(7.31)))).level(float(0))
    const rgb = vec3(0).toVar(), shown = float(0).toVar()
    const tail = p.x.add(1).mul(0.5)

    If(shape.lessThan(SPARK + 0.5), () => {
      const field = tail.mul(0.85).min(p.x.oneMinus().mul(2.5)).sub(p.y.abs()).toVar()
      rgb.assign(mix(mid, hot, sharp(field.sub(0.16))))
      shown.assign(sharp(field))
    }).ElseIf(shape.lessThan(STAR + 0.5), () => {
      const field = float(1).sub(sqrt(p.x.abs())).sub(sqrt(p.y.abs())).toVar()
      rgb.assign(mix(mid, hot, sharp(field.sub(0.16), 2)))
      shown.assign(sharp(field, 2))
    }).ElseIf(shape.lessThan(FLAME + 0.5), () => {
      // A curling teardrop, round at the left and pointed at the right. Its noise streams towards the tip.
      const n = noise(vec2(p.x.mul(0.16).sub(age.mul(0.5)), p.y.mul(0.13))).g
      const curl = p.y.add(sin(p.x.mul(3).sub(age.mul(8)).add(seed.mul(40))).mul(0.2).mul(tail))
      const field = sqrt(tail).mul(p.x.oneMinus()).mul(0.72).sub(curl.abs()).sub(n.sub(0.25).mul(0.5)).sub(age.mul(age).mul(0.75)).toVar()
      const heat = field.sub(age.mul(0.28))
      rgb.assign(mix(mix(deep, mid, sharp(heat.sub(0.1))), hot, sharp(heat.sub(0.27))))
      shown.assign(sharp(field))
    }).ElseIf(shape.lessThan(SMOKE + 0.5), () => {
      // Its noise stays put, so a puff keeps its billows while it erodes. Lit from above, whatever way it has turned.
      const n = noise(p.mul(0.21)).toVar()
      const r = p.length()
      const field = float(0.62).sub(r).add(n.r.sub(0.45).mul(0.6)).sub(smoothstep(0.25, 1, age).mul(n.g.mul(1.5).add(0.25))).toVar()
      const height = p.dot(up)
      const lit = sharp(height.mul(0.5).add(n.r.mul(0.95)).sub(r.mul(0.25)).sub(0.5))
      // Young puffs are still burning along their torn undersides.
      const embers = sharp(smoothstep(0.55, 0.1, age).mul(n.g.mul(0.5).sub(height.mul(0.22))).sub(0.03).sub(field)).mul(d.y.add(d.z).add(d.w).mul(1000).min(1))
      rgb.assign(mix(mix(mid.mul(0.36), mid, lit), d.yzw, embers))
      shown.assign(sharp(field))
    }).ElseIf(shape.lessThan(SHARD + 0.5), () => {
      const field = cuts.x.min(cuts.y).min(cuts.z).min(cuts.w).min(last.x).toVar()
      rgb.assign(mix(mid.mul(0.1), mix(mid.mul(0.4), mid, sharp(last.y)), sharp(field.sub(0.09))))
      shown.assign(sharp(field))
    }).Else(() => {
      const field = tail.mul(sqrt(p.x.oneMinus())).mul(0.7).sub(p.y.abs()).toVar()
      const gleam = p.sub(vec2(0.3, 0)).sub(up.mul(0.17)).mul(vec2(1, 1.7)).length()
      rgb.assign(mix(mix(mid.mul(0.4), mid, sharp(field.sub(0.1))), hot, sharp(float(0.17).sub(gleam))))
      shown.assign(sharp(field))
    })
    return vec4(rgb.mul(shown), shown.mul(b.a))
  })()
  return material
}

export interface Particles {
  object: THREE.Sprite
  /** Sizes and lives vary by about a third around the style. focus is followed live. Does nothing when the pool is full. */
  emit(style: Style, x: number, y: number, z: number, vx: number, vy: number, vz: number, scale?: number, delay?: number, focus?: THREE.Vector3): void
  /** 0-1. Weak devices get a share of the particles. */
  density: number
  update(camera: THREE.Camera): void
}

export function createParticles(): Particles {
  const gpu = new Float32Array(MAX * STRIDE)
  const sim = new Float32Array(MAX * SIM)
  const buffer = new THREE.InstancedInterleavedBuffer(gpu, STRIDE)
  const object = new THREE.Sprite(createMaterial(buffer) as never)
  object.frustumCulled = false
  object.renderOrder = 10
  object.count = 2
  const targets: (THREE.Vector3 | undefined)[] = new Array(MAX)
  // Only the living are sent to the graphics card. three empties the list after every upload, so the one entry is put back.
  const range = { start: 0, count: 0 }
  let live = 0
  // Drawn for a few frames even when empty, so the shader is ready before the first spell.
  let warming = 4

  const particles: Particles = {
    object,
    density: 1,
    emit(style, x, y, z, vx, vy, vz, scale = 1, delay = 0, focus) {
      if (live === MAX || (particles.density < 1 && Math.random() > particles.density)) return
      const g = live * STRIDE, s = live * SIM
      targets[live++] = focus
      const vary = 0.7 + Math.random() * 0.6
      gpu[g] = x; gpu[g + 1] = y; gpu[g + 2] = z; gpu[g + 3] = 0
      gpu[g + 4] = style.color.r; gpu[g + 5] = style.color.g; gpu[g + 6] = style.color.b; gpu[g + 7] = style.solid
      gpu[g + 8] = 0; gpu[g + 9] = style.shape; gpu[g + 10] = style.shape === STAR ? 0 : Math.random() * 6.28; gpu[g + 11] = Math.random()
      gpu[g + 12] = 1; gpu[g + 13] = style.ember?.r ?? 0; gpu[g + 14] = style.ember?.g ?? 0; gpu[g + 15] = style.ember?.b ?? 0
      sim[s] = vx; sim[s + 1] = vy; sim[s + 2] = vz; sim[s + 3] = style.life * (0.7 + Math.random() * 0.6)
      sim[s + 4] = style.drag ?? 0; sim[s + 5] = style.rise ?? 0; sim[s + 6] = style.pull ?? 0; sim[s + 7] = (style.spin ?? 0) * (Math.random() * 2 - 1)
      sim[s + 8] = style.size * scale * vary; sim[s + 9] = style.grow ?? 0; sim[s + 10] = delay
    },
    update(camera) {
      const { dt } = clock
      const m = camera.matrixWorldInverse.elements
      const before = live
      let kept = 0
      for (let i = 0; i < live; i++) {
        const g = i * STRIDE, s = i * SIM
        if (sim[s + 10] > 0) sim[s + 10] -= dt
        else {
          gpu[g + 8] += dt / sim[s + 3]
          if (gpu[g + 8] >= 1) continue
          const focus = targets[i]
          if (focus) {
            const pull = sim[s + 6] * dt
            sim[s] += (focus.x - gpu[g]) * pull; sim[s + 1] += (focus.y - gpu[g + 1]) * pull; sim[s + 2] += (focus.z - gpu[g + 2]) * pull
          }
          const keep = Math.exp(-sim[s + 4] * dt)
          sim[s] *= keep; sim[s + 1] = (sim[s + 1] + sim[s + 5] * dt) * keep; sim[s + 2] *= keep
          gpu[g] += sim[s] * dt; gpu[g + 1] += sim[s + 1] * dt; gpu[g + 2] += sim[s + 2] * dt
          // Sparks bounce off the floor.
          if (gpu[g + 1] < 0.03 && sim[s + 1] < 0) { gpu[g + 1] = 0.03; sim[s + 1] *= -0.35 }
          const age = gpu[g + 8], left = 1 - age
          const size = sim[s + 8] * (1 + sim[s + 9] * (1 - left * left))
          gpu[g + 3] = size

          const shape = gpu[g + 9]
          if (shape === SPARK || shape === FLAME || shape === DROP) {
            // Point along the motion as the camera sees it, perspective included.
            const x = gpu[g], y = gpu[g + 1], z = gpu[g + 2], vx = sim[s], vy = sim[s + 1], vz = sim[s + 2]
            const depth = Math.min(-0.1, m[2] * x + m[6] * y + m[10] * z + m[14])
            const toward = (m[2] * vx + m[6] * vy + m[10] * vz) / depth
            const sx = m[0] * vx + m[4] * vy + m[8] * vz - (m[0] * x + m[4] * y + m[8] * z + m[12]) * toward
            const sy = m[1] * vx + m[5] * vy + m[9] * vz - (m[1] * x + m[5] * y + m[9] * z + m[13]) * toward
            const speed = Math.hypot(sx, sy)
            if (speed > 0.01) gpu[g + 10] = Math.atan2(sy, sx)
            gpu[g + 12] = shape === SPARK ? Math.min(14, 2.5 + (speed * 0.035) / Math.max(size, 0.01)) : 1.5
          } else {
            gpu[g + 10] += sim[s + 7] * dt
            // Foreshortening, so a chunk seems to tumble in depth.
            if (shape === SHARD) gpu[g + 12] = 0.55 + 0.45 * Math.abs(Math.sin(gpu[g + 10] * 1.7))
          }
        }
        // Closing gaps in order keeps the draw order stable, so overlapping smoke never flickers.
        if (kept !== i) {
          gpu.copyWithin(kept * STRIDE, g, g + STRIDE)
          sim.copyWithin(kept * SIM, s, s + SIM)
          targets[kept] = targets[i]
        }
        kept++
      }
      live = kept
      // Never below 2: the renderer treats a single instance as a different object and would rebuild its shader.
      object.count = Math.max(2, live)
      for (let i = live; i < 2; i++) gpu[i * STRIDE + 3] = 0
      object.visible = live > 0 || warming > 0
      if (warming > 0) warming--
      if (!before) return
      range.count = object.count * STRIDE
      buffer.updateRanges.length = 0
      buffer.updateRanges.push(range)
      buffer.needsUpdate = true
    },
  }
  return particles
}
