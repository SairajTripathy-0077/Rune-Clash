import * as THREE from 'three/webgpu'
import { BasicShadowFilter, context, float, int, renderGroup, screenUV, shadow, smoothstep, texture, uniform, uv, vec2, vec4 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { PLAYER_X, RIVAL_X, type Quality, type Shot, type Stage } from '../types.ts'
import { createArena } from './arena.ts'
import { clock, damp } from './clock.ts'
import { createPaintedSky } from './sky.ts'
import { MOON, graded, inkMaterial, isFinished, spellLight } from './toon.ts'

// Camera x y z, look-at x y z, vertical field of view, and how much of the 16:9 width narrow screens must keep (0-1).
const SHOTS: Record<Shot, number[]> = {
  title: [-5.3, 0.6, 3.3, -4.88, 1.8, -0.7, 50, 0.45],
  fight: [-6.9, 2.3, 2.6, 1.2, 1.65, -0.4, 40, 0.5],
  victory: [-4.4, 0.55, 4, -2.35, 1.45, 0.65, 50, 0.7],
  defeat: [6, 0.6, 3, 2, 1.6, 0.2, 48, 0.7],
  book: [-1.5, 1.1, 5.5, -4.5, 4.2, -7, 44, 0.4],
}
// samples: multisampling. pixels: the most to draw, in millions, however large the screen.
const LEVELS = {
  low: { samples: 0, glow: false, shadows: 0, ratio: 1.5, pixels: 1, alive: false },
  medium: { samples: 4, glow: true, shadows: 1024, ratio: 1.5, pixels: 2.1, alive: true },
  high: { samples: 4, glow: true, shadows: 2048, ratio: 2, pixels: 3.7, alive: true },
}
type Level = keyof typeof LEVELS

/** A first guess from cheap signals. The measured frame rate corrects it later. */
function guess(gpu: string): Level {
  if (matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600) return 'low'
  return /nvidia|geforce|rtx|gtx|radeon rx|apple|arc/i.test(gpu) ? 'high' : 'medium'
}
// Camera layers. The glow pass leaves out what can't shine: always ink and shadows, and in a fight the scenery too.
const MAIN_ONLY = 1, SCENERY = 2
const FULL_ASPECT = 16 / 9
const WIDEST_FOV = 62

const { atan, exp, max, min, sin, tan } = Math
const { degToRad, lerp, radToDeg } = THREE.MathUtils

const LEAST_RATIO = 0.7

/**
 * Lowers the pixel ratio while frames are slow. Vsync hides spare time, so it tries going up, and never retries a step that failed.
 * If two steps down don't help, the processor is the limit: then it goes back to a sharp picture, and tries again after about 20 slow seconds.
 */
export function createGovernor(start: number) {
  const floor = min(start, LEAST_RATIO)
  let age = 0, elapsed = 0, frames = 0, slow = 0, fast = 0, step = 0, best = 0, sinceRise = Infinity
  let before = 0, tried = 0, waits = 0
  return {
    ratio: start,
    /** Lowering the resolution was not enough. */
    struggling: false,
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
        if (waits > 0 || this.ratio <= floor) {
          waits = max(0, waits - 1)
          this.struggling = true
          return
        }
        if (tried === 2 && average > before * 0.92) {
          this.struggling = true
          waits = 10
          tried = 0
          step -= 2
        } else {
          tried = tried === 2 ? 1 : tried + 1
          if (tried === 1) before = average
          step++
          if (sinceRise <= 5) best = step
          sinceRise = Infinity
        }
      } else if (fast === 10) {
        fast = tried = 0
        this.struggling = false
        if (step <= best) return
        step--
        sinceRise = 0
      } else return
      this.ratio = min(start, max(floor, start * 0.85 ** step))
    },
  }
}

