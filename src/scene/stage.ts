import * as THREE from 'three/webgpu'
import { BasicShadowFilter, luminance, mix, screenSize, screenUV, smoothstep, toonOutlinePass, vec2, vec3, vec4 } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import type { Shot, Stage } from '../types.ts'
import { createArena } from './arena.ts'
import { clock, damp } from './clock.ts'
import { createSky } from './sky.ts'
import { MOON } from './toon.ts'

// Camera x y z, look-at x y z, vertical field of view, and how much of the 16:9 width narrow screens must keep (0-1).
const SHOTS: Record<Shot, number[]> = {
  title: [-5.3, 0.6, 3.3, -4.88, 1.8, -0.7, 50, 0.45],
  wide: [-4.9, 1.2, 7.6, 0.5, 2.55, -0.5, 46, 0.82],
  cast: [-6.9, 2.3, 2.6, 1.2, 1.65, -0.4, 40, 0.5],
  impact: [1.5, 0.85, 4.6, 3.1, 1.75, 0, 46, 0.5],
  clash: [0, 1.3, 9.5, 0, 2.1, 0, 46, 0.95],
  hurt: [-0.9, 0.85, 3.5, -3.05, 1.75, 0, 46, 0.5],
  victory: [-4.4, 0.55, 4, -2.35, 1.45, 0.65, 50, 0.7],
  defeat: [6, 0.6, 3, 2, 1.6, 0.2, 48, 0.7],
}
const FULL_ASPECT = 16 / 9
const WIDEST_FOV = 62

const { atan, exp, max, min, sin, tan } = Math
const { degToRad, lerp, radToDeg } = THREE.MathUtils

/** Lowers the pixel ratio while frames are slow. Vsync hides spare time, so it tries going up, and never retries a level that failed. */
export function createGovernor(start: number) {
  let age = 0, elapsed = 0, frames = 0, slow = 0, fast = 0, level = 0, best = 0, sinceRise = Infinity
  return {
    ratio: start,
    add(seconds: number): void {
      if ((age += seconds) < 2) return
      elapsed += seconds
      frames++
      if (elapsed < 1) return
      const average = elapsed / frames
      elapsed = frames = 0
      sinceRise++
      slow = average > 0.019 ? slow + 1 : 0
      fast = average < 0.0175 ? fast + 1 : 0
      if (slow === 2) {
        slow = 0
        if (this.ratio <= 0.6) return
        level++
        if (sinceRise <= 5) best = level
        sinceRise = Infinity
      } else if (fast === 10) {
        fast = 0
        if (level <= best) return
        level--
        sinceRise = 0
      } else return
      this.ratio = min(start, max(0.6, start * 0.85 ** level))
    },
  }
}

