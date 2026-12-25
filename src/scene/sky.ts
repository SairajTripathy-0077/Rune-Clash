import * as THREE from 'three/webgpu'
import {
  Fn, If, atan, cameraPosition, color, dot, float, floor, fract, fwidth, interleavedGradientNoise, length, log2, max, min, mix,
  normalize, positionWorld, renderGroup, screenCoordinate, sin, smoothstep, texture, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl'
import { clock } from './clock.ts'
import { MOON, graded } from './toon.ts'

type Float = THREE.Node<'float'>
type Vec3 = THREE.Node<'vec3'>

const TAU = Math.PI * 2
const WIDTH = 2048
const HEIGHT = 256
const smooth = THREE.MathUtils.smoothstep

/** Value noise that repeats every `px` by `py` cells. */
function periodicNoise(px: number, py: number, random: () => number): (x: number, y: number) => number {
  const grid = Float32Array.from({ length: px * py }, random)
  const at = (x: number, y: number) => grid[(((y % py) + py) % py) * px + (((x % px) + px) % px)]
  return (x, y) => {
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const fx = smooth(x - x0, 0, 1)
    const fy = smooth(y - y0, 0, 1)
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx
    return top + (bottom - top) * fy
  }
}

function seeded(seed: number): () => number {
  let s = seed
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

function dataTexture(data: Uint8Array, width: number, height: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, width, height)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

/**
 * One tiling cloud bank: billowing tops, solid below. R is distance to the silhouette (edge at 0.5),
 * G and B the sideways and upward normal, A stretched noise for wisps.
 */
function bakeClouds(): THREE.DataTexture {
  const random = seeded(7)
  const depth = new Float32Array(WIDTH * HEIGHT).fill(-1e9)
  const edge = new Float32Array(WIDTH * HEIGHT)
  let nx = new Float32Array(WIDTH * HEIGHT)
  let ny = new Float32Array(WIDTH * HEIGHT)

  // Each heap is a dome of puffs. Shading mostly follows the dome, so puffs only scallop its shadow line.
  const heap = (order: number, cx: number, base: number, w: number, h: number) => {
    const puff = (px: number, py: number, r: number) => {
      for (let y = Math.max(0, Math.floor(py - r - 6)); y < Math.min(HEIGHT, py + r + 6); y++) {
        for (let x = Math.floor(px - r - 6); x < px + r + 6; x++) {
          const dx = (x - px) / r
          const dy = (y - py) / r
          const d = Math.hypot(dx, dy)
          const i = y * WIDTH + (((x % WIDTH) + WIDTH) % WIDTH)
          edge[i] = Math.max(edge[i], 0.5 + ((1 - d) * r) / 12)
          const front = order * 1000 + r * Math.sqrt(1 - d * d)
          if (d >= 1 || front <= depth[i]) continue
          depth[i] = front
          nx[i] = dx * 0.38 + ((x - cx) / w) * 0.75
          ny[i] = -dy * 0.38 + ((base - y) / h) * 1.15 - 0.3
        }
      }
    }
    for (let i = 0; i < 90; i++) {
      const angle = random() * Math.PI
      const out = Math.sqrt(random()) * 0.9
      const r = h * (0.38 - 0.24 * out) * (0.8 + 0.4 * random())
      puff(cx + Math.cos(angle) * out * w, base - Math.sin(angle) * out * h, r)
    }
  }
  const HEAPS = 34
  for (let i = 0; i < HEAPS; i++) {
    const down = i / HEAPS
    const h = 46 + 58 * random()
    heap(i, ((i * 0.618) % 1) * WIDTH, Math.max(h * 1.25 + 4, 96 + down * 230), h * (1.5 + 1.3 * random()), h)
  }
  // Soften the seams between puffs, or their stair-steps show when a row is magnified.
  const blur = (from: Float32Array<ArrayBuffer>) => from.map((_, i) => {
    const row = i - (i % WIDTH)
    const left = row + ((i + WIDTH - 1) % WIDTH)
    const right = row + ((i + 1) % WIDTH)
    return (from[i] * 2 + from[left] + from[right] + (from[i - WIDTH] ?? from[i]) + (from[i + WIDTH] ?? from[i])) / 6
  })
  nx = blur(blur(nx))
  ny = blur(blur(ny))

  const coarse = periodicNoise(128, 16, random)
  const fine = periodicNoise(256, 32, random)
  const wispA = periodicNoise(12, 12, random)
  const wispB = periodicNoise(32, 40, random)
  const wispC = periodicNoise(90, 90, random)
  const data = new Uint8Array(WIDTH * HEIGHT * 4)
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const i = y * WIDTH + x
      const u = x / WIDTH
      const v = y / HEIGHT
      const rough = coarse(u * 128, v * 16) * 0.6 + fine(u * 256, v * 32) * 0.4 - 0.5
      data[i * 4] = 255 * Math.min(1, Math.max(edge[i], smooth(v, 0.3, 0.36)))
      data[i * 4 + 1] = 127.5 + 127.5 * THREE.MathUtils.clamp(nx[i] + rough * 0.22, -1, 1)
      data[i * 4 + 2] = 127.5 + 127.5 * THREE.MathUtils.clamp(ny[i] + rough * 0.3, -1, 1)
      data[i * 4 + 3] = 255 * (wispA(u * 12, v * 12) * 0.5 + wispB(u * 32, v * 40) * 0.32 + wispC(u * 90, v * 90) * 0.18)
    }
  }
  return dataTexture(data, WIDTH, HEIGHT)
}

