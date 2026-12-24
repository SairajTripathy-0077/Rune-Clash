import type { Color, Group, Object3D, PerspectiveCamera, Scene, Vector3, WebGPURenderer } from 'three/webgpu'
import type { Difficulty } from './rules/ai.ts'
import type { Cast, DuelEvent, DuelState, Outcome } from './rules/duel.ts'
import type { Point, Tier } from './rules/rune.ts'
import type { Element, Spell } from './rules/spells.ts'

// World units are metres, y is up. The player (side 0) stands at PLAYER_X facing +x, the rival (side 1) at RIVAL_X facing -x.
export const PLAYER_X = -4
export const RIVAL_X = 4

/**
 * title: slow beauty shot. wide: both mages, resting. cast: behind the player's shoulder. clash: side on, the space between
 * them, for spells colliding. impact: close on the rival. hurt: close on the player. victory: low hero shot of the player.
 * defeat: the rival standing over the fallen player.
 */
export type Shot = 'title' | 'wide' | 'cast' | 'clash' | 'impact' | 'hurt' | 'victory' | 'defeat'

export interface Stage {
  scene: Scene
  camera: PerspectiveCamera
  renderer: WebGPURenderer
  /** Glide to a framing. */
  shot(name: Shot): void
  /** Keep a moving object in frame during its flight. null returns to the current shot. */
  track(target: Object3D | null): void
  /** Add trauma, 0-1. Does nothing when the player prefers reduced motion. */
  shake(trauma: number): void
  /**
   * Light the scene from a spell. Call it every frame while the spell shines: the strongest call of the frame wins,
   * and the light fades by itself once the calls stop. The runes in the floor glow along. Intensity is 0-30.
   */
  lightUp(at: Vector3, color: Color, intensity: number): void
  /** Advance the camera and scenery, then draw one frame. */
  render(): void
  stats(): { drawCalls: number; triangles: number; pixelRatio: number; backend: 'webgpu' | 'webgl2' }
}

export type Pose = 'idle' | 'cast' | 'strike' | 'ward' | 'hit' | 'defeat'

export type MagePalette = { coat: number; trim: number; accent: number; glow: number }

export interface Mage {
  /** Origin at the feet, facing local +z. */
  root: Group
  /** Where spells gather, in front of the raised hand. Follows the animation. */
  hand: Object3D
  /** Where spells land. */
  chest: Object3D
  /** hit plays once and returns to idle by itself. The other poses hold until changed. */
  pose(name: Pose): void
  update(): void
}

// ---- spell effects ----

/** Magic gathering in a mage's hand. Both mages can hold one at the same time. */
export interface Charge {
  /** 0-1. Called as each rune stroke is finished, so the magic grows. */
  grow(amount: number): void
  /** Change to the colours of these elements. The rival's charge stays veiled until this is called. */
  reveal(weave: Element[]): void
  /** Fade out without launching: cancelled, out of time, or a hex interrupted by a strike. */
  cancel(): void
}

/** A raised ward. */
export interface Ward {
  /** Point on its surface facing the opponent, where strikes land. */
  face: Object3D
  /** A strike lands on it. broken: the strike was stronger, so the ward shatters. */
  struck(broken: boolean): void
  /** A hex slips through it, untouched. */
  slipped(): void
  /** Lower it gently. Safe to call after it broke. */
  drop(): void
}

export type Cue = 'heal' | 'burn' | 'jinx' | 'drain' | 'crumble'