export async function createStage(canvas: HTMLCanvasElement): Promise<Stage> {
  const query = new URLSearchParams(location.search)
  // No antialias here: only the scene pass needs it, and a multisampled canvas would pay for it twice.
  const renderer = new THREE.WebGPURenderer({
    canvas,
    forceWebGL: query.has('webgl'),
    powerPreference: query.has('lowpower') ? 'low-power' : 'high-performance',
  })
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.dithering = true // the night sky is all slow, dark gradients, which band without it
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  await renderer.init()

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200)
  const arena = createArena()
  scene.add(createSky(), arena.root)

  scene.add(new THREE.HemisphereLight(0x7d8cff, 0x2a1a44, 1.3))
  const moon = new THREE.DirectionalLight(0xc4d4ff, 2.6)
  moon.position.copy(MOON).multiplyScalar(14)
  moon.castShadow = true
  moon.shadow.mapSize.set(1024, 1024)
  Object.assign(moon.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30 })
  moon.shadow.normalBias = 0.04
  if (!query.has('old')) { // TEMP
  // One smooth hardware sample instead of five scattered ones: cheaper, and the crisp edge suits the cel look.
  moon.shadow.filterNode = BasicShadowFilter
  moon.shadow.autoUpdate = false
  }
  scene.add(moon)
  const fill = new THREE.DirectionalLight(0xffd9b8, 0.9)
  fill.position.set(-4, 4, 8)
  scene.add(fill)
  const glow = new THREE.PointLight(0xff8a3c, 0, 14, 1.6)
  scene.add(glow)

  const pipeline = new THREE.RenderPipeline(renderer)
  const scenePass = toonOutlinePass(scene, camera, new THREE.Color(0x0c0820), 0.0028)
  Object.assign(scenePass, { options: { samples: 4 } })
  const glare = bloom(scenePass, 0.7, 0.55, 1)
  if (!query.has('old')) { // TEMP
  // Quarter size and three blur levels cost a third of the default. The soft first read keeps thin glowing lines from flickering.
  glare.setResolutionScale(0.25)
  Object.assign(glare, { _nMips: 3 })
  glare.highPassFn = () => {
    const corner = (x: number, y: number) => {
      const c = scenePass.getTextureNode().sample(screenUV.add(vec2(x, y).div(screenSize.mul(4)))).rgb
      return c.mul(smoothstep(1, 1.01, luminance(c)))
    }
    return vec4(corner(-1, -1).add(corner(1, -1)).add(corner(-1, 1)).add(corner(1, 1)).div(4), 1)
  }
  }
  const lit = scenePass.rgb.add(glare.rgb)
  const graded = lit.mul(mix(vec3(0.9, 0.98, 1.12), vec3(1), smoothstep(0, 0.35, luminance(lit))))
  const vignette = smoothstep(0.4, 0.85, screenUV.sub(0.5).length()).mul(0.4).oneMinus()
  pipeline.outputNode = vec4(graded.mul(vignette), 1)

  const bloomNode = glare; Object.assign(window, { perf: { scenePass, bloomNode, moon, renderer, pipeline, scene } }) // TEMP
  let governor = createGovernor(1)
  let start = 0
  function resize(): void {
    const wanted = min(devicePixelRatio, 1.5)
    if (wanted !== start) governor = createGovernor((start = wanted))
    renderer.setPixelRatio(governor.ratio)
    renderer.setSize(innerWidth, innerHeight)
    camera.aspect = innerWidth / innerHeight
  }
  addEventListener('resize', resize)
  resize()

  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  let current: Shot = 'wide'
  let tracked: THREE.Object3D | null = null
  let trauma = 0
  let shakeTime = 0
  let lastFrame = 0
  let shadowAge = 0
  const view = [...SHOTS.wide]
  const speed = view.map(() => 0)
  const target = new THREE.Vector3()
  const look = new THREE.Vector3()
  const handover = new THREE.Vector3()
  const brightest = { at: new THREE.Vector3(), color: new THREE.Color(), intensity: 0 }

  function moveCamera(): void {
    const still = calm.matches
    const travel = still ? 0.35 : 1
    if (tracked) tracked.getWorldPosition(target).add(handover.multiplyScalar(exp(-4 * clock.dt)))
    for (let i = 0; i < view.length; i++) {
      let goal = lerp(SHOTS.wide[i], SHOTS[current][i], travel)
      if (tracked && i < 6) {
        const axis = i % 3
        goal += (target.getComponent(axis) - SHOTS[current][axis + 3]) * travel * (i < 3 ? 0.12 : 0.55)
      }
      // Exact critically damped spring, so the glide is the same at any frame rate.
      const rate = tracked ? 7 : 4.5
      const offset = view[i] - goal
      const push = (speed[i] + rate * offset) * clock.dt
      const fade = exp(-rate * clock.dt)
      view[i] = goal + (offset + push) * fade
      speed[i] = (speed[i] - rate * push) * fade
    }

    // On narrow screens keep the width: first a wider lens, then a step back.
    const halfWidth = tan(degToRad(view[6]) / 2) * max(camera.aspect, lerp(camera.aspect, FULL_ASPECT, view[7]))
    camera.fov = max(view[6], min(WIDEST_FOV, radToDeg(atan(halfWidth / camera.aspect)) * 2))
    camera.updateProjectionMatrix()
    const back = halfWidth / (tan(degToRad(camera.fov) / 2) * camera.aspect)

    look.set(view[3], view[4], view[5])
    // Step back level and slightly up: straight back along a low, upward view would end below the floor.
    camera.position.set(lerp(look.x, view[0], back), view[1] + (back - 1) * 1.4, lerp(look.z, view[2], back))
    if (!still) {
      const t = clock.time
      camera.position.x += sin(t * 0.43) * 0.09 + sin(t * 0.71) * 0.04
      camera.position.y += sin(t * 0.61 + 1) * 0.05
    }
    camera.lookAt(look)

    if (trauma > 0) {
      trauma = max(0, trauma - clock.realDt * 1.5)
      shakeTime += clock.realDt
      const s = shakeTime, power = trauma * trauma
      camera.rotateX(power * 0.028 * (sin(s * 47) + sin(s * 71 + 1) * 0.5))
      camera.rotateY(power * 0.028 * (sin(s * 41 + 2) + sin(s * 67) * 0.5))
      camera.rotateZ(power * 0.035 * (sin(s * 37 + 4) + sin(s * 59 + 3) * 0.5))
    }
  }

  function moveLight(): void {
    if (brightest.intensity > 0) {
      const ease = glow.intensity < 0.1 ? 1 : damp(22)
      glow.position.lerp(brightest.at, ease)
      glow.color.lerp(brightest.color, ease)
    }
    glow.intensity = lerp(glow.intensity, brightest.intensity, damp(brightest.intensity > glow.intensity ? 25 : 6))
    brightest.intensity = 0
    arena.glow(min(1, glow.intensity / 18), glow.color)
  }

  const stage: Stage = {
    scene, camera, renderer,
    shot(name) { current = name },
    track(object) {
      if (object === tracked) return
      // The gap between the old and new target closes over a moment, so the camera never jumps from one to the other.
      if (object && tracked) handover.copy(target).sub(object.getWorldPosition(target))
      else handover.setScalar(0)
      tracked = object
    },
    shake(amount) { if (!calm.matches) trauma = min(1, trauma + amount) },
    lightUp(at, color, intensity) {
      if (intensity <= brightest.intensity) return
      brightest.at.copy(at)
      brightest.color.copy(color)
      brightest.intensity = intensity
    },
    render() {
      const now = performance.now()
      const seconds = (now - lastFrame) / 1000
      lastFrame = now
      if (seconds < 0.5) governor.add(seconds) // longer gaps mean the tab was hidden
      renderer.setPixelRatio(governor.ratio)
      moveCamera()
      moveLight()
      arena.update()
      // Shadows refresh 30 times a second at most, which the eye can't tell from 60.
      if ((shadowAge += clock.realDt) > 0.03) {
        shadowAge = 0
        moon.shadow.needsUpdate = true
      }
      pipeline.render()
    },
    stats: () => ({
      drawCalls: renderer.info.render.drawCalls,
      triangles: renderer.info.render.triangles,
      pixelRatio: renderer.getPixelRatio(),
      backend: 'isWebGPUBackend' in renderer.backend ? 'webgpu' : 'webgl2',
    }),
  }

  // compileAsync covers the scene's own materials without freezing the page. It skips outlines, shadows and glow, so one
  // real frame does the rest. Culling is off meanwhile, so things outside the first shot are ready too.
  moveCamera()
  const culled: THREE.Object3D[] = []
  scene.traverse((o) => { if (o.frustumCulled) culled.push(o) })
  for (const o of culled) o.frustumCulled = false
  await scenePass.compileAsync(renderer)
  pipeline.render()
  for (const o of culled) o.frustumCulled = true
  return stage
}