/** The moon's face, thresholded in the shader: R dark seas, G crater floors, B lit crater rims. */
function bakeMoon(): THREE.DataTexture {
  const size = 256
  const random = seeded(21)
  const a = periodicNoise(5, 5, random)
  const b = periodicNoise(13, 13, random)
  const craters = Array.from({ length: 26 }, () => {
    const angle = random() * TAU
    const from = Math.sqrt(random()) * 0.9
    return [Math.cos(angle) * from, Math.sin(angle) * from, 0.025 + 0.11 * random() ** 2.5]
  })
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size
      const v = (y + 0.5) / size
      let floorOf = 0
      let rim = 0
      for (const [cx, cy, r] of craters) {
        const px = u * 2 - 1 - cx
        const py = v * 2 - 1 - cy
        const d = Math.hypot(px, py) + (b(u * 13, v * 13) - 0.5) * r * 0.3
        floorOf = Math.max(floorOf, 0.5 + (r - d) * 14)
        rim = Math.max(rim, 0.5 + Math.min(r * 1.28 - d, d - r) * 14 - Math.max(0, px + py) * 9)
      }
      const i = (y * size + x) * 4
      data[i] = 255 * (a(u * 5, v * 5) * 0.72 + b(u * 13, v * 13) * 0.28)
      data[i + 1] = 255 * THREE.MathUtils.clamp(floorOf, 0, 1)
      data[i + 2] = 255 * THREE.MathUtils.clamp(rim, 0, 1)
    }
  }
  return dataTexture(data, size, size)
}

const MOON_SIZE = Math.sin(THREE.MathUtils.degToRad(7.5))
/** Each row of the cloud sea is this much bigger than the row behind it. */
const GROWTH = 2.1
const FIRST_ROW = 0.022

const constant = (v: THREE.Vector3) => vec3(v.x, v.y, v.z)