/** Soft light around everything brighter than white: halve the picture a few times, then add it back up. */
function createGlow(renderer: THREE.WebGPURenderer, source: THREE.Texture, exposure: number) {
  const target = () => new THREE.RenderTarget(1, 1, { depthBuffer: false, type: THREE.HalfFloatType })
  const down = Array.from({ length: 4 }, target), up = Array.from({ length: 3 }, target)
  const quad = (colour: THREE.Node<'vec3'>) => {
    const material = new THREE.NodeMaterial()
    material.fragmentNode = vec4(colour, 1)
    return new THREE.QuadMesh(material)
  }
  /** Four soft reads around the pixel, this many source texels away. */
  const around = (map: THREE.Texture, reach: number, read = (c: THREE.Node<'vec4'>): THREE.Node<'vec3'> => c.rgb) => {
    const from = texture(map), texel = vec2(1).div(vec2(from.size(int(0)) as unknown as THREE.Node<'vec2'>)).mul(reach)
    return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => read(from.sample(screenUV.add(texel.mul(vec2(x, y)))))).reduce((a, b) => a.add(b)).div(4)
  }
  const bright = (c: THREE.Node<'vec4'>) => {
    const linear = c.rgb.pow(2.2).div(exposure).toVar()
    return linear.mul(smoothstep(1, 1.15, linear.r.max(linear.g).max(linear.b))) // by luminance, orange would hardly count
  }
  const steps = [
    { to: down[0], quad: quad(around(source, 1, bright)) },
    ...[1, 2, 3].map((i) => ({ to: down[i], quad: quad(around(down[i - 1].texture, 1)) })),
    ...[2, 1, 0].map((i) => ({ to: up[i], quad: quad(texture(down[i].texture, screenUV).rgb.mul(0.6).add(around((i === 2 ? down[3] : up[i + 1]).texture, 0.75).mul(0.85))) })),
  ]
  return {
    map: up[0].texture,
    resize(width: number, height: number) {
      down.forEach((t, i) => t.setSize(Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1))))
      up.forEach((t, i) => t.setSize(down[i].width, down[i].height))
      renderer.initRenderTarget(up[0])
    },
    render() {
      for (const step of steps) {
        renderer.setRenderTarget(step.to)
        step.quad.render(renderer)
      }
      renderer.setRenderTarget(null)
    },
  }
}

