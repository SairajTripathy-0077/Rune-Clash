// Spell effects. The Fireball: gather, launch, fly, burst. Drawn in hard colour bands, like cel animation.
import * as THREE from 'three/webgpu'
import { atan, fract, floor, mix, mx_noise_float, normalView, positionGeometry, positionViewDirection, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3 } from 'three/tsl'
import { createCircle } from './circle.ts'
import { clock, damp, hitStop, tween } from './clock.ts'
import { createParticles, edge, FLAME, noiseMap, SMOKE, SPARK, STAR, type Style } from './particles.ts'
import type { Stage, Vfx } from '../types.ts'

const TAU = Math.PI * 2
const HOT = vec3(2.1, 1.5, 0.42)
// Orange stays below 1: tone mapping turns brighter oranges pink.
const ORANGE = vec3(0.98, 0.25, 0.008)
const RED = vec3(0.42, 0.018, 0.012)
const SOOT = vec3(0.05, 0.018, 0.045)

const fire = new THREE.Color(0.98, 0.25, 0.008)
const gold = new THREE.Color(1.1, 0.6, 0.05)
const ash = new THREE.Color(0x6a5a8c)
const GLOW = new THREE.Color(0xff7a26)

const EMBER: Style = { shape: SPARK, color: fire, solid: 0.6, size: 0.045, life: 0.6, drag: 4, pull: 42, grow: -1 }
const LICK: Style = { shape: FLAME, color: fire, solid: 1, size: 0.3, life: 0.34, drag: 1, rise: 2 }
const BLAZE: Style = { shape: FLAME, color: fire, solid: 1, size: 0.75, life: 0.5, drag: 4.5, rise: 3, grow: -0.4 }
const TAIL: Style = { shape: FLAME, color: fire, solid: 1, size: 0.72, life: 0.36, drag: 2, rise: 1.5, grow: -0.65 }
const SHED: Style = { shape: SPARK, color: fire, solid: 0.4, size: 0.05, life: 0.6, drag: 2.5, rise: -3, grow: -1 }
const SPRAY: Style = { shape: SPARK, color: fire, solid: 0.4, size: 0.085, life: 0.7, drag: 3.2, rise: -9, grow: -0.9 }
const STARS: Style = { shape: STAR, color: gold, solid: 0.5, size: 0.3, life: 0.85, drag: 3, rise: -2, grow: -1 }
const HELIX: Style = { shape: STAR, color: gold, solid: 0.4, size: 0.17, life: 0.42, grow: -1 }
const PUFF: Style = { shape: SMOKE, color: ash, solid: 1, size: 0.85, life: 1.5, drag: 3, rise: 0.9, grow: 0.9, spin: 1.1 }
const TRAIL: Style = { shape: SMOKE, color: ash, solid: 1, size: 0.3, life: 0.7, drag: 2, rise: 0.7, grow: 0.9, spin: 1 }

// ball and ring are radii in metres, burst is the full width of the spiky flash.
const TIERS = {
  fizzle: { ball: 0.17, heat: -0.3, tail: 0.9, flames: 45, smoke: 60, sparks: 20, puffs: 9, puff: 0.55, licks: 6, stars: 0, blast: 0.42, burst: 1.3, ring: 1.4, light: 9, shake: 0.18, stop: 0.03 },
  steady: { ball: 0.36, heat: 0, tail: 1.7, flames: 150, smoke: 45, sparks: 90, puffs: 22, puff: 1, licks: 18, stars: 0, blast: 1.05, burst: 4.2, ring: 4, light: 22, shake: 0.5, stop: 0.08 },
  perfect: { ball: 0.48, heat: 0.3, tail: 2, flames: 190, smoke: 30, sparks: 130, puffs: 28, puff: 1.15, licks: 24, stars: 34, blast: 1.35, burst: 5.8, ring: 5.5, light: 30, shake: 0.8, stop: 0.14 },
}

