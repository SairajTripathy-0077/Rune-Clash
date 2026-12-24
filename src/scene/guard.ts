// The guard every mage can hold: a rosette of crystal cells, drawn as light. One draw call while up, a second for the instant of a parry.
import * as THREE from 'three/webgpu'
import { atan, attribute, exp, float, Fn, fract, mix, positionGeometry, rotate, select, sin, smoothstep, uniform, uv, varying, vec3 } from 'three/tsl'
import { clock } from './clock.ts'
import { edge, hotter, SHARD, SPARK, STAR, type Particles, type Style } from './particles.ts'
import type { Stage, Vfx } from '../types.ts'

type Num = THREE.Node<'float'>
const { PI, cos, max, min, sin: sn, random } = Math
const NEVER = 9
const PARRY_TIME = 0.32, SHATTER_TIME = 0.7

/**
 * Nineteen flat cells: a hexagon, six around it, six petals and six wedges between them, bent back at the edge.
 * pivot: cell centre, and how far out it lies (0-1). lines: distance to the cell's edge, 1 if that edge is the outer rim,
 * distance to a crack from its middle, and a random number for that crack. Cracks and rim cost no textures this way.
 */
function createRosette() {
  const position: number[] = [], pivot: number[] = [], lines: number[] = []
  const at = (k: number, r: number) => new THREE.Vector3(sn((k * PI) / 3) * r * 0.92, cos((k * PI) / 3) * r * 1.12, 0)
  const bend = (p: THREE.Vector3) => p.setZ(-0.22 * p.lengthSq())
  // Fixed seed, so every guard cracks the same way.
  let seed = 5
  const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const cell = (corners: THREE.Vector3[], rim: number[]) => {
    const middle = corners.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(corners.length)
    const reach = min(1, middle.length() / 0.75)
    // Cracks meet away from the middle, so they look broken rather than drawn.
    const hub = middle.clone().lerp(corners[Math.floor(chance() * corners.length)], 0.2 + chance() * 0.25)
    const span = new THREE.Vector3(), foot = new THREE.Vector3()
    const toLine = (p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) => foot.subVectors(p, a).cross(span.subVectors(b, a).normalize()).length()
    const centre = bend(middle.clone())
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % corners.length], luck = chance(), outer = rim.includes(i) ? 1 : 0
      for (const [p, d, c] of [[hub, toLine(hub, a, b), 0], [b, 0, toLine(b, hub, a)], [a, 0, 0]] as const) {
        const q = bend(p.clone())
        position.push(q.x, q.y, q.z)
        pivot.push(centre.x, centre.y, centre.z, reach)
        lines.push(d, outer, c, luck)
      }
    })
  }
  /** Two extra corners that round the edge of a petal. */
  const curve = (a: THREE.Vector3, b: THREE.Vector3) => [0.35, 0.7].map((t) => a.clone().lerp(b, t).multiplyScalar(1 + 0.32 * t * (1 - t)))
  const INNER = 0.24, MIDDLE = 0.5, VALLEY = 0.69, TIP = 0.98
  cell([0, 1, 2, 3, 4, 5].map((k) => at(k, INNER)), [])
  for (let k = 0; k < 6; k++) {
    const left = at(k - 0.5, VALLEY), right = at(k + 0.5, VALLEY), tip = at(k, TIP)
    cell([at(k, INNER), at(k, MIDDLE), at(k + 1, MIDDLE), at(k + 1, INNER)], [])
    cell([at(k, MIDDLE), left, ...curve(left, tip), tip, ...curve(right, tip).reverse(), right], [1, 2, 3, 4, 5, 6])
    cell([at(k, MIDDLE), right, at(k + 1, MIDDLE)], [])
  }
  const geometry = new THREE.BufferGeometry()
  for (const [name, list, size] of [['position', position, 3], ['pivot', pivot, 4], ['lines', lines, 4]] as const) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size))
  }
  return geometry
}

/** open: 0-1 raised. worn: 0-1 of its strength lost. The rest are seconds since that happened. */
const fresh = () => ({ open: 0, worn: 0, hit: NEVER, parry: NEVER, broken: 0, color: new THREE.Color() })
type State = ReturnType<typeof fresh>
// Each mesh keeps its own values, so both mages share one material.
const own = (key: Exclude<keyof State, 'color'>) => uniform(0).onObjectUpdate(({ object }) => (object!.userData as State)[key])
const ownColor = () => uniform(new THREE.Color()).onObjectUpdate(({ object }) => (object!.userData as State).color) as unknown as THREE.Node<'vec3'>

