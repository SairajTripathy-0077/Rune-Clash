// One pooled particle system: sparks, stars, flame licks and smoke puffs, drawn hard-edged in a single draw call.
import * as THREE from 'three/webgpu'
import { cos, float, fwidth, instancedDynamicBufferAttribute, mix, select, sin, smoothstep, sqrt, texture, uv, vec2, vec3, vec4 } from 'three/tsl'
import { clock } from './clock.ts'

const MAX = 900
const STRIDE = 16 // x y z size, r g b solid, age shape rotation seed, stretch - - -
const SIM = 12 // vx vy vz life, drag rise pull spin, size grow delay -

export const SPARK = 0
export const STAR = 1
export const FLAME = 2
export const SMOKE = 3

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
  /** Strength of the spring towards the focus. */
  pull?: number
  /** Size gained over its life, as a fraction. -1 shrinks to nothing. */
  grow?: number
  spin?: number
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

function createMaterial(buffer: THREE.InterleavedBuffer): THREE.SpriteNodeMaterial {
  const a = instancedDynamicBufferAttribute<'vec4'>(buffer, 'vec4', STRIDE, 0)
  const b = instancedDynamicBufferAttribute<'vec4'>(buffer, 'vec4', STRIDE, 4)
  const c = instancedDynamicBufferAttribute<'vec4'>(buffer, 'vec4', STRIDE, 8)
  const stretch = instancedDynamicBufferAttribute<'vec4'>(buffer, 'vec4', STRIDE, 12).x
  const material = new THREE.SpriteNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  })
  material.positionNode = a.xyz
  material.scaleNode = vec2(a.w.mul(stretch), a.w)
  material.rotationNode = c.z

  const p = uv().mul(2).sub(1).toVar()
  const age = c.x, shape = c.y, seed = c.w
  const isFlame = shape.equal(FLAME), isSmoke = shape.equal(SMOKE)
  // Flame noise streams towards the tip. Smoke noise stays put, so puffs keep their billows as they erode.
  const flow = select(isFlame, vec2(p.x.mul(0.16).sub(age.mul(0.5)), p.y.mul(0.13)), p.mul(0.21))
  const n = texture(noiseMap, flow.add(vec2(seed, seed.mul(7.31))))
  const r = p.length()

  const tail = p.x.add(1).mul(0.5)
  const spark = tail.mul(0.85).min(p.x.oneMinus().mul(2.5)).sub(p.y.abs())

  const star = float(1).sub(sqrt(p.x.abs())).sub(sqrt(p.y.abs()))

  // A curling teardrop, round at the left and pointed at the right.
  const curl = p.y.add(sin(p.x.mul(3).sub(age.mul(8)).add(seed.mul(40))).mul(0.2).mul(tail))
  const flame = sqrt(tail).mul(p.x.oneMinus()).mul(0.72).sub(curl.abs()).sub(n.g.sub(0.25).mul(0.5)).sub(age.mul(age).mul(0.75))

  const eaten = smoothstep(0.25, 1, age).mul(n.g.mul(1.5).add(0.25))
  const smoke = float(0.62).sub(r).add(n.r.sub(0.45).mul(0.6)).sub(eaten)

  const field = select(isSmoke, smoke, select(isFlame, flame, select(shape.equal(STAR), star, spark))).toVar()
  const shown = edge(field)

  const mid = b.rgb
  const hot = mix(mid, vec3(1, 0.75, 0.2), 0.85).mul(1.9)
  const deep = mid.mul(mid).mul(0.5)

  // Spark and star: bright core in a coloured edge. Flame: three bands that cool with age.
  const heat = field.sub(age.mul(select(isFlame, float(0.28), float(0))))
  const fire = mix(mix(deep, mid, edge(heat.sub(select(isFlame, float(0.1), float(-1))))), hot, edge(heat.sub(select(isFlame, float(0.27), float(0.16)))))

  // Lit from above in screen space, whatever way the puff has turned.
  const up = p.dot(vec2(sin(c.z), cos(c.z)))
  const lit = edge(up.mul(0.5).add(n.r.mul(0.95)).sub(r.mul(0.25)).sub(0.5))
  // Young puffs are still burning along their torn undersides.
  const embers = edge(smoothstep(0.55, 0.1, age).mul(n.g.mul(0.5).sub(up.mul(0.22))).sub(0.03).sub(field))
  const ash = mix(mix(mid.mul(0.36), mid, lit), vec3(0.98, 0.2, 0.005), embers)

  const rgb = select(isSmoke, ash, fire)
  material.outputNode = vec4(rgb.mul(shown), shown.mul(b.a))
  return material
}

