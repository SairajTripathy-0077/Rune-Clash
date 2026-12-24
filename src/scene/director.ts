// Plays one resolved turn on stage. The rules have already decided everything: this only shows it.
import { MathUtils, Object3D, Vector3 } from 'three/webgpu'
import type { DuelEvent, Side } from '../rules/duel.ts'
import type { Element } from '../rules/spells.ts'
import type { Charge, Cue, Hud, Mage, ScreenPoint, Sound, Stage, Vfx } from '../types.ts'
import { clock, hitStop, tween, wait } from './clock.ts'
import { FLIGHT } from './vfx.ts'

const SIDES = [0, 1] as const
const other = (side: Side): Side => (side === 0 ? 1 : 0)

export type Charges = [Charge | null, Charge | null]

export function createDirector({ stage, vfx, hud, sound, mages }: { stage: Stage; vfx: Vfx; hud: Hud; sound: Sound; mages: [Mage, Mage] }) {
  const middle = new Object3D()
  middle.position.y = 1.5
  stage.scene.add(middle)

  const spot = new Vector3()
  function onScreen(mage: Mage): ScreenPoint {
    mage.chest.getWorldPosition(spot).project(stage.camera)
    const keep = (v: number, size: number) => MathUtils.clamp((v * 0.5 + 0.5) * size, size * 0.12, size * 0.88)
    return { x: keep(spot.x, innerWidth), y: keep(-spot.y, innerHeight) }
  }

  async function slowMotion(seconds: number): Promise<void> {
    clock.scale = 0.25
    await tween(seconds, () => {}, true)
    clock.scale = 1
  }

  function show(event: DuelEvent): void {
    if (!('side' in event)) return
    const mage = mages[event.side]
    const cue = (kind: Cue, element?: Element) => {
      vfx.cue(kind, mage, element)
      sound.cue(kind)
    }
    hud.play(event, onScreen(mage))
    if (event.type === 'heal') cue('heal')
    else if (event.type === 'status') cue(event.status)
    else if (event.type === 'drain') cue('drain', event.element)
    else {
      if (event.source === 'burn' || event.source === 'crumble') cue(event.source)
      sound.hurt(event.amount)
      stage.shake(Math.min(0.9, event.amount / 30))
      hitStop(Math.min(0.14, 0.03 + event.amount * 0.004))
      mage.pose(event.health === 0 ? 'defeat' : 'hit')
      if (event.health === 0) void slowMotion(0.8)
    }
  }

  return async function play(events: DuelEvent[], charges: Charges): Promise<void> {
    const [reveal, clash, ...rest] = events
    if (reveal.type !== 'reveal' || clash.type !== 'clash') throw new Error('A turn starts with its reveal and clash')
    const { casts } = reveal
    const { worked } = clash

    const hits = rest.filter((e) => e.type === 'damage' && (e.source === 'spell' || e.source === 'reflect'))
    const alone = hits.every((e) => 'side' in e && 'side' in hits[0] && e.side === hits[0].side)
    const pending = (side: Side, source: 'spell' | 'reflect') => rest.findIndex((e) => e.type === 'damage' && e.side === side && e.source === source)
    const land = (side: Side, source: 'spell' | 'reflect') => {
      const at = pending(side, source)
      if (at < 0) return
      if (alone) stage.shot(side === 0 ? 'hurt' : 'impact')
      show(rest.splice(at, 1)[0])
    }

    stage.shot('clash')
    const theirs = casts[1]
    if (theirs) charges[1]?.reveal(theirs.spell.weave)
    hud.reveal(casts)
    await wait(1.5)

    const wards = SIDES.map((side) => {
      const cast = casts[side], charge = charges[side]
      if (cast?.spell.type !== 'ward' || !charge) return null
      mages[side].pose('ward')
      sound.launch(cast.spell, cast.tier)
      return vfx.ward(charge, cast.spell, mages[side], cast.tier)
    })
    if (wards.some(Boolean)) await wait(0.5)

    async function release(side: Side): Promise<void> {
      const cast = casts[side], charge = charges[side], foe = other(side)
      if (!cast || !charge || cast.spell.type === 'ward') return
      const { spell, tier } = cast
      const facing = casts[foe]?.spell
      // The strike that breaks this hex ends it on contact.
      if (spell.type === 'hex' && facing?.type === 'strike') return

      const meet = spell.type === 'strike' && facing?.type === 'strike'
      if (meet) await wait(Math.max(0, FLIGHT[facing.id] - FLIGHT[spell.id])) // so that both arrive together
      mages[side].pose('strike')
      sound.launch(spell, tier)

      if (meet) return vfx.strike(charge, spell, middle, tier)
      const ward = wards[foe]
      if (spell.type === 'hex') {
        if (ward) void wait(0.5).then(() => ward.slipped())
        await vfx.hex(charge, spell, mages[foe], tier)
      } else if (ward) {
        await vfx.strike(charge, spell, ward.face, tier)
        const broken = worked[side]
        ward.struck(broken)
        sound.blocked(broken)
        stage.shake(0.45)
        hitStop(0.09)
        const bounce = pending(side, 'reflect') < 0 ? null : vfx.strike(ward.face, spell, mages[side].chest, 'fizzle').then(() => land(side, 'reflect'))
        if (broken) await vfx.strike(ward.face, spell, mages[foe].chest, tier)
        await bounce
        if (!broken) return
      } else {
        await vfx.strike(charge, spell, mages[foe].chest, tier)
        charges[foe]?.cancel()
      }
      sound.impact(spell, tier)
      land(foe, 'spell')
    }
    await Promise.all(SIDES.map(release))

    const [a, b] = casts
    if (a?.spell.type === 'strike' && b?.spell.type === 'strike') {
      sound.impact(a.spell, a.tier)
      sound.impact(b.spell, b.tier)
      stage.shake(0.7)
      await slowMotion(0.5)
      const winner = SIDES.find((side) => worked[side])
      if (winner !== undefined) {
        const { spell, tier } = casts[winner]!
        await vfx.strike(middle, spell, mages[other(winner)].chest, tier)
        sound.impact(spell, tier)
        land(other(winner), 'spell')
      }
    }

    await wait(1)
    for (const ward of wards) ward?.drop()
    stage.shot('clash')
    for (const event of rest) {
      if (event.type === 'outcome') continue
      await wait(0.35)
      show(event)
      await wait(0.45)
    }
    await wait(0.4)
  }
}