/** time: the drift of the clouds, in seconds. */
function skyColor(time: Float) {
  const clouds = bakeClouds()
  const moonFace = bakeMoon()
  const right = new THREE.Vector3(0, 1, 0).cross(MOON).normalize().negate()
  const up = right.clone().cross(MOON).normalize()
  const moonFlat = new THREE.Vector2(MOON.x, MOON.z).normalize()

  return Fn(() => {
    const dir = normalize(positionWorld.sub(cameraPosition)).toVar()
    const flat = max(length(dir.xz), 0.001).toVar()
    const rise = dir.y.div(flat).toVar()
    const pixel = fwidth(dir).length().toVar() // radians, roughly
    const pixelRise = fwidth(rise).toVar()
    const facing = dir.xz.div(flat).toVar()
    const towardMoon = facing.dot(vec2(moonFlat.x, moonFlat.y)).toVar()
    const moonIsRight = facing.x.mul(moonFlat.y).sub(facing.y.mul(moonFlat.x)).toVar()
    const underMoon = smoothstep(0.2, 1, towardMoon).toVar()
    const turn = atan(dir.x, dir.z.negate()).div(TAU).toVar()

    const haze = mix(color(0x4a3676), color(0x2b5f80), underMoon.mul(0.9)).toVar()

    const glow = mix(color(0x9a4684), color(0x3f9fa8), underMoon).toVar()

    /** A cloud bank, cel-shaded in three bands. Returns colour and coverage. */
    const bank = (u: Float, v: Float, texels: Float, far: Float) => {
      const s = texture(clouds, vec2(u, v.clamp(0.02, 0.97))).level(max(log2(texels), 0)).toVar()
      const soft = texels.mul(0.06).add(0.01)
      const side = s.g.mul(2).sub(1)
      const lift = s.b.mul(2).sub(1)
      const light = side.mul(moonIsRight).mul(0.6).add(lift.mul(0.85)).toVar()
      const shadow = mix(color(0x1e1b42), color(0x1b2450), underMoon)
      const middle = mix(color(0x2b2656), color(0x2a3a6e), underMoon)
      const lit = mix(color(0x4d4582), color(0x6d90c2), underMoon)
      const band = mix(shadow, middle, smoothstep(float(0.12).sub(soft), soft.add(0.12), light)).toVar()
      band.assign(mix(band, lit, smoothstep(float(0.6).sub(soft), soft.add(0.6), light)))
      band.assign(mix(band, haze, far))
      return vec4(band, smoothstep(float(0.5).sub(soft), soft.add(0.5), s.r))
    }

    const result = vec3(0).toVar()

    If(rise.greaterThan(-FIRST_ROW * GROWTH), () => {
      // Open sky.
      const h = max(rise, 0).toVar()
      result.assign(mix(glow, color(0x6a3590), smoothstep(0, 0.2, h)))
      result.assign(mix(result, color(0x24145a), smoothstep(0.1, 0.36, h)))
      result.assign(mix(result, color(0x0a0824), smoothstep(0.3, 1.1, h)))

      const fromMoon = vec2(dir.dot(constant(right)), dir.dot(constant(up))).div(MOON_SIZE).toVar()
      const radius = length(fromMoon).add(dir.dot(constant(MOON)).lessThan(0).select(100, 0)).toVar()

      // Stars: one per grid cell, pushed onto the sphere, dropped if that leaves its cell.
      If(rise.greaterThan(0.1).and(radius.greaterThan(1.05)), () => {
        const N = 30
        const p = dir.mul(N).toVar()
        const cell = floor(p).toVar()
        const q = fract(cell.mul(vec3(0.1031, 0.103, 0.0973))).toVar()
        q.addAssign(dot(q, q.yxz.add(33.33)))
        const h3 = fract(q.xxy.add(q.yxx).mul(q.zyx)).toVar()
        const star = normalize(cell.add(h3)).mul(N).toVar()
        const rare = fract(h3.x.mul(91.7).add(h3.y.mul(37.3))).toVar()
        const size = max(rare.pow(12).mul(0.2).add(0.028), pixel.mul(N * 1.1)).toVar()
        const inset = star.sub(cell).sub(0.5).abs()
        const fits = max(inset.x, max(inset.y, inset.z)).lessThan(size.negate().add(0.5))
        const off = p.sub(star).toVar()
        const across = off.x.mul(facing.y).sub(off.z.mul(facing.x)).abs()
        const along = off.y.div(flat).abs()
        const round = smoothstep(0.35, 1, length(off).div(size)).oneMinus()
        const glint = smoothstep(0.55, 1, across.div(size).sqrt().add(along.div(size).sqrt())).oneMinus()
        const shape = rare.greaterThan(0.93).select(glint, round)
        const twinkle = sin(time.mul(h3.z.mul(1.2).add(0.5)).add(h3.x.mul(TAU))).mul(0.3).add(0.7)
        const strength = rare.pow(3).mul(0.75).add(0.1).mul(rare.greaterThan(0.6).select(twinkle, 1))
        const tint = mix(color(0xffc9e6), color(0xa9e4ff), h3.y)
        result.addAssign(tint.mul(shape).mul(strength).mul(fits.select(1, 0)).mul(smoothstep(0.1, 0.45, rise)))
      })

      // Halo in steps, then the disc.
      If(radius.lessThan(3.4), () => {
        const line = pixel.div(MOON_SIZE).toVar()
        const step = (r: number) => smoothstep(float(r).sub(line), line.add(r), radius).oneMinus()
        const halo = step(1.35).mul(0.09).add(step(1.95).mul(0.05)).add(step(2.8).mul(0.03)).add(smoothstep(1, 3.4, radius).oneMinus().pow(2).mul(0.16))
        result.addAssign(color(0x7a9cff).mul(halo))
        If(radius.lessThan(1.05), () => {
          const face = texture(moonFace, fromMoon.mul(0.5).add(0.5)).level(float(0)).toVar()
          const disc = vec3(1.14, 1.06, 0.9).toVar()
          disc.assign(mix(disc, vec3(0.66, 0.65, 0.74), smoothstep(0.5, 0.56, face.r)))
          disc.mulAssign(mix(1, 0.78, smoothstep(0.42, 0.58, face.g)))
          disc.assign(mix(disc, vec3(1.2, 1.14, 1), smoothstep(0.4, 0.6, face.b).mul(0.8)))
          result.assign(mix(result, disc, step(1)))
        })
      })

      // Wisps, then the distant cloud bank on the horizon.
      If(rise.lessThan(0.5), () => {
        const w = texture(clouds, vec2(turn.mul(3).add(time.mul(0.0006)), rise.mul(3.2).add(turn.mul(TAU).sin().mul(0.05)))).level(float(0)).a
        const wisp = smoothstep(0.59, 0.61, w).mul(0.45).add(smoothstep(0.64, 0.655, w).mul(0.55)).mul(smoothstep(0.06, 0.14, rise)).mul(smoothstep(0.2, 0.5, rise).oneMinus())
        result.assign(mix(result, mix(color(0x7a4a9e), color(0x7fb2d8), underMoon), wisp.mul(0.45)))
      })
      const crest = sin(turn.mul(TAU * 2).add(1.2)).mul(0.03).add(0.13).toVar()
      If(rise.lessThan(crest), () => {
        const b = bank(turn.mul(3).add(time.mul(0.0004)), crest.sub(rise).div(0.3), pixelRise.mul(HEIGHT / 0.3), smoothstep(0.1, -0.02, rise).mul(0.4).add(0.35)).toVar()
        result.assign(mix(result, b.rgb, b.a))
      })
    })

    // The cloud sea: rows that grow towards the viewer, each one hiding the foot of the row behind.
    If(rise.lessThan(-FIRST_ROW), () => {
      const down = min(rise.negate(), 6).toVar()
      const row = floor(log2(down.div(FIRST_ROW)).div(Math.log2(GROWTH))).toVar()
      const layer = (index: Float) => {
        const start = float(GROWTH).pow(index).mul(FIRST_ROW).toVar()
        const span = start.mul(GROWTH * GROWTH - 1).toVar()
        const repeats = max(floor(float(TAU / 8).div(span).add(0.5)), 1)
        const u = turn.mul(repeats).add(index.mul(0.381)).add(time.mul(0.0012))
        const far = smoothstep(0, 0.3, start).oneMinus().mul(0.75)
        return bank(u, down.sub(start).div(span), pixelRise.mul(HEIGHT).div(span), far)
      }
      If(row.greaterThan(0.5), () => {
        result.assign(layer(row.sub(1)).rgb)
      })
      const front = layer(row).toVar()
      result.assign(mix(result, front.rgb, front.a))
      result.assign(mix(result, color(0x0b0926), smoothstep(0.6, 2.5, down)))
    })

    return result as Vec3
  })()
}

