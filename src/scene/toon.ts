import * as THREE from 'three/webgpu'
import { color, normalView, normalWorld, positionViewDirection, smoothstep, uniform, vec3 } from 'three/tsl'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

// Three hard bands: shadow, halftone, light. Hemisphere light keeps the shadow band from going black.
const ramp = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0, 120, 255, 255, 255]), 8, 1, THREE.RedFormat)
ramp.minFilter = ramp.magFilter = THREE.NearestFilter
ramp.needsUpdate = true

/** Towards the moon. Sky, moonlight and backlight all use it, so they agree. */
export const MOON = new THREE.Vector3(0.42, 0.5, -0.76).normalize()
const MOON_DIRECTION = vec3(MOON.x, MOON.y, MOON.z)

/**
 * Cel-shaded material coloured by vertex colours. The outline pass picks up every toon material.
 * flat gives faceted stone, without backlight; leave it off for cloth and skin. rim is the backlight colour.
 */
export function toonMaterial({ flat = false, rim = 0x8fa6ff, rimStrength = flat ? 0 : 0.6 }: { flat?: boolean; rim?: number; rimStrength?: number } = {}): THREE.MeshToonNodeMaterial {
  const material = new THREE.MeshToonNodeMaterial({ vertexColors: true, gradientMap: ramp })
  Object.assign(material, { flatShading: flat }) // honoured by node materials, missing from the type definitions
  const edge = normalView.dot(positionViewDirection).oneMinus()
  const moonSide = smoothstep(0, 0.15, normalWorld.dot(MOON_DIRECTION))
  if (rimStrength > 0) material.emissiveNode = color(rim).mul(smoothstep(0.74, 0.78, edge)).mul(moonSide).mul(uniform(rimStrength))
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
