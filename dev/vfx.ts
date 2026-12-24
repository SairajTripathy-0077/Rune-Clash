// The spells in the finished scene, moved forward by hand so screenshots are exact. ?shot=title picks the camera.
import { tick } from '../src/scene/clock.ts'
import { createMage } from '../src/scene/mage.ts'
import { createStage } from '../src/scene/stage.ts'
import { createVfx } from '../src/scene/vfx.ts'
import { RATE, spellOf } from '../src/rules/spells.ts'
import { PLAYER_X, RIVAL_X, type Bolt, type Mage, type Shot } from '../src/types.ts'
import type { Tier } from '../src/rules/rune.ts'

// Others save files while this page is being photographed: don't let that reload it.
import.meta.hot?.on('vite:beforeFullReload', (payload) => { payload.path = '/none.html' })
const [stage, player, rival] = await Promise.all([createStage(document.querySelector<HTMLCanvasElement>('#view')!), createMage('player'), createMage('rival')])
const mages: [Mage, Mage] = [player, rival]
mages.forEach((mage, i) => {
  mage.root.position.x = i ? RIVAL_X : PLAYER_X
  mage.root.rotation.y = i ? -Math.PI / 2 : Math.PI / 2
  stage.scene.add(mage.root)
})
const vfx = createVfx(stage)
const charges = mages.map(vfx.charge)
const guards = mages.map(vfx.guard)
let bolts: Bolt[] = []
let cost = 0

const step = (seconds: number) => {
  for (let i = Math.max(1, Math.round(seconds * 60)); i > 0; i--) {
    tick(1 / 60)
    for (const mage of mages) mage.update()
    const before = performance.now()
    vfx.update()
    cost = performance.now() - before
    // Every other frame is enough, and always the last.
    if (i % 2) stage.render()
  }
}
const bench = {
  stage, vfx, step, mages, charges, guards,
  cost: () => cost,
  launch(side: 0 | 1, id: string, tier: Tier = 'steady') {
    const spell = spellOf(id)
    const bolt = vfx.launch(mages[side].hand, spell, mages[1 - side].chest, tier, spell.flight / RATE)
    bolts.push(bolt)
    return bolt
  },
  burst() {
    for (const bolt of bolts) bolt.burst()
    bolts = []
  },
  /** One strike in four moments: early, just before it lands, the burst, and 0.6 s later. */
  async strike(side: 0 | 1, id: string, tier: Tier = 'steady', burst = 0.1) {
    const flight = spellOf(id).flight / RATE
    bench.launch(side, id, tier)
    step(flight * 0.4)
    await tile(id)
    step(flight * 0.45)
    await tile('')
    step(flight * 0.15)
    bench.burst()
    step(burst)
    await tile('')
    step(0.6 - burst)
    await tile('+0.6 s')
    step(0.8)
  },
  sheet(columns: number, rows: number) {
    sheet.hidden = false
    sheet.width = innerWidth
    sheet.height = innerHeight
    Object.assign(grid, { columns, rows, next: 0 })
  },
  tile: (label: string) => tile(label),
}
const sheet = document.querySelector<HTMLCanvasElement>('#sheet')!
const grid = { columns: 4, rows: 3, next: 0 }
async function tile(label: string) {
  // Three draws the scene pass once per browser frame, however often it is asked.
  await new Promise(requestAnimationFrame)
  stage.render()
  const g = sheet.getContext('2d')!, w = sheet.width / grid.columns, h = sheet.height / grid.rows
  const x = (grid.next % grid.columns) * w, y = Math.floor(grid.next++ / grid.columns) * h
  g.drawImage(stage.renderer.domElement, x, y, w, h)
  g.fillStyle = '#fff'
  g.font = '12px sans-serif'
  g.fillText(`${label} ${stage.stats().drawCalls}`, x + 6, y + 14)
}
stage.shot((new URLSearchParams(location.search).get('shot') ?? 'fight') as Shot)
step(1.5)
Object.assign(window, { bench })
