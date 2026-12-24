// Shared test scene for building one piece at a time. Temporary: removed before release.
import * as THREE from 'three/webgpu'
import { color, toonOutlinePass } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { clock, tick } from '../src/scene/clock.ts'
import { MOON } from '../src/scene/toon.ts'

export async function harness({ background = 0x141230, eye = [0, 1.8, 6], look = [0, 1.2, 0], fov = 38 } = {}) {
  const q = new URLSearchParams(location.search)
  document.body.style.cssText = 'margin:0;overflow:hidden;background:#000'
  const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: q.has('webgl') })
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.setSize(innerWidth, innerHeight)
  document.body.append(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(background)
  const camera = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, 0.1, 200)
  camera.position.fromArray(eye)
  camera.lookAt(new THREE.Vector3().fromArray(look))

  scene.add(new THREE.HemisphereLight(0x7d8cff, 0x2a1a44, 1.3))
  const moon = new THREE.DirectionalLight(0xc4d4ff, 2.6)
  moon.position.copy(MOON).multiplyScalar(14)
  moon.castShadow = true
  moon.shadow.mapSize.set(1024, 1024)
  Object.assign(moon.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30 })
  moon.shadow.normalBias = 0.04
  scene.add(moon)
  const fill = new THREE.DirectionalLight(0xffd9b8, 0.9)
  fill.position.set(-4, 4, 8)
  scene.add(fill)
  const spellLight = new THREE.PointLight(0xff8a3c, 0, 14, 1.6)
  scene.add(spellLight)

  const pipeline = new THREE.RenderPipeline(renderer)
  const scenePass = toonOutlinePass(scene, camera, color(0x0c0820) as never, 0.0028 as never)
  pipeline.outputNode = scenePass.add(bloom(scenePass, 0.7, 0.55, 1))

  await renderer.init()
  const timer = new THREE.Timer()
  let frameCount = 0
  return {
    renderer, scene, camera, spellLight,
    start(update: () => void) {
      renderer.setAnimationLoop(() => {
        timer.update()
        tick(timer.getDelta())
        update()
        pipeline.render()
        frameCount++
      })
      Object.assign(window, {
        info: () => ({ ...renderer.info.render, backend: (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2', time: clock.time, frameCount }),
      })
    },
  }
}