function paneMaterial() {
  const open = own('open'), worn = own('worn'), hit = own('hit'), parry = own('parry'), broken = own('broken'), color = ownColor(), time = uniform(0)
  const pivot = attribute<'vec4'>('pivot', 'vec4'), lines = attribute<'vec4'>('lines', 'vec4')
  const reach = pivot.w

  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
  material.forceSinglePass = true
  material.fog = false
  material.positionNode = Fn(() => {
    const wild = fract(pivot.x.mul(17.3).add(pivot.y.mul(31.7)).mul(vec3(13.7, 71.3, 37.9))).mul(2).sub(1).toVar()
    // Cells unfold from the middle outwards, a little past their place, then settle.
    const t = open.mul(1.5).sub(reach.mul(0.5)).clamp()
    const grown = t.mul(t.oneMinus().mul(0.7).add(1))
    const wave = sin(reach.mul(5).sub(hit.mul(38))).mul(exp(hit.mul(-9))).mul(0.09)
    const recoil = exp(hit.mul(-11)).mul(sin(hit.mul(46).add(1.2))).mul(-0.1)
    const punch = exp(parry.mul(-16)).mul(0.14)
    // Worn cells hang loose.
    const slack = wild.mul(worn.mul(worn))
    const spin = slack.mul(0.3).add(wild.mul(broken.mul(9)))
    const flight = exp(broken.mul(-3)).oneMinus().div(3)
    const thrown = vec3(pivot.xy.mul(7), -2.5).add(wild.mul(2.4)).mul(flight).add(vec3(0, broken.mul(broken).mul(-3), 0))
    const place = pivot.xyz.mul(mix(float(0.3), float(1), grown).add(punch)).add(slack.mul(0.045)).add(thrown).add(vec3(0, 0, wave.add(recoil)))
    return place.add(rotate(positionGeometry.sub(pivot.xyz), spin).mul(grown.add(punch)).mul(smoothstep(0.15, SHATTER_TIME, broken).oneMinus()))
  })()

  const inside = varying(lines.x), rim = varying(lines.y).greaterThan(0.5), crack = varying(lines.z), luck = varying(lines.w), out = varying(positionGeometry.xy)
  const flash = exp(parry.mul(-11)).add(exp(hit.mul(-14)).mul(0.35)).min(1)
  // The rim is a bright line with a thin one inside it. Between cells there is only a hairline.
  const edgeLine = edge(select(rim, float(0.021), float(0.0055).add(flash.mul(0.008))).sub(inside))
  const second = edge(float(0.0045).sub(inside.sub(0.05).abs())).mul(rim.toFloat())
  // More of the cracks show, and wider, as strength runs out.
  const split = edge(worn.mul(1.25).sub(luck).clamp(0, 0.6).mul(0.017).sub(crack.add(sin(inside.mul(70)).mul(0.003)))).mul(worn.mul(1.25).greaterThan(luck).toFloat())
  // A blow runs outwards as a hard ring of light.
  const ring = edge(float(0.05).sub(out.length().sub(hit.mul(5)).abs())).mul(exp(hit.mul(-7)))
  // Glass: almost nothing in the middle, a hard step brighter along the rim, and one slow gleam.
  const gleam = edge(float(0.035).sub(fract(out.x.mul(0.5).add(out.y.mul(0.32)).sub(time.mul(0.33))).sub(0.5).abs()))
  const glass = select(rim, edge(float(0.1).sub(inside)).mul(0.17), float(0)).add(0.045).add(gleam.mul(0.1)).add(ring.mul(0.4)).add(flash.mul(0.3))
  const line = edgeLine.max(split)
  const light = hotter(color), warm = mix(color.mul(1.2), light, flash.mul(0.7).add(0.3))
  material.colorNode = mix(mix(color, light, flash.mul(0.6).add(ring.mul(0.5)).clamp()), warm, line.max(second.mul(0.5)))
  material.opacityNode = line.mul(select(rim, float(1), float(0.6))).max(second.mul(0.6)).max(glass)
    .mul(open.mul(2).min(1)).mul(smoothstep(0.3, SHATTER_TIME, broken).oneMinus())
  return { material, time }
}

/** The parry: a jagged star that cools and burns out from its middle, inside one thin, fast ring. */
function burstMaterial() {
  const parry = own('parry'), color = ownColor()
  const t = parry.div(PARRY_TIME).clamp()
  const p = uv().mul(2).sub(1), r = p.length().toVar()
  const angle = atan(p.y, p.x).div(PI * 2).add(0.5)
  const spikes = (count: number, low: number, high: number) => {
    const a = angle.mul(count).add(0.25), luck = fract(sin(a.floor().mod(count).mul(12.99).add(4)).mul(437.58))
    return fract(a).sub(0.5).abs().mul(2).oneMinus().pow(2.2).mul(mix(float(low), float(high), luck))
  }
  const quick = t.oneMinus().pow(4).oneMinus()
  const star: Num = spikes(9, 0.45, 0.95).max(spikes(20, 0.15, 0.45)).add(0.12).mul(quick.mul(0.3).add(0.7)).sub(r).sub(t.mul(t).mul(0.3))
  const hollow = r.sub(t.sub(0.2).max(0).mul(0.75))
  const ring = mix(float(0.05), float(0.004), quick).sub(r.sub(quick.mul(0.62).add(0.3)).abs())
  const light = hotter(color)
  const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  material.fog = false
  material.colorNode = mix(color, mix(light, vec3(2.3), smoothstep(0.25, 0.05, t)), edge(star.sub(t.mul(0.35)).sub(0.05)).max(edge(ring)))
  material.opacityNode = edge(star).mul(edge(hollow)).max(edge(ring)).mul(smoothstep(0.75, 1, t).oneMinus())
  return material
}

