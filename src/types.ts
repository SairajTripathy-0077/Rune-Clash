import type { Friend } from './friend.ts'
import type { Color, Group, Object3D, PerspectiveCamera, Scene, Vector3, WebGPURenderer } from 'three/webgpu'
import type { Fight, FightEvent } from './rules/fight.ts'
import type { Rival } from './rules/ladder.ts'
import type { Tier } from './rules/rune.ts'
import type { Spell } from './rules/spells.ts'

// World units are metres, y is up. The player (side 0) stands at PLAYER_X facing +x, the rival (side 1) at RIVAL_X facing -x.
export const PLAYER_X = -4
export const RIVAL_X = 4

/**
 * title: slow beauty shot. fight: behind the player's shoulder, the whole duel is played in it, so what flies at the player
 * flies at the camera. victory, defeat: how it ended. book: calm, dark and out of the way, behind the grimoire.
 */
export type Shot = 'title' | 'fight' | 'victory' | 'defeat' | 'book'

/** auto starts from what the device looks like and then follows the measured frame rate. */
export type Quality = 'auto' | 'low' | 'medium' | 'high'

export interface Stage {
  scene: Scene
  camera: PerspectiveCamera
  renderer: WebGPURenderer
  /** Glide to a framing. */
  shot(name: Shot): void
  /** Add trauma, 0-1. Does nothing when the player prefers reduced motion. */
  shake(trauma: number): void
  /**
   * Light the scene from a spell. Call it every frame while the spell shines: the strongest call of the frame wins,
   * and the light fades by itself once the calls stop. The runes in the floor glow along. Intensity is 0-30.
   */
  lightUp(at: Vector3, color: Color, intensity: number): void
  quality(level: Quality): void
  /** Advance the camera and scenery, then draw one frame. */
  render(): void
  /** Prepare everything now in the scene behind the loading screen, so that nothing stutters when it first appears. */
  warm(): Promise<void>
  stats(): { drawCalls: number; triangles: number; pixelRatio: number; backend: 'webgpu' | 'webgl2'; quality: string }
}

export type Pose = 'idle' | 'cast' | 'strike' | 'ward' | 'hit' | 'defeat'

export interface Mage {
  /** Origin at the feet, facing local +z. */
  root: Group
  /** Where spells gather, in front of the raised hand. Follows the animation. */
  hand: Object3D
  /** Where spells land. */
  chest: Object3D
  /** hit plays once and returns to idle by itself. The other poses hold until changed. */
  pose(name: Pose): void
  /** Become another mage: a file of public/models. */
  wear(id: string): Promise<void>
  update(): void
}

// ---- spell effects ----
// The rules decide when things happen. Effects show it, in scene time (clock.dt), and never decide anything.

/** Magic gathering in a mage's hand, with a magic circle. One per mage, always there, hidden until used. */
export interface Charge {
  /** 0-1: the rune is being drawn. Pale and veiled: the rival must not learn what is coming. 0 lets it fade. */
  gather(amount: number): void
  /** The rune is finished: the circle shows its elements and its glyph, and swells for these seconds until the spell leaves. */
  windup(spell: Spell, seconds: number, surged: boolean): void
  /** The spell leaves the hand: the circle flares and unravels. */
  release(): void
  /** Knocked out of the hand, or dropped to raise the guard. It breaks apart. */
  fail(): void
}

/** A strike or hex on its way. */
export interface Bolt {
  /** Moves with it. */
  object: Object3D
  /** It hits, or breaks in the air. The burst plays by itself, and the bolt is over. */
  burst(): void
  /** It was thrown back: it flips over and flies to a new target, arriving in this many seconds. */
  turn(to: Object3D, seconds: number): void
}

/** The guard every mage can hold: a floating shield of light. */
export interface Guard {
  raise(): void
  lower(): void
  /** It stops a strike and shudders. left is how much strength remains, 0-1: it cracks as it weakens. */
  struck(left: number): void
  /** The perfect block. The most satisfying moment in the game. */
  parry(): void
  shatter(): void
}

/** A ward spell standing in front of its caster. */
export interface Ward {
  /** It stops a strike and holds. */
  struck(): void
  /** broken: it shatters. Otherwise it sinks away gently. */
  end(broken: boolean): void
}

export type Cue = 'heal' | 'burn' | 'jinx' | 'drain' | 'crumble' | 'focus'

export interface Vfx {
  charge(mage: Mage): Charge
  guard(mage: Mage): Guard
  /**
   * Send a strike or hex. It arrives at the target after exactly these seconds and waits there until burst() or turn().
   * Up to ten can be in the air at once, three of one kind from one mage. When there is no room, the oldest bursts.
   */
  launch(from: Object3D, spell: Spell, to: Object3D, tier: Tier, seconds: number): Bolt
  ward(caster: Mage, spell: Spell, tier: Tier): Ward
  /** One-shot moment on a mage. */
  cue(kind: Cue, mage: Mage): void
  /** What lingers on a mage. Cheap to call every frame with the same values. */
  afflict(mage: Mage, status: { burning: boolean; jinxed: boolean; focused: boolean }): void
  update(): void
}

// ---- interface ----

export type ScreenPoint = { x: number; y: number }

