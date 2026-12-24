import type { Color, Group, Object3D, PerspectiveCamera, PointLight, Scene, WebGPURenderer } from 'three/webgpu'
import type { Point, Tier } from './rules/rune.ts'

// World units are metres, y is up. The player stands at PLAYER_X facing +x, the rival at RIVAL_X facing -x.
export const PLAYER_X = -4
export const RIVAL_X = 4

/** wide: resting view of both mages. cast: behind the player's shoulder. impact: close on the rival. */
export type Shot = 'wide' | 'cast' | 'impact'

export interface Stage {
  scene: Scene
  camera: PerspectiveCamera
  renderer: WebGPURenderer
  /** The one moving light. Effects set its position, colour and intensity; it rests at intensity 0. */
  spellLight: PointLight
  /** Glide to a framing. */
  shot(name: Shot): void
  /** Keep a moving object in frame during its flight. null returns to the current shot. */
  track(target: Object3D | null): void
  /** Add trauma, 0-1. Does nothing when the player prefers reduced motion. */
  shake(trauma: number): void
  /** 0-1, how strongly the runes carved in the floor glow. */
  floorGlow(amount: number, color?: Color): void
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

export interface Charge {
  /** 0-1. Called as each rune stroke is finished, so the gathering magic grows. */
  grow(amount: number): void
  /** Fade out without launching. */
  cancel(): void
}

export interface Vfx {
  /** Magic gathering at a mage's hand while they draw. */
  charge(at: Object3D): Charge
  /** Launch the charged fireball. Resolves at the moment of impact; the explosion plays on by itself. */
  fireball(charge: Charge, to: Object3D, tier: Tier): Promise<void>
  update(): void
}

export type RuneResult = { kind: 'drawn'; strokes: Point[][] } | { kind: 'steady' } | { kind: 'cancelled' }

export interface Hud {
  /** Ask the player to draw each glyph in turn. onStroke fires as each one is accepted. */
  drawRune(glyphs: Point[][], onStroke: (index: number) => void): Promise<RuneResult>
  /** Show or hide the button that starts a cast. */
  offerCast(onCast: (() => void) | null): void
  /** Announce how well the rune was drawn. */
  verdict(tier: Tier, accuracy: number | null): void
}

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
  launch(tier: Tier): void
  impact(tier: Tier): void
  volume(level: number): void
}