/** A ball of fire: a noise-displaced sphere travelling along its local +z, its back drawn out into tongues. */
function createFire() {
  const time = uniform(0), tail = uniform(0), heat = uniform(0), erode = uniform(0)
  const d = positionGeometry
  const behind = d.z.negate().max(0)
  const n = mx_noise_float(d.mul(vec3(2.3, 2.3, 1.3)).add(vec3(0, 0, time.mul(4))))
  const material = new THREE.MeshBasicNodeMaterial()
  material.positionNode = vec3(d.xy.mul(behind.mul(tail).mul(0.22).min(0.6).oneMinus()), d.z)
    .mul(n.mul(0.28).add(1))
    .sub(vec3(0, 0, behind.mul(behind).mul(tail).mul(n.mul(1.3).add(0.75).max(0.1))))
  const n2 = mx_noise_float(varying(d.mul(vec3(2.6, 2.6, 1.6)).add(vec3(7, 3, time.mul(3)))))
  const facing = normalView.dot(positionViewDirection).max(0)
  const h = facing.add(n2.mul(0.45)).sub(varying(behind).mul(tail.mul(0.3).min(0.6))).add(heat).toVar()
  material.colorNode = mix(mix(mix(SOOT, RED, edge(h.sub(0.12))), ORANGE, edge(h.sub(0.36))), HOT, edge(h.sub(0.68)))
  material.opacityNode = n2.mul(0.5).add(0.55).sub(erode.mul(1.15)).step(0).oneMinus()
  material.alphaTest = 0.5
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 13), material)
  return { mesh, time, tail, heat, erode }
}

/** The impact frame: a jagged star that flashes white, cools through the bands and dissolves from the middle. */
function createBurst() {
  const t = uniform(0), seed = uniform(0), white = uniform(0)
  const p = uv().mul(2).sub(1)
  const r = p.length().toVar()
  const angle = atan(p.y, p.x).div(TAU).add(0.5)
  const spikes = (count: number, low: number, high: number) => {
    const a = angle.mul(count)
    const random = fract(sin(floor(a).mul(12.99).add(seed)).mul(437.58))
    const slope = fract(a).sub(0.5).abs().mul(2).oneMinus()
    return slope.pow(1.5).mul(mix(low, high, random)).add(0.2)
  }
  const reach = t.oneMinus().pow(4).oneMinus().mul(0.45).add(0.55)
  const limit = spikes(13, 0.35, 0.8).max(spikes(29, 0.05, 0.4)).mul(reach)
  const n = texture(noiseMap, p.mul(0.45).add(seed)).g
  const hole = r.add(n.mul(0.5)).sub(smoothstep(0.12, 1, t).mul(1.45))
  const q = r.div(limit).add(t.mul(0.75)).add(n.sub(0.5).mul(0.25))
  const bands = mix(mix(mix(HOT, ORANGE, edge(q.sub(0.62))), RED, edge(q.sub(0.92))), SOOT, edge(q.sub(1.3)))
  const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  material.colorNode = mix(bands, vec3(2.6), white)
  material.opacityNode = edge(limit.sub(r)).mul(edge(hole).max(white))
  const sprite = new THREE.Sprite(material as never)
  sprite.renderOrder = 9
  return { sprite, t, seed, white }
}

/** A shockwave: a torn ring that thins out as it races to the edge of its plane. */
function createRing() {
  const t = uniform(0), seed = uniform(0)
  const p = uv().mul(2).sub(1)
  const r = p.length()
  const angle = atan(p.y, p.x).div(TAU)
  const n = texture(noiseMap, vec2(angle.mul(4), r.mul(0.35).add(seed))).g
  const out = t.oneMinus().pow(2.6).oneMinus().mul(0.92)
  const width = mix(0.1, 0.035, t)
  const field = width.sub(r.sub(out).abs()).sub(n.sub(0.3).mul(0.09)).sub(smoothstep(0.35, 1, t).mul(n).mul(0.16)).toVar()
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
  material.forceSinglePass = true
  material.colorNode = mix(mix(RED, ORANGE, edge(field.sub(0.012))), HOT, edge(field.sub(0.045)))
  material.opacityNode = edge(field)
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  mesh.renderOrder = 8
  return { mesh, t, seed }
}

