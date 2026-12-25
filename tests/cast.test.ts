// The models that art/build.py wrote: the game and phones depend on these limits.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { RIVALS } from '../src/rules/ladder.ts'

const BONES = 17
const LENGTHS = { hips: 3, pelvis: 3, chest: 3, head: 3, left: 3, palm: 3, grip: 3, staff: 3 } as const

test.each(['player', 'friend', ...RIVALS.map((r) => r.id)])('%s has a model the game can show', (id) => {
  const file = readFileSync(new URL(`../public/models/${id}.glb`, import.meta.url))
  expect(file.length).toBeLessThan(620_000)
  const length = file.readUInt32LE(12)
  const glb = JSON.parse(file.subarray(20, 20 + length).toString())
  expect(glb.nodes.map((n: { name: string }) => n.name)).toEqual(['body', 'light'])
  const triangles = glb.meshes.map((m: any) => glb.accessors[m.primitives[0].indices].count / 3)
  expect(triangles[0]).toBeLessThanOrEqual(15_000)
  expect(triangles[1]).toBeLessThanOrEqual(1500)
  for (const { primitives: [{ attributes, indices }] } of glb.meshes) {
    // Every mage must look alike to the graphics card, or swapping them means new shaders in the middle of the game.
    const kinds = Object.entries(attributes).map(([name, i]) => `${name} ${glb.accessors[i as number].type} ${glb.accessors[i as number].componentType}`)
    expect(kinds).toEqual(['POSITION VEC3 5126', 'NORMAL VEC3 5126', 'COLOR_0 VEC4 5121', 'JOINTS_0 VEC4 5121', 'WEIGHTS_0 VEC4 5121', ...('TEXCOORD_0' in attributes ? ['TEXCOORD_0 VEC2 5123', '_SWAY SCALAR 5126'] : [])])
    expect(glb.accessors[indices].componentType).toBe(5123)
    const joints = glb.accessors[attributes.JOINTS_0], view = glb.bufferViews[joints.bufferView]
    const bytes = file.subarray(28 + length + view.byteOffset, 28 + length + view.byteOffset + joints.count * 4)
    expect(Math.max(...bytes.filter((_, i) => i % 4 < 2))).toBeLessThan(BONES)
  }
  const { glow, scale = 1, idle = {} } = glb.scenes[0].extras
  expect(glow).toBeTypeOf('number')
  expect(scale).toBeGreaterThan(0.75)
  expect(scale).toBeLessThan(1.3)
  for (const [part, values] of Object.entries(idle)) {
    if (part === 'feet') expect((values as number[][]).map((f) => f.length)).toEqual([5, 5])
    else if (part in LENGTHS) expect(values).toHaveLength(LENGTHS[part as keyof typeof LENGTHS])
    else expect(['float', 'slide', 'lift', 'eyes']).toContain(part)
  }
})
