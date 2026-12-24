// Shows a fight on stage. The rules have already decided everything: this only turns their events into light and sound.
import { MathUtils, Vector3, type Object3D } from 'three/webgpu'
import { FULL, other, type Fight, type FightEvent, type Side } from '../rules/fight.ts'
import { RATE, spellOf } from '../rules/spells.ts'
import type { Bolt, Charge, Guard, Hud, Mage, ScreenPoint, Sound, Stage, Vfx, Ward } from '../types.ts'
import { clock, damp, hitStop, tween } from './clock.ts'

export function createDirector({ stage, vfx, hud, sound, mages }: { stage: Stage; vfx: Vfx; hud: Hud; sound: Sound; mages: [Mage, Mage] }) {
  const charges = mages.map(vfx.charge) as [Charge, Charge]
  const guards = mages.map(vfx.guard) as [Guard, Guard]
  const wards: [Ward | null, Ward | null] = [null, null]
  const bolts = new Map<number, Bolt>()
  /** Seconds until each mage falls back to the resting pose. */
  const busy: [number, number] = [0, 0]
  const gathered: [number, number] = [0, 0]
  const point = (): ScreenPoint => ({ x: 0, y: 0 })
  const chests = [point(), point()], heads: [ScreenPoint, ScreenPoint] = [point(), point()]
  const spot = new Vector3()

  function onScreen(at: Object3D, up: number, out: ScreenPoint): ScreenPoint {
    at.getWorldPosition(spot)
    spot.y += up
    spot.project(stage.camera)
    out.x = MathUtils.clamp(spot.x * 0.5 + 0.5, 0.08, 0.92) * innerWidth
    out.y = MathUtils.clamp(0.5 - spot.y * 0.5, 0.08, 0.92) * innerHeight
    return out
  }

  function pose(side: Side, name: Parameters<Mage['pose']>[0], seconds: number): void {
    mages[side].pose(name)
    busy[side] = seconds
  }

  function burst(id: number): void {
    bolts.get(id)?.burst()
    bolts.delete(id)
  }

  function endWard(side: Side, broken: boolean): void {
    wards[side]?.end(broken)
    wards[side] = null
  }

  function show(event: FightEvent, fight: Fight): void {
    if (event.type === 'outcome') return
    if (event.type === 'clash') {
      for (const id of event.shots) if (id !== event.winner) burst(id)
      sound.clash()
      stage.shake(0.25)
      hud.play(event, { x: innerWidth / 2, y: innerHeight * 0.4 })
      return
    }
    const { side } = event, mage = mages[side], foe = mages[other(side)]
    const seconds = (shot: { from: number; lands: number }) => (shot.lands - shot.from) / RATE
    /** Thrown back. The rules have already put the returning shot in the air. */
    const turn = (id: number) => {
      const back = fight.shots.find((s) => s.id === id && s.side === side)
      if (back) bolts.get(id)?.turn(foe.chest, seconds(back))
      else burst(id)
    }
    /** A wall can throw part of a strike back while the rest lands: then the bolt is still in the air. */
    const landed = (id: number) => { if (!fight.shots.some((s) => s.id === id)) burst(id) }

    switch (event.type) {
      case 'windup':
        charges[side].windup(event.spell, event.ticks / RATE, event.surged)
        pose(side, event.spell.type === 'ward' ? 'ward' : 'cast', event.ticks / RATE + 0.3)
        if (side === 1) sound.warn(event.spell)
        break
      case 'drop':
        charges[side].fail()
        busy[side] = 0
        break
      case 'launch': {
        const { shot, last } = event, spell = spellOf(shot.spell)
        bolts.set(shot.id, vfx.launch(mage.hand, spell, foe.chest, shot.tier, seconds(shot)))
        if (last) charges[side].release()
        pose(side, 'strike', 0.45)
        sound.launch(spell, shot.tier)
        break
      }
      case 'ward':
        charges[side].release()
        endWard(side, false)
        wards[side] = vfx.ward(mage, event.spell, event.tier)
        pose(side, 'ward', 0.6)
        sound.launch(event.spell, event.tier)
        break
      case 'wardEnd':
        endWard(side, event.broken)
        if (event.broken) sound.blocked(true)
        break
      case 'guard':
        guards[side][event.up ? 'raise' : 'lower']()
        sound.guard(event.up)
        if (event.up) pose(side, 'ward', Infinity)
        else busy[side] = 0
        break
      case 'parry':
        guards[side].parry()
        turn(event.shot.id)
        sound.parry(event.shot.rally)
        stage.shake(0.3)
        hitStop(0.08)
        break
      case 'guarded':
        landed(event.shot.id)
        guards[side].struck(fight.fighters[side].guard / FULL)
        if (event.broken) guards[side].shatter()
        sound.blocked(event.broken)
        stage.shake(event.broken ? 0.6 : 0.2)
        break
      case 'absorb':
        wards[side]?.struck()
        if (event.back) turn(event.shot.id)
        else landed(event.shot.id)
        sound.blocked(false)
        break
      case 'hit': {
        const { shot } = event
        landed(shot.id)
        sound.impact(spellOf(shot.spell), shot.tier)
        break
      }
      case 'damage':
        sound.hurt(event.amount)
        if (event.source === 'burn' || event.source === 'crumble') {
          if (event.source === 'crumble') vfx.cue('crumble', mage)
        } else if (event.source === 'spell') {
          stage.shake(Math.min(0.8, 0.12 + event.amount / 40))
          hitStop(Math.min(0.12, event.amount * 0.005))
          if (event.health > 0 && fight.fighters[side].raised === null) pose(side, 'hit', 0.35)
        }
        break
      case 'heal':
      case 'drain':
      case 'focus':
        vfx.cue(event.type, mage)
        sound.cue(event.type)
        break
      case 'status':
        vfx.cue(event.status, mage)
        sound.cue(event.status)
        break
    }
    hud.play(event, onScreen(mage.chest, 0.2, chests[side]))
  }

  return {
    /** Every tick, with what that tick brought. */
    show(fight: Fight, events: FightEvent[]): void {
      for (const event of events) show(event, fight)
    },

    /** Every frame, after the ticks. drawing: how far along the player's own rune is, 0-1. lead: see Hud. */
    update(fight: Fight, drawing: number, lead = 0): void {
      fight.fighters.forEach((f, i) => {
        const side = i as Side
        if (busy[side] > 0 && (busy[side] -= clock.dt) <= 0 && f.raised === null && !f.casting && f.health > 0) mages[side].pose('idle')
        // The rival's hand only says that something is being drawn, never what or how far along.
        const wanted = f.casting || !f.drawing ? 0 : side === 0 ? Math.max(0.15, drawing) : 0.6
        gathered[side] = wanted ? gathered[side] + (wanted - gathered[side]) * damp(8) : 0
        if (!f.casting) charges[side].gather(gathered[side])
        vfx.afflict(mages[side], { burning: f.burn.left > 0, jinxed: fight.tick < f.jinxed, focused: f.focus >= FULL })
      })
      sound.charge(fight.fighters[0].casting ? 0.8 : gathered[0] * 0.7)
      heads.forEach((head, side) => onScreen(mages[side].chest, 0.9, head))
      hud.update(fight, heads, lead)
    },

    /** The last blow, in slow motion. */
    async finish(fight: Fight): Promise<void> {
      fight.fighters.forEach((f, side) => { if (f.health === 0) mages[side].pose('defeat') })
      busy.fill(0)
      sound.charge(0)
      clock.scale = 0.25
      await tween(1.1, () => {}, true)
      clock.scale = 1
      this.clear()
    },

    clear(): void {
      for (const id of [...bolts.keys()]) burst(id)
      for (const side of [0, 1] as const) {
        endWard(side, false)
        guards[side].lower()
        charges[side].gather(0)
        gathered[side] = busy[side] = 0
        vfx.afflict(mages[side], { burning: false, jinxed: false, focused: false })
      }
    },
  }
}
