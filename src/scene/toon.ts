import * as THREE from 'three/webgpu'
import {
  cameraProjectionMatrix, color, diffuseColor, luminance, mix, modelViewMatrix, normalLocal, normalView, normalWorld, positionLocal,
  positionViewDirection, positionWorld, renderGroup, renderOutput, smoothstep, uniform, vec3, vec4,
} from 'three/tsl'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

type Vec3 = THREE.Node<'vec3'>
type Float = THREE.Node<'float'>

/** Towards the moon. Sky, moonlight and backlight all use it, so they agree. */
export const MOON = new THREE.Vector3(0.42, 0.5, -0.76).normalize()
const FILL = new THREE.Vector3(-4, 4, 8).normalize()

// The scene has four fixed lights, written into the shaders: that costs a fraction of three's general lighting.
const constant = (v: THREE.Vector3) => vec3(v.x, v.y, v.z)
const glare = (hex: number, strength: number) => {
  const c = new THREE.Color(hex).multiplyScalar(strength / Math.PI)
  return vec3(c.r, c.g, c.b)
}
const ABOVE = glare(0x7d8cff, 1.3), BELOW = glare(0x2a1a44, 1.3), MOONLIGHT = glare(0xc4d4ff, 2.6), WARM = glare(0xffd9b8, 0.9)

/** The one moving light, moved by the stage. Its colour already carries its strength. */
export const spellLight = {
  at: uniform(new THREE.Vector3()).setGroup(renderGroup),
  color: uniform(new THREE.Color(0)).setGroup(renderGroup),
}

/** Three hard bands: shadow, halftone, light. */
const banded = (d: Float): Float => smoothstep(0, 0.012, d).mul(0.47).add(smoothstep(0.25, 0.262, d).mul(0.53))
/** From light to what the screen shows: cooler shadows, soft highlights, and the screen's own curve. */
export function graded(light: Vec3): Vec3 {
  const tinted = light.mul(mix(vec3(0.9, 0.98, 1.12), vec3(1), smoothstep(0, 0.35, luminance(light))))
  return renderOutput(vec4(tinted, 1), THREE.NeutralToneMapping, THREE.SRGBColorSpace, false).rgb
}

/**
 * Scenery is graded once per corner, or once per painting, because grading costs more than all the rest of its drawing.
 * Its materials hand the stage squared screen colour, which can still take on light, and are marked with this.
 */
export const isFinished = (material: THREE.Material): boolean => material.userData.finished === true

/** Sky, ground and the warm light from the front. It keeps the shadow band from going black. */
export const softLight = (normal: Vec3): Vec3 => mix(BELOW, ABOVE, normal.y.mul(0.5).add(0.5)).add(WARM.mul(banded(normal.dot(constant(FILL)))))
export const moonLight = (normal: Vec3): Vec3 => MOONLIGHT.mul(banded(normal.dot(constant(MOON))))
export function magicLight(normal: Vec3): Vec3 {
  const gap = spellLight.at.sub(positionWorld).toVar()
  const far = gap.dot(gap).max(0.05).toVar()
  const reach = far.mul(far).div(14 ** 4).oneMinus().max(0)
  return spellLight.color.mul(banded(normal.dot(gap.div(far.sqrt())))).mul(far.pow(-0.8)).mul(reach.mul(reach))
}

/**
 * Cel-shaded material coloured by vertex colours. The stage draws an ink outline around everything that uses it.
 * flat gives faceted stone, without backlight; leave it off for cloth and skin. rim is the backlight colour.
 */
export function toonMaterial({ flat = false, rim = 0x8fa6ff, rimStrength = flat ? 0 : 0.6 }: { flat?: boolean; rim?: number; rimStrength?: number } = {}): THREE.MeshToonNodeMaterial {
  const material = new THREE.MeshToonNodeMaterial({ vertexColors: true })
  Object.assign(material, { flatShading: flat }) // honoured by node materials, missing from the type definitions
  material.lights = false
  Object.assign(material, { setupOutgoingLight: () => diffuseColor.rgb.mul(softLight(normalWorld).add(moonLight(normalWorld)).add(magicLight(normalWorld))) })
  const edge = normalView.dot(positionViewDirection).oneMinus()
  const moonSide = smoothstep(0, 0.15, normalWorld.dot(constant(MOON)))
  if (rimStrength > 0) material.emissiveNode = color(rim).mul(smoothstep(0.74, 0.78, edge)).mul(moonSide).mul(rimStrength)
  return material
}

/** The ink line around a shape: its back faces, pushed outwards by a fixed width on screen. */
export function inkMaterial(positionNode: THREE.Node | null = null): THREE.NodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide })
  material.positionNode = positionNode as never
  const project = (p: Vec3) => cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(p, 1))
  const at = project(positionLocal).toVar()
  material.vertexNode = at.add(project(positionLocal.add(normalLocal)).sub(at).normalize().mul(0.0028).mul(at.w))
  material.colorNode = color(0x0c0820)
  return material
}

/** Unlit and brighter than white, so the glow pass (threshold 1) picks it up. */
export function glowMaterial(hex: number, intensity = 3): THREE.MeshBasicNodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial()
  material.colorNode = color(hex).mul(intensity)
  return material
}

/**
 * Prepare a geometry for merging: one flat vertex colour, and welded smooth normals.
 * Welded normals keep the outline closed at hard corners, even on flat-shaded boxes.
 */
export function part(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  for (const name of Object.keys(geometry.attributes)) if (name !== 'position') geometry.deleteAttribute(name)
  const welded = mergeVertices(geometry, 1e-3)
  welded.computeVertexNormals()
  const c = new THREE.Color(hex)
  const count = welded.attributes.position.count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) c.toArray(colors, i * 3)
  welded.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return welded
}

/** Join parts into one geometry, so a whole prop costs one draw call. */
export function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts)
  if (!merged) throw new Error('join: every geometry must come from part()')
  return merged
}