export async function createStage(canvas: HTMLCanvasElement): Promise<Stage> {
  const query = new URLSearchParams(location.search)
  // The scene is drawn straight onto the canvas, and every material does its own grading (see finished). A separate full-screen pass
  // for that costs more than everything else together on small graphics chips.
  const renderer = new THREE.WebGPURenderer({
    canvas,
    alpha: false,
    antialias: true,
    forceWebGL: query.has('webgl'),
    powerPreference: query.has('lowpower') ? 'low-power' : 'high-performance',
  })
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  await renderer.init()

  const { backend } = renderer as unknown as { backend: { device?: { queue: { onSubmittedWorkDone(): Promise<void> }; adapterInfo?: { vendor: string; architecture: string; description: string } }; gl?: WebGL2RenderingContext } }
  const info = backend.device?.adapterInfo
  const named = backend.gl?.getExtension('WEBGL_debug_renderer_info')
  const best = guess(info ? `${info.vendor} ${info.architecture} ${info.description}` : named ? String(backend.gl!.getParameter(named.UNMASKED_RENDERER_WEBGL)) : '')
  /** Forced from the address bar, for testing. */
  const forced = (Object.keys(LEVELS) as Level[]).find((name) => name === query.get('quality'))
  let choice: Quality = 'auto'
  /** What auto has settled on. */
  let fitting: Level = best
  const wantedLevel = (): Level => forced ?? (choice === 'auto' ? fitting : choice)
  let level: Level = forced ?? best

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200)
  const arena = createArena()
  const sky = createPaintedSky(renderer)
  scene.add(sky.mesh, arena.root)
  for (const o of [sky.mesh, ...arena.scenery]) o.layers.set(SCENERY)

  // Only what moves throws a real shadow, and only onto the floor. The ruins' own shadows never change: arena.ts works them out once.
  const moon = new THREE.DirectionalLight()
  moon.position.copy(MOON).multiplyScalar(14)
  moon.target.position.set(-1.2, 0, 1.9)
  moon.position.add(moon.target.position)
  moon.castShadow = true
  Object.assign(moon.shadow.camera, { left: -8, right: 8, top: 3.4, bottom: -3.4, near: 1, far: 30 })
  // One smooth hardware sample instead of several scattered ones: cheaper, and the crisp edge suits the cel look.
  Object.assign(moon.shadow, { filterNode: BasicShadowFilter }) // its type definition is wrong
  moon.shadow.autoUpdate = false
  scene.add(moon, moon.target)
  /** One patch of floor behind each mage, seen from the moon. */
  const patches = (material: THREE.Material, wide: number, long: number, away: number) => {
    const shape = () => new THREE.PlaneGeometry(wide, long).rotateX(-Math.PI / 2).translate(0, 0.014, away).rotateY(-atan(MOON.x / -MOON.z))
    const mesh = new THREE.Mesh(mergeGeometries([PLAYER_X, RIVAL_X].map((x) => shape().translate(x, 0, 0))), material)
    mesh.renderOrder = -1
    mesh.matrixAutoUpdate = false
    mesh.layers.set(MAIN_ONLY)
    scene.add(mesh)
    return mesh
  }
  const dark = () => new THREE.MeshBasicNodeMaterial({ color: 0x06041c, transparent: true, depthWrite: false })
  const shade = dark(), smudge = dark()
  shade.opacityNode = float(shadow(moon) as unknown as THREE.Node<'float'>).oneMinus().mul(arena.moonOnFloor).mul(0.46)
  const shadows = patches(shade, 3.6, 5.4, 2)
  // Weak devices get a soft blob instead.
  smudge.opacityNode = smoothstep(0.1, 1, uv().sub(0.5).length().mul(2).oneMinus()).mul(0.6)
  const blobs = patches(smudge, 1.3, 2.2, 0.5)

  // ---- Grading, inside every material ----
  // The glow pass draws the same materials darker, so what is brighter than white keeps its colour in an ordinary 8-bit picture.
  const GLOW_EXPOSURE = 0.25
  const exposure = uniform(1).setGroup(renderGroup), dim = uniform(1).setGroup(renderGroup), glowing = uniform(0).setGroup(renderGroup)
  const spots = new THREE.RenderTarget(1, 1, { samples: 4 })
  Object.assign(spots, { storeMultisampledColorBuffer: false, storeMultisampledDepthBuffer: false }) // never read again
  const glow = createGlow(renderer, spots.texture, GLOW_EXPOSURE)
  const halo = texture(glow.map, screenUV)
  const vignette = screenUV.sub(0.5).dot(screenUV.sub(0.5)).sub(0.16).mul(0.71).clamp().oneMinus()
  const finished = context({
    getOutput(raw: THREE.Node<'vec4'>, { material }: { material: THREE.Material & { isShadowPassMaterial?: boolean } }) {
      if (material.isShadowPassMaterial) return raw
      const shine = halo.rgb.mul(glowing)
      if (isFinished(material)) {
        // Bright spots take on less of the glow, or the moon would lose its craters.
        const seen = raw.rgb.mul(vignette).mul(dim).toVar()
        return vec4(seen.add(shine.div(shine.add(1)).mul(seen.oneMinus().max(0))).sqrt(), 1)
      }
      const light = raw.rgb.mul(exposure).toVar()
      if (!material.transparent) return vec4(graded(light.mul(vignette).add(shine).toVar()), 1)
      if (material.blending === THREE.NormalBlending) return vec4(graded(light), raw.a)
      // Light that is added to the picture: grade its hue at full strength and fade the result, or its faint edges turn out too bright.
      const strength = light.r.max(light.g).max(light.b).max(raw.a).clamp(1e-3, 1).toVar()
      return vec4(graded(light.div(strength).toVar()).mul(strength), raw.a)
    },
  })
  const plain = renderer.contextNode

  // The ink goes in right after each shape, so that all but its rim hides behind the shape and costs nothing.
  const inks = new Map<THREE.Material, THREE.Material>()
  const inkFor = (material: THREE.Material): THREE.Material => {
    let ink = inks.get(material)
    if (!ink) inks.set(material, (ink = inkMaterial((material as THREE.NodeMaterial).positionNode)))
    return ink
  }
  const drawInked: Parameters<typeof renderer.setRenderObjectFunction>[0] = (object, from, eye, geometry, material, ...rest) => {
    renderer.renderObject(object, from, eye, geometry, material, ...rest)
    if ('isMeshToonNodeMaterial' in material) renderer.renderObject(object, from, eye, geometry, inkFor(material), ...rest)
  }

  /** A distant mage hides nothing that shines, so the glow pass leaves out the body. */
  const drawShining: typeof drawInked = (object, from, eye, geometry, material, ...rest) => {
    if ('isMeshToonNodeMaterial' in material && where.setFromMatrixPosition(object.matrixWorld).distanceToSquared(camera.position) > 36) return
    renderer.renderObject(object, from, eye, geometry, material, ...rest)
  }
  const where = new THREE.Vector3()

  function drawGlow(): void {
    camera.layers.set(0)
    if (current !== 'fight') camera.layers.enable(SCENERY)
    exposure.value = GLOW_EXPOSURE
    dim.value = 0.375 // so that of all the finished colours only the moon passes for bright
    glowing.value = 0
    arena.shining = true
    renderer.contextNode = finished
    renderer.setRenderTarget(spots)
    renderer.setRenderObjectFunction(drawShining)
    renderer.render(scene, camera)
    renderer.setRenderObjectFunction(null)
    renderer.contextNode = plain
    glow.render()
    arena.shining = false
  }

  /** How bright the picture is: lower behind the book, and black while the level changes. */
  let mood = 1
  function draw(): void {
    exposure.value = dim.value = mood
    glowing.value = LEVELS[level].glow ? 0.9 * mood : 0
    camera.layers.enableAll()
    renderer.contextNode = finished
    renderer.setRenderObjectFunction(drawInked)
    renderer.render(scene, camera)
    renderer.setRenderObjectFunction(null)
    renderer.contextNode = plain
  }

  let governor = createGovernor(1)
  let start = 0
  function resize(): void {
    const { ratio, pixels } = LEVELS[level]
    const wanted = min(devicePixelRatio, ratio, Math.sqrt((pixels * 1e6) / (innerWidth * innerHeight)))
    if (wanted !== start) governor = createGovernor((start = wanted))
    camera.aspect = innerWidth / innerHeight
    renderer.setSize(innerWidth, innerHeight, false)
    canvas.style.cssText += ';width:100%;height:100%'
    setRatio()
  }
  function setRatio(): void {
    renderer.setPixelRatio(governor.ratio)
    const { width, height } = canvas
    spots.setSize(width >> 2, height >> 2)
    glow.resize(width >> 2, height >> 2)
  }

  function applyLevel(): void {
    level = wantedLevel()
    const { samples, shadows: size } = LEVELS[level]
    Object.assign(renderer, { _samples: samples }) // no public way to change it: check after upgrading three
    shadows.visible = moon.castShadow = size > 0
    blobs.visible = !size
    if (size) moon.shadow.mapSize.set(size, size / 2)
    moon.shadow.needsUpdate = true
    start = 0
    resize()
  }
  addEventListener('resize', resize)
  applyLevel()

  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  let current: Shot = 'title'
  let trauma = 0
  let shakeTime = 0
  let lastFrame = 0
  let shadowAge = 0
  let turn = false
  const view = [...SHOTS.title]
  const speed = view.map(() => 0)
  const look = new THREE.Vector3()
  const brightest = { at: new THREE.Vector3(), color: new THREE.Color(), intensity: 0 }
  const shine = { at: spellLight.at.value, color: new THREE.Color(), intensity: 0 }

  function moveCamera(): void {
    const still = calm.matches
    for (let i = 0; i < view.length; i++) {
      const goal = SHOTS[current][i]
      // Exact critically damped spring, so the glide is the same at any frame rate.
      const rate = 4.5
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
      const t = clock.time, sway = current === 'fight' ? 0.35 : 1
      camera.position.x += (sin(t * 0.43) * 0.09 + sin(t * 0.71) * 0.04) * sway
      camera.position.y += sin(t * 0.61 + 1) * 0.05 * sway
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
      const ease = shine.intensity < 0.1 ? 1 : damp(22)
      shine.at.lerp(brightest.at, ease)
      shine.color.lerp(brightest.color, ease)
    }
    shine.intensity = lerp(shine.intensity, brightest.intensity, damp(brightest.intensity > shine.intensity ? 25 : 6))
    brightest.intensity = 0
    spellLight.color.value.copy(shine.color).multiplyScalar(shine.intensity / Math.PI)
    arena.glow(min(1, shine.intensity / 18), shine.color)
  }

  let state: 'loading' | 'on' | 'fading' | 'changing' = 'loading'

  /** Between duels: move to the chosen level, or a lighter one if the last duel was too much for this device. */
  function settle(): void {
    if (choice === 'auto' && governor.struggling && level !== 'low') fitting = level === 'high' ? 'medium' : 'low'
    if (wantedLevel() === level) return
    if (state === 'loading') applyLevel()
    else if (state === 'on') state = 'fading' // new shaders take a moment to build, so that happens in the dark
  }

  function moveMood(): void {
    const goal = state === 'fading' ? 0 : current === 'book' ? 0.55 : 1
    mood += max(-clock.realDt * 6, min(clock.realDt * 2.5, goal - mood))
    if (state !== 'fading' || mood > 0.01) return
    state = 'changing'
    applyLevel()
    void prepare().finally(() => { state = 'on' })
  }

  function render(): void {
    const now = performance.now()
    const seconds = (now - lastFrame) / 1000
    lastFrame = now
    if (seconds < 0.5) governor.add(seconds) // longer gaps mean the tab was hidden
    if (governor.ratio !== renderer.getPixelRatio()) setRatio()
    moveCamera()
    moveLight()
    moveMood()
    arena.update()
    // Glow, shadows and sky take turns, so each is redrawn on every other frame at most.
    turn = !turn
    const { glow: glows, shadows: shaded, alive } = LEVELS[level]
    if (glows && turn) drawGlow()
    if (shaded && !turn && (shadowAge += clock.realDt) > 0.015) {
      shadowAge = 0
      moon.shadow.needsUpdate = true
    }
    sky.update(camera, alive, !turn)
    draw()
  }

  /** Shows everything, pooled effects and things out of view included. Returns the way back. */
  function reveal(): () => void {
    const hidden: THREE.Object3D[] = [], culled: THREE.Object3D[] = []
    scene.traverse((o) => {
      if (!o.visible) hidden.push(o)
      if (o.frustumCulled) culled.push(o)
    })
    for (const o of hidden) o.visible = true
    for (const o of culled) o.frustumCulled = false
    return () => {
      for (const o of hidden) o.visible = false
      for (const o of culled) o.frustumCulled = true
    }
  }

  /** Builds every shader of this level and draws everything once. */
  async function prepare(): Promise<void> {
    for (const target of LEVELS[level].glow ? [null, spots] : [null]) {
      const restore = reveal()
      camera.layers.enableAll()
      renderer.contextNode = finished
      renderer.setRenderTarget(target)
      const compiled = renderer.compileAsync(scene, camera)
      renderer.setRenderTarget(null)
      renderer.contextNode = plain
      restore()
      await compiled
    }
    // That leaves out ink, shadows and sky. Real frames do those: two, because glow and shadows take turns.
    const restore = reveal()
    for (let i = 0; i < 2; i++) {
      shadowAge = 1
      render()
    }
    restore()
    await backend.device?.queue.onSubmittedWorkDone() // the graphics chip is still busy with those frames
    lastFrame = performance.now()
  }

  const stage: Stage = {
    scene, camera, renderer,
    shot(name) {
      const leaving = current === 'fight' && name !== 'fight'
      current = name
      if (leaving) settle()
      if (!calm.matches) return
      // Reduced motion: cut instead of gliding.
      for (let i = 0; i < view.length; i++) view[i] = SHOTS[name][i]
      speed.fill(0)
    },
    quality(wanted) {
      choice = wanted
      if (current !== 'fight') settle()
    },
    shake(amount) { if (!calm.matches) trauma = min(1, trauma + amount) },
    lightUp(at, color, intensity) {
      if (intensity <= brightest.intensity) return
      brightest.at.copy(at)
      brightest.color.copy(color)
      brightest.intensity = intensity
    },
    render() { if (state !== 'changing') render() },
    async warm() {
      await prepare()
      state = 'on'
    },
    stats: () => ({
      quality: level,
      drawCalls: renderer.info.render.drawCalls,
      triangles: renderer.info.render.triangles,
      pixelRatio: renderer.getPixelRatio(),
      backend: 'isWebGPUBackend' in renderer.backend ? 'webgpu' : 'webgl2',
    }),
  }

  moveCamera()
  return stage
}