/** Dither, or the dark gradient shows bands. */
const grain = interleavedGradientNoise(screenCoordinate.xy).sub(0.5)

function dome(colour: THREE.Node<'vec3'>): THREE.Mesh {
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false })
  material.colorNode = colour
  const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 24, 12), material)
  sky.renderOrder = 1000 // after everything solid, so hidden pixels cost nothing
  sky.frustumCulled = false
  return sky
}

/** Night sky, moon and cloud sea, worked out for every pixel of every frame. Beautiful but slow. */
export const createSky = (): THREE.Mesh => dome(skyColor(uniform(0).onRenderUpdate(() => clock.time)).add(grain.div(700)))

/** A painting reaches this much further than the screen, so the camera can sway and shake inside it. */
const REACH = 1.12
type Painting = { target: THREE.RenderTarget; view: THREE.Matrix4 }

/**
 * The same sky from paintings. While the camera glides, a rough one is made for every frame. Once it rests, a fine one is made in
 * strips over many frames and shown until the next is ready, which keeps clouds drifting and stars twinkling for almost nothing.
 */
export function createPaintedSky(renderer: THREE.WebGPURenderer) {
  const time = uniform(0)
  const room = new THREE.Scene()
  room.add(dome(graded(skyColor(time)).add(grain.div(255))))
  const eye = new THREE.PerspectiveCamera()
  eye.coordinateSystem = renderer.coordinateSystem
  const size = new THREE.Vector2(), corner = new THREE.Vector4(), toScreen = new THREE.Matrix4()
  const painting = (): Painting => {
    const target = new THREE.RenderTarget(1, 1, { depthBuffer: false })
    return { target, view: new THREE.Matrix4() }
  }
  const rough = painting()
  let fine = painting(), next = painting()
  let shown = rough
  let strip = -1
  let strips = 1

  const picture = texture(rough.target.texture)
  const view = uniform(new THREE.Matrix4()).setGroup(renderGroup)
  const spot = varying(view.mul(vec4(positionWorld.sub(cameraPosition), 1))) as unknown as THREE.Node<'vec4'>
  const shade = picture.sample(spot.xy.div(spot.w).mul(vec2(0.5, -0.5)).add(0.5)).rgb
  const mesh = dome(shade.mul(shade))
  mesh.matrixAutoUpdate = false
  ;(mesh.material as THREE.Material).userData.finished = true

  /** Point the painter where the camera looks, reaching a little further. */
  function aim(at: Painting, camera: THREE.PerspectiveCamera, scale: number, reach: number): void {
    renderer.getDrawingBufferSize(size)
    at.target.setSize(Math.ceil(size.x * scale * reach), Math.ceil(size.y * scale * reach))
    eye.quaternion.copy(camera.quaternion)
    eye.fov = THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * reach)) * 2
    eye.aspect = camera.aspect
    eye.updateProjectionMatrix()
    eye.updateMatrixWorld()
    at.view.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)
    time.value = clock.time
  }

  function paint(at: Painting): void {
    renderer.setRenderTarget(at.target)
    renderer.render(room, eye)
    renderer.setRenderTarget(null)
  }

  /** How far the screen's corners reach across a painting: beyond 1 they leave it. */
  function spread(at: Painting, camera: THREE.PerspectiveCamera): number {
    toScreen.extractRotation(camera.matrixWorld).multiply(camera.projectionMatrixInverse).premultiply(at.view)
    let far = 0
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      corner.set(x, y, 0.5, 1).applyMatrix4(toScreen)
      far = corner.w > 0 ? Math.max(far, Math.abs(corner.x / corner.w), Math.abs(corner.y / corner.w)) : 9
    }
    return far
  }

  return {
    mesh,
    /** Call before drawing a frame. alive: keep the clouds drifting while the camera rests. free: this frame has time to paint. */
    update(camera: THREE.PerspectiveCamera, alive: boolean, free: boolean): void {
      camera.updateMatrixWorld()
      if (shown === fine && spread(fine, camera) > 1.05) shown = rough
      if (strip >= 0 && spread(next, camera) > 1.02) strip = -1 // it glides on: this one would come out wrong
      if (strip < 0 && (shown === rough || alive)) {
        aim(next, camera, 1, REACH)
        strip = 0
        strips = shown === rough ? 14 : 24
      }
      if (strip >= 0 && (free || shown === rough)) {
        const { target } = next, { width, height } = target
        const top = Math.floor((height * strip) / strips), bottom = Math.floor((height * ++strip) / strips)
        // aim() may have moved the painter for the rough sky since the last strip.
        eye.projectionMatrix.copy(next.view)
        eye.projectionMatrixInverse.copy(next.view).invert()
        eye.quaternion.identity()
        eye.updateMatrixWorld()
        target.scissorTest = true
        target.scissor.set(0, top, width, bottom - top)
        const { autoClear } = renderer
        renderer.autoClear = false
        paint(next)
        renderer.autoClear = autoClear
        if (strip === strips) {
          strip = -1
          ;[fine, next] = [next, fine]
          shown = fine
        }
      }
      if (shown === rough) {
        aim(rough, camera, 0.5, 1)
        paint(rough)
      }
      picture.value = shown.target.texture
      view.value.copy(shown.view)
    },
  }
}