export interface Particles {
  object: THREE.Sprite
  /** What styles with pull are drawn towards. */
  focus: THREE.Vector3
  /** Sizes and lives vary by about a third around the style. Does nothing when the pool is full. */
  emit(style: Style, x: number, y: number, z: number, vx: number, vy: number, vz: number, scale?: number, delay?: number): void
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
  const focus = new THREE.Vector3()
  let live = 0

  return {
    object,
    focus,
    emit(style, x, y, z, vx, vy, vz, scale = 1, delay = 0) {
      if (live === MAX) return
      const g = live * STRIDE, s = live * SIM
      live++
      const vary = 0.7 + Math.random() * 0.6
      gpu[g] = x; gpu[g + 1] = y; gpu[g + 2] = z; gpu[g + 3] = 0
      gpu[g + 4] = style.color.r; gpu[g + 5] = style.color.g; gpu[g + 6] = style.color.b; gpu[g + 7] = style.solid
      gpu[g + 8] = 0; gpu[g + 9] = style.shape; gpu[g + 10] = style.shape === STAR ? 0 : Math.random() * 6.28; gpu[g + 11] = Math.random()
      gpu[g + 12] = 1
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
          const pull = sim[s + 6] * dt
          const keep = Math.exp(-sim[s + 4] * dt)
          sim[s] = (sim[s] + (focus.x - gpu[g]) * pull) * keep
          sim[s + 1] = (sim[s + 1] + (focus.y - gpu[g + 1]) * pull + sim[s + 5] * dt) * keep
          sim[s + 2] = (sim[s + 2] + (focus.z - gpu[g + 2]) * pull) * keep
          gpu[g] += sim[s] * dt; gpu[g + 1] += sim[s + 1] * dt; gpu[g + 2] += sim[s + 2] * dt
          // Sparks bounce off the floor.
          if (gpu[g + 1] < 0.03 && sim[s + 1] < 0) { gpu[g + 1] = 0.03; sim[s + 1] *= -0.35 }
          const age = gpu[g + 8], left = 1 - age
          const size = sim[s + 8] * (1 + sim[s + 9] * (1 - left * left))
          gpu[g + 3] = size

          const shape = gpu[g + 9]
          if (shape === SPARK || shape === FLAME) {
            // Point along the motion as the camera sees it, perspective included.
            const x = gpu[g], y = gpu[g + 1], z = gpu[g + 2], vx = sim[s], vy = sim[s + 1], vz = sim[s + 2]
            const depth = Math.min(-0.1, m[2] * x + m[6] * y + m[10] * z + m[14])
            const toward = (m[2] * vx + m[6] * vy + m[10] * vz) / depth
            const sx = m[0] * vx + m[4] * vy + m[8] * vz - (m[0] * x + m[4] * y + m[8] * z + m[12]) * toward
            const sy = m[1] * vx + m[5] * vy + m[9] * vz - (m[1] * x + m[5] * y + m[9] * z + m[13]) * toward
            const speed = Math.hypot(sx, sy)
            if (speed > 0.01) gpu[g + 10] = Math.atan2(sy, sx)
            gpu[g + 12] = shape === SPARK ? Math.min(14, 2.5 + (speed * 0.035) / Math.max(size, 0.01)) : 1.5
          } else gpu[g + 10] += sim[s + 7] * dt
        }
        // Closing gaps in order keeps the draw order stable, so overlapping smoke never flickers.
        if (kept !== i) {
          gpu.copyWithin(kept * STRIDE, g, g + STRIDE)
          sim.copyWithin(kept * SIM, s, s + SIM)
        }
        kept++
      }
      live = kept
      // Never below 2: the renderer treats a single instance as a different object and would rebuild its shader.
      object.count = Math.max(2, live)
      for (let i = live; i < 2; i++) gpu[i * STRIDE + 3] = 0
      if (before) buffer.needsUpdate = true
    },
  }
}