export interface Vfx {
  /** null means veiled: the opponent must not learn the elements. */
  charge(at: Object3D, weave: Element[] | null): Charge
  /**
   * Send a strike. From a charge it launches from the hand; from an object it flies on from there, after winning a collision
   * or bouncing off a ward. Resolves at contact; the burst plays on by itself. Two can fly at once.
   */
  strike(from: Charge | Object3D, spell: Spell, to: Object3D, tier: Tier): Promise<void>
  /** Raise a ward around its caster. */
  ward(from: Charge, spell: Spell, caster: Mage, tier: Tier): Ward
  /** Send a hex creeping to its victim. Resolves when it takes hold. */
  hex(from: Charge, spell: Spell, victim: Mage, tier: Tier): Promise<void>
  /** One-shot moment on a mage: being healed, set alight, jinxed, drained of an element, or hurt by the crumbling ruin. */
  cue(kind: Cue, mage: Mage, element?: Element): void
  /** What lingers on a mage between turns. */
  afflict(mage: Mage, status: { burning: boolean; jinxed: boolean }): void
  update(): void
}

// ---- interface ----

/** Time left this turn, in seconds. The game counts it down; the interface only reads it. */
export type Countdown = { left: number; total: number }

export type RuneResult =
  | { kind: 'drawn'; strokes: Point[][] }
  | { kind: 'steady' }
  /** Back to choosing elements. */
  | { kind: 'cancelled' }
  | { kind: 'timeout' }

export type ScreenPoint = { x: number; y: number }

export interface Hud {
  /** Show both mages as they are now: health, ready and spent elements, statuses, turn number. null hides it all. */
  show(state: DuelState | null): void
  /** Show the turn's time running out. null hides it. */
  countdown(time: Countdown | null): void
  /** How well the player's rune was drawn. */
  verdict(tier: Tier, accuracy: number | null): void
  /** Both spells announced face to face, for about 1.3 s. */
  reveal(casts: [Cast, Cast]): void
  /** Show one event as it happens: numbers, bars, icons. at is where the mage it happens to is on screen, in CSS pixels. */
  play(event: DuelEvent, at: ScreenPoint): void
  /** One short line telling the player what is going on. Empty clears it. */
  say(text: string): void
}

export type Settings = { volume: number; music: number; timer: boolean }

export interface Screens {
  /** Remembered between visits. */
  settings: Settings
  /** True while a dialog such as settings or how to play is open over a duel. The turn timer waits. */
  readonly paused: boolean
  /** The title screen. Resolves with the chosen opponent. */
  title(): Promise<Difficulty>
  /** The end of a duel, from the player's side. */
  result(outcome: Exclude<Outcome, null>, turns: number): Promise<'rematch' | 'title'>
  /** Show the small in-duel menu button. */
  inDuel(on: boolean, onLeave: () => void): void
}

// ---- scenery and sound ----

export interface Arena {
  root: Group
  /** 0-1 glow of the runes carved in the floor. */
  glow(amount: number, color?: Color): void
  update(): void
}

export interface Circle {
  /** Centred on the origin, facing local +z. */
  root: Group
  /** 0-1. Draws itself on as it rises and unravels as it falls. */
  open(amount: number): void
  update(): void
}

export interface Sound {
  /** Call from a click or key press: browsers keep audio locked until then. */
  unlock(): void
  /** A low hum that swells with the charge. 0 stops it. */
  charge(amount: number): void
  stroke(index: number, accuracy: number): void
  verdict(tier: Tier): void
  /** A spell leaves the hand, or a ward goes up. Each element has its own voice. */
  launch(spell: Spell, tier: Tier): void
  /** A strike lands, or a hex takes hold. */
  impact(spell: Spell, tier: Tier): void
  /** A strike hits a ward. */
  blocked(broken: boolean): void
  /** A mage loses health. */
  hurt(amount: number): void
  cue(kind: Cue): void
  /** An element is picked (0-3), or put back (-1). */
  pick(index: number): void
  /** Each of the last five seconds of a turn. */
  tick(secondsLeft: number): void
  press(): void
  outcome(result: 'win' | 'lose' | 'draw'): void
  /** Background music. tense: someone is low on health. null fades it out. */
  music(mood: 'title' | 'duel' | 'tense' | null): void
  volume(effects: number, music: number): void
}