export function createVfx(stage: Stage): Vfx {
  const particles = createParticles()
  const { emit, focus } = particles
  const ball = createFire(), blast = createFire()
  const burst = createBurst()
  const ground = createRing(), wave = createRing(), muzzle = createRing()
  const circle = createCircle({ radius: 0.95, color: 0xff7a26 })
  ground.mesh.rotation.x = -Math.PI / 2
  const pieces = [ball.mesh, blast.mesh, burst.sprite, ground.mesh, wave.mesh, muzzle.mesh, circle.root]
  for (const piece of pieces) {
    piece.scale.setScalar(1e-4)
    piece.traverse((o) => { o.frustumCulled = false })
  }
  circle.open(1)
  stage.scene.add(particles.object, ...pieces)
  // Everything is drawn invisibly small for a few frames, so its shaders are ready before the first cast.
  let warming = 4

  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const rand = (spread: number) => (Math.random() - 0.5) * 2 * spread
  const core = focus // embers always chase the ball
  const previous = new THREE.Vector3(), aim = new THREE.Vector3(1, 0, 0), side = new THREE.Vector3(), up = new THREE.Vector3()
  const from = new THREE.Vector3(), target = new THREE.Vector3(), hit = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3()

  let source: THREE.Object3D | null = null
  let cast = 0 // identifies the newest charge, so an old handle can't disturb it
  let wanted = 0, power = 0, pulse = 0, opened = 0, flare = 0, travelled = 0
  let flight: (typeof TIERS)[keyof typeof TIERS] | null = null
  let lit = false
  const debt = { ember: 0, lick: 0, flame: 0, smoke: 0, shed: 0 }
  /** How many to emit this frame at a steady rate per second. */
  const due = (key: keyof typeof debt, rate: number) => {
    debt[key] += rate * clock.dt
    const whole = Math.floor(debt[key])
    debt[key] -= whole
    return whole
  }

  function play(piece: { mesh: THREE.Mesh; t: { value: number }; seed: { value: number } }, size: number, seconds: number, inward = false) {
    piece.mesh.visible = true
    piece.mesh.scale.setScalar(size)
    piece.seed.value = Math.random()
    void tween(seconds, (t) => {
      piece.t.value = inward ? 1 - t : t
      if (t === 1) piece.mesh.visible = false
    })
  }

  /** One ember on a shell around the core, already circling it. */
  function gather(distance: number) {
    const a = Math.random() * TAU
    v.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)).multiplyScalar(distance).addScaledVector(aim, rand(0.25))
    w.crossVectors(aim, v).multiplyScalar(6.5)
    emit(EMBER, core.x + v.x, core.y + v.y, core.z + v.z, w.x, w.y, w.z, 0.8 + power * 0.5)
  }

  function face(direction: THREE.Vector3) {
    aim.copy(direction).normalize()
    side.set(0, 1, 0).cross(aim).normalize()
    up.crossVectors(aim, side)
  }

  function impact(tier: NonNullable<typeof flight>) {
    flight = null
    ball.mesh.visible = false
    stage.track(null)
    hitStop(tier.stop)
    stage.shake(tier.shake)
    flare = tier.light

    const { camera } = stage
    const e = camera.matrixWorld.elements
    hit.copy(core)
    v.set(e[12], e[13], e[14]).sub(hit).normalize()
    burst.sprite.position.copy(hit).addScaledVector(v, 0.7)
    burst.sprite.scale.setScalar(tier.burst)
    burst.sprite.visible = true
    burst.seed.value = Math.random() * 50
    // The freeze slows this clock too, so the white lasts one or two real frames.
    burst.white.value = calm.matches ? 0 : 1
    let shown = 0
    void tween(0.3, (t) => {
      if (shown++) burst.white.value = 0
      burst.t.value = t
      if (t === 1) burst.sprite.visible = false
    })

    blast.mesh.visible = true
    blast.mesh.position.copy(hit)
    blast.mesh.quaternion.copy(camera.quaternion)
    void tween(0.6, (t) => {
      const out = 1 - (1 - t) ** 3
      blast.mesh.scale.setScalar(tier.blast * (0.35 + 0.65 * out))
      blast.time.value = 20 + t * 0.7
      blast.heat.value = tier.heat + 0.4 - t * 1.3
      blast.erode.value = THREE.MathUtils.smoothstep(t, 0.3, 1)
      if (t === 1) blast.mesh.visible = false
    })

    ground.mesh.position.set(hit.x, 0.06, hit.z)
    play(ground, tier.ring, 0.55)
    wave.mesh.position.copy(hit).addScaledVector(v, 0.6)
    wave.mesh.quaternion.copy(camera.quaternion)
    play(wave, tier.ring * 0.75, 0.42)

    // Sparks leave along eight spokes as the camera sees them, so the spray reads as a star.
    const spray = (style: Style, count: number, slow: number, fast: number, jitter: number, scale: number) => {
      const turn = Math.random() * TAU
      for (let i = 0; i < count; i++) {
        const a = turn + ((i % 8) / 8) * TAU + rand(jitter)
        const speed = (slow + Math.random() * (fast - slow)) * (i % 2 ? 1 : 0.75)
        const x = Math.cos(a) * speed, y = Math.sin(a) * speed, z = rand(2)
        emit(style, hit.x, hit.y, hit.z, e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z + 1, e[2] * x + e[6] * y + e[10] * z, scale)
      }
    }
    const reach = 0.45 + tier.puff * 0.55
    for (let i = 0; i < tier.puffs; i++) {
      const a = (i / tier.puffs) * TAU * 3 + rand(0.3), speed = (1.5 + Math.random() * 3.5) * reach
      emit(PUFF, hit.x + rand(0.2), hit.y + rand(0.3), hit.z + rand(0.2), Math.cos(a) * speed, rand(2) + 0.6, Math.sin(a) * speed, tier.puff, 0.05 + Math.random() * 0.16)
    }
    spray(BLAZE, tier.licks, 2 * reach, 7 * reach, 0.5, tier.puff)
    spray(SPRAY, tier.sparks, 4 * reach, 17 * reach, 0.13, 0.6 + tier.puff * 0.4)
    spray(STARS, tier.stars, 3, 11, 0.4, 1)
  }

  function fly(tier: NonNullable<typeof flight>) {
    const length = previous.distanceTo(core)
    const speed = clock.dt > 0 ? length / clock.dt : 0
    const along = (style: Style, scale: number, spread: number, back: number) => {
      const s = Math.random()
      v.lerpVectors(previous, core, s)
      emit(style, v.x + rand(spread), v.y + rand(spread), v.z + rand(spread), -aim.x * back + rand(0.7), -aim.y * back + rand(0.7), -aim.z * back + rand(0.7), scale)
    }
    const size = tier.ball / 0.36
    for (let i = due('smoke', tier.smoke); i > 0; i--) along(TRAIL, size * (tier.heat < 0 ? 1.7 : 1), tier.ball * 0.5, 0.6)
    for (let i = due('flame', tier.flames); i > 0; i--) along(TAIL, size, tier.ball * 0.55, 1.6 + speed * 0.05)
    for (let i = due('shed', tier.sparks * 1.3); i > 0; i--) along(SHED, size, tier.ball * 0.8, 1)
    if (tier.stars) {
      const steps = Math.ceil(length / 0.07)
      for (let i = 0; i < steps; i++) {
        v.lerpVectors(previous, core, i / steps)
        const a = (travelled + (length * i) / steps) * 3.6
        for (const turn of [0, Math.PI]) {
          const x = Math.cos(a + turn) * 0.62, y = Math.sin(a + turn) * 0.62
          emit(HELIX, v.x + side.x * x + up.x * y, v.y + side.y * x + up.y * y, v.z + side.z * x + up.z * y, 0, 0, 0)
        }
      }
    }
    travelled += length
  }

  return {
    charge(at) {
      const id = ++cast
      source = at
      wanted = 0.25
      power = 0
      at.getWorldPosition(core)
      face(v.set(core.x < 0 ? 1 : -1, 0, 0))
      ball.mesh.visible = circle.root.visible = true
      return {
        grow(amount) {
          if (id !== cast) return
          wanted = 0.25 + 0.75 * amount
          pulse = 1
          for (let i = 0; i < 16; i++) gather(1.1)
          muzzle.mesh.position.copy(core)
          muzzle.mesh.quaternion.copy(circle.root.quaternion)
          play(muzzle, 1.1, 0.24, true)
        },
        cancel() {
          if (id === cast) source = null
        },
      }
    },

    fireball(_charge, to, tierName) {
      const tier = TIERS[tierName]
      cast++
      source = null
      flight = tier
      travelled = 0
      from.copy(core)
      previous.copy(core)
      to.getWorldPosition(target)
      face(v.subVectors(target, from))
      ball.mesh.visible = true
      muzzle.mesh.position.copy(circle.root.position)
      muzzle.mesh.lookAt(target)
      play(muzzle, 0.9 + tier.ball * 2.2, 0.3)
      flare = tier.light * 0.7
      for (let i = 0; i < tier.sparks * 0.35; i++) {
        const a = Math.random() * TAU, out = 2 + Math.random() * 5
        v.copy(side).multiplyScalar(Math.cos(a) * out).addScaledVector(up, Math.sin(a) * out).addScaledVector(aim, rand(2))
        emit(SPRAY, from.x, from.y, from.z, v.x, v.y, v.z, 0.7)
      }
      stage.track(ball.mesh)
      const weak = tier.heat < 0
      return tween(0.55, (t) => {
        previous.copy(core)
        to.getWorldPosition(target).addScaledVector(aim, -0.35)
        const s = 0.35 * t + 0.65 * t ** 2.3
        const wobble = weak ? Math.sin(t * 19) * 0.09 * (1 - t) : 0
        core.lerpVectors(from, target, s)
        core.y += Math.sin(Math.PI * s) * 0.42 + wobble
        core.addScaledVector(side, Math.sin(Math.PI * s) * 0.25 + wobble)
        if (t === 1) impact(tier)
      })
    },

    update() {
      if (warming > 0 && --warming === 0) {
        for (const piece of pieces) piece.visible = false
        circle.open(0)
      }
      const flicker = Math.sin(clock.time * 31) * 0.05 + Math.sin(clock.time * 47) * 0.05

      if (source) source.getWorldPosition(core)
      power += ((source ? wanted : 0) - power) * damp(source ? 9 : 12)
      pulse *= 1 - damp(7)

      // The circle opens with the charge, flares at launch, then unravels.
      if (circle.root.visible && !warming) {
        opened = source ? opened + (0.55 + 0.45 * wanted - opened) * damp(5) : Math.max(0, opened - clock.dt * 2.4)
        if (source) {
          circle.root.position.copy(core).addScaledVector(aim, 0.3)
          circle.root.lookAt(v.copy(circle.root.position).add(aim))
        }
        circle.root.scale.setScalar(flight || !source ? 1 + (1 - opened) * 0.35 : 1 + pulse * 0.12)
        circle.open(opened)
        circle.update()
        if (!source && !opened) circle.root.visible = false
      }

      if (flight) {
        fly(flight)
        ball.mesh.position.copy(core)
        if (previous.distanceToSquared(core) > 1e-8) ball.mesh.lookAt(v.copy(core).multiplyScalar(2).sub(previous))
        const sputter = flight.heat < 0 ? 0.8 + 0.3 * Math.sin(clock.time * 60) : 1 + flicker * 0.5
        ball.mesh.scale.setScalar(flight.ball * sputter)
        ball.tail.value += (flight.tail - ball.tail.value) * damp(14)
        ball.heat.value = flight.heat + 0.1
      } else if (ball.mesh.visible && !warming) {
        for (let i = source ? due('ember', 26 + 70 * power) : 0; i > 0; i--) gather(0.55 + Math.random() * 0.55)
        for (let i = source ? due('lick', 8 + 22 * power) : 0; i > 0; i--) {
          const a = Math.random() * TAU, d = 0.17 * power
          emit(LICK, core.x + Math.cos(a) * d, core.y + rand(d), core.z + Math.sin(a) * d, Math.cos(a) * 0.35, 0.8, Math.sin(a) * 0.35, 0.35 + power * 0.6)
        }
        // While gathering, the tongues lick upwards.
        ball.mesh.position.copy(core)
        ball.mesh.lookAt(v.copy(core).setY(core.y - 1))
        ball.mesh.scale.setScalar(Math.max(1e-4, (0.04 + 0.19 * power) * (1 + flicker + pulse * 0.6)))
        ball.tail.value = 0.9
        ball.heat.value = -0.1 + power * 0.25 + pulse * 0.3
        if (!source && power < 0.02) ball.mesh.visible = false
      }
      ball.time.value = clock.time
      ball.erode.value = 0

      particles.update(stage.camera)

      flare *= 1 - damp(flight ? 9 : 4.5)
      const steady = flight ? flight.light * 0.65 : power * 9 + pulse * 4 * power
      const light = Math.max(flare, steady) * (1 + flicker)
      if (light > 0.05) {
        lit = true
        stage.spellLight.color.copy(GLOW)
        stage.spellLight.position.copy(core)
        stage.spellLight.intensity = Math.min(30, light)
        stage.floorGlow(Math.min(1, light / 24), GLOW)
      } else if (lit) {
        lit = false
        stage.spellLight.intensity = 0
        stage.floorGlow(0)
      }
    },
  }
}