export function createGuards(stage: Stage, particles: Particles): { guard: Vfx['guard']; update(): void } {
  const { material, time } = paneMaterial(), burst = burstMaterial(), geometry = createRosette()
  // The mages' own glow colours. The first belongs to the player.
  const slots = [0xffa040, 0x54e0ff].map((hex) => {
    const pane = new THREE.Mesh(geometry, material), star = new THREE.Sprite(burst as never), root = new THREE.Group()
    const state = fresh()
    state.color.setHex(hex)
    pane.userData = star.userData = state
    pane.frustumCulled = star.frustumCulled = false
    pane.renderOrder = 7
    star.renderOrder = 11
    star.position.z = 0.12
    star.scale.setScalar(2)
    root.add(pane, star)
    // Drawn for a few frames while still folded and clear, so the shaders are ready before the first guard.
    stage.scene.add(root)
    const style = (shape: number, size: number, life: number, rest: Partial<Style>): Style => ({ shape, color: state.color, solid: 0.5, size, life, ...rest })
    return {
      root, pane, star, state, up: false,
      spark: style(SPARK, 0.055, 0.3, { drag: 5, rise: -5, grow: -0.9 }),
      glint: style(STAR, 0.2, 0.3, { drag: 5, grow: -1 }),
      shard: style(SHARD, 0.09, 0.55, { solid: 0.85, drag: 1.5, rise: -9, spin: 12 }),
    }
  })
  type Slot = (typeof slots)[number]
  let warming = 4

  const p = new THREE.Vector3(), v = new THREE.Vector3()
  /** Bits flying apart in the plane of the pane. ahead: how fast they leave towards the opponent. */
  function scatter({ root }: Slot, style: Style, count: number, from: number, speed: number, ahead: number) {
    const turn = random() * PI * 2
    for (let i = 0; i < count; i++) {
      const a = turn + (i / count) * PI * 2, x = cos(a), y = sn(a), fast = speed * (0.55 + random() * 0.45)
      p.set(x * from, y * from, 0.1).applyMatrix4(root.matrixWorld)
      v.set(x * fast, y * fast, ahead * random()).applyQuaternion(root.quaternion)
      particles.emit(style, p.x, p.y, p.z, v.x, v.y, v.z)
    }
  }

  return {
    guard(mage) {
      const slot = slots[mage.root.position.x < 0 ? 0 : 1], { state, root } = slot
      root.position.copy(mage.root.position)
      root.rotation.y = mage.root.rotation.y
      root.translateZ(1).translateY(1.27)
      root.updateMatrixWorld(true)
      return {
        raise() {
          if (state.broken) state.open = state.broken = 0
          slot.up = true
        },
        lower() {
          slot.up = false
        },
        struck(left) {
          state.worn = 1 - left
          state.hit = 0
          scatter(slot, slot.spark, 9, 0.1, 5, 4)
        },
        parry() {
          state.parry = 0
          state.open = max(state.open, 0.9)
          scatter(slot, slot.spark, 22, 0.15, 11, 3)
          scatter(slot, slot.glint, 7, 0.3, 6, 2)
        },
        shatter() {
          if (state.broken) return
          slot.up = false
          state.open = 1
          state.worn = 1
          state.broken = 1e-3
          scatter(slot, slot.shard, 18, 0.45, 5, -2)
          scatter(slot, slot.spark, 10, 0.2, 7, -2)
        },
      }
    },

    update() {
      if (warming > 0) warming--
      const { dt } = clock
      time.value = clock.time
      for (const slot of slots) {
        const { state, pane, star, root, up } = slot
        state.hit = min(NEVER, state.hit + dt)
        state.parry = min(NEVER, state.parry + dt)
        if (state.broken) {
          if ((state.broken += dt) > SHATTER_TIME) state.open = state.broken = 0
        } else state.open = up ? min(1, state.open + dt / 0.08) : max(0, state.open - dt / 0.12)
        // Holding wears it down and resting mends it, at the pace of the rules. struck() sets it right.
        state.worn = min(1, max(0, state.worn + dt * (up ? 0.14 : state.broken ? 0 : -0.22)))
        pane.visible = warming > 0 || state.open > 0
        star.visible = warming > 0 || state.parry < PARRY_TIME
        const shine = 20 * Math.exp(-state.parry * 12) + 8 * Math.exp(-state.hit * 12) + 1.6 * state.open
        if ((state.open || state.parry < PARRY_TIME) && shine > 0.1) stage.lightUp(root.position, state.color, shine)
      }
    },
  }
}