export interface Hud {
  /** Start showing a duel. names are the player's and the rival's. */
  open(names: [string, string]): void
  close(): void
  /**
   * Called every frame. Everything on screen follows from the fight itself: health, mana, guard, focus, both books and which
   * pages are resting, what each mage is winding up, and what is about to land. heads: above each mage, in CSS pixels.
   * It must cost almost nothing when nothing changed. lead: how many ticks late the guard answers, so that the ring for
   * blocking can close that much sooner.
   */
  update(fight: Fight, heads: [ScreenPoint, ScreenPoint], lead: number): void
  /** A single moment: numbers, words, flashes. at is where the mage it happens to is on screen. */
  play(event: FightEvent, at: ScreenPoint): void
  /** A big word in the middle: 3, 2, 1, Duel! */
  shout(word: string): void
  /** The friend's game has gone quiet, and the duel can't go on without it. */
  stalled(on: boolean): void
}

export interface DrawingEvents {
  /** A finished rune that matches a page. accuracy is null when it was cast without drawing. */
  rune(page: number, tier: Tier, accuracy: number | null): void
  /** A finished stroke that matches nothing. */
  slip(): void
}

/** The player's hands: runes drawn anywhere on the screen, the guard, and the keyboard. */
export interface Hands {
  open(book: Spell[], on: DrawingEvents): void
  close(): void
  /** Read every tick. */
  readonly guard: boolean
  /** A stroke is being drawn. 0-1, how far along it seems; 0 when not drawing. */
  readonly drawing: number
}

export type Settings = {
  volume: number
  music: number
  quality: Quality
  /** 1 is full speed. Slower for anyone who needs more time to read and react. */
  pace: 1 | 0.8 | 0.6
  /** Draws with the left hand, so the guard button for touch goes on the right. */
  lefty: boolean
}

/** What the player has achieved. Kept in the browser. */
export type Progress = {
  /** Ids of the spells learned, in the order they were learned. */
  known: string[]
  /** One to six of them, brought to the next duel. */
  equipped: string[]
  /** How many rivals of the ladder have been beaten. */
  beaten: number
}

export type Next = 'again' | 'ladder'
export type Facts = { seconds: number; parries: number; perfects: number }

export interface Screens {
  settings: Settings
  /** True while a dialog is open over a duel. The fight stands still. */
  readonly paused: boolean
  /** Title, ladder, grimoire and settings. Resolves with the rival to fight. */
  menu(progress: Progress): Promise<Rival | 'friend'>
  /**
   * Shows the invitation until the friend is there, and a loading screen with tips while the relay doesn't answer.
   * Resolves with 'back', the code of another duel to join, or '' when they are there.
   */
  lobby(friend: Friend, code: string, invited: boolean, pages: string[]): Promise<string>
  /** Both show their pages and get ready. Resolves with 'back', or '' when the duel begins or the line is over. */
  meet(friend: Friend, progress: Progress): Promise<string>
  notice(text: string): Promise<void>
  /** The rival introduces themselves. Resolves when the player is ready. */
  versus(rival: Rival): Promise<void>
  result(outcome: 'win' | 'lose' | 'draw', name: string, facts: Facts, withFriend: boolean): Promise<Next>
  /** shared: the friend plays on, so dialogs don't pause the duel. */
  inDuel(on: boolean, onLeave: () => void, shared?: boolean): void
}

export interface GrimoireBook {
  /** Read the book, practise runes and choose the pages for the next duel. Saves by itself. */
  browse(progress: Progress): Promise<void>
  /** After a win: take one of these torn pages. It is learned by drawing its rune, then bound into the book. */
  learn(progress: Progress, offered: Spell[]): Promise<void>
}

// ---- scenery and sound ----

export interface Arena {
  root: Group
  /** 0-1 glow of the runes carved in the floor. */
  glow(amount: number, color?: Color): void
  update(): void
}

export interface Sound {
  /** Call from a click or key press: browsers keep audio locked until then. */
  unlock(): void
  /** A low hum that swells with the charge. 0 stops it. */
  charge(amount: number): void
  verdict(tier: Tier): void
  /** A stroke that matched nothing. */
  slip(): void
  /** The rival's rune is finished: a short warning that tells strike, ward and hex apart by ear. */
  warn(spell: Spell): void
  /** A spell leaves the hand, or a ward goes up. Each element has its own voice. */
  launch(spell: Spell, tier: Tier): void
  /** A strike lands, or a hex takes hold. */
  impact(spell: Spell, tier: Tier): void
  /** Two strikes collide in the air. */
  clash(): void
  guard(up: boolean): void
  /** A strike stopped by a guard or ward. */
  blocked(broken: boolean): void
  /** The perfect block: bright, metallic, instantly rewarding. rally: how often this strike has been thrown back before. */
  parry(rally: number): void
  /** A mage loses health. */
  hurt(amount: number): void
  cue(kind: Cue): void
  press(): void
  /** 3, 2, 1, and 0 for Duel! */
  count(left: number): void
  outcome(result: 'win' | 'lose' | 'draw'): void
  /** A page is bound into the grimoire. */
  learned(): void
  /** Background music. tense: someone is low on health. null fades it out. */
  music(mood: 'title' | 'duel' | 'tense' | null): void
  volume(effects: number, music: number): void
}
