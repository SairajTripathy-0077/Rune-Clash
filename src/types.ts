import type { Friend } from './friend.ts'
import type { Color, Group, Object3D, PerspectiveCamera, Scene, Vector3, WebGPURenderer } from 'three/webgpu'
import type { Fight, FightEvent } from './rules/fight.ts'
import type { Battle } from './rules/ladder.ts'
import type { Tier } from './rules/rune.ts'
import type { Spell } from './rules/spells.ts'
import type { Board, BotDuel, DuelReport, Me, Rated } from './wire.ts'

// World units are metres, y is up. The player (side 0) stands at PLAYER_X facing +x, the rival (side 1) at RIVAL_X facing -x.
export const PLAYER_X = -4
export const RIVAL_X = 4

/**
 * title: slow beauty shot. fight: behind the player's shoulder, the whole duel is played in it, so what flies at the player
 * flies at the camera. victory, defeat: how it ended. book: calm, dark and out of the way, behind the grimoire.
 * talk: close to the rival, who is speaking, with room for a few lines of text at the bottom.
 * last: closing in on the mage who falls, during the slow motion of the last blow. lastPlayer is the same for the player.
 */
export type Shot = 'title' | 'fight' | 'victory' | 'defeat' | 'book' | 'talk' | 'last' | 'lastPlayer'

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
  /** A blow lands: the camera is thrown and the picture punches in for a moment. force 0-1. Calm when reduced motion is preferred. */
  kick(force: number): void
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
  /** Become another mage: a file of public/models. echo: a ghostly version in this colour. */
  wear(id: string, echo?: number | null): Promise<void>
  /** A spell lands on them: a white flash, and thrown back further the harder it was. force 0-1. */
  struck(force: number): void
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
  /** Start showing a duel. names are the player's and the rival's. veiled: the mark over the rival's head only says that something is coming, not what. rival: the look of the other mage; the player always looks like 'player'. */
  open(names: [string, string], veiled?: boolean, rival?: { mage: string; echo: number | null }): void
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

/** What the player has achieved. Kept in the browser, or by the portal. */
export type Progress = {
  /** Ids of the spells learned, in the order they were learned. */
  known: string[]
  /** One to six of them, brought to the next duel. */
  equipped: string[]
  /** How many battles of the story have been won. They are fought in order, so this is also the index of the next one. */
  won: number
  /** Ids of the battles also won on Hard. */
  hard: string[]
  /** All experience ever earned. The level follows from it. */
  xp: number
  /** Points spent, 0 to 10 each: one for every level after the first. */
  points: { health: number; mana: number; guard: number }
  /** Spell id to its level, 2 to 5. Missing: 1. */
  spells: Record<string, number>
  ink: number
  /** Rank in ranked duels, as a number. */
  rating: number
  /** Local days, as 2026-12-31: of the last doubled first win, the last daily gift and the last free upgrade. Empty: never. */
  winDay: string
  giftDay: string
  upgradeDay: string
  /** The mage name others see online: made up once, never typed. */
  name: string
}

export type Next = 'again' | 'ladder'
export type Facts = { seconds: number; parries: number; perfects: number }
export type Mode = 'story' | 'ranked' | 'friend'

/** Everything the result screen tells. */
export type Report = {
  outcome: 'win' | 'lose' | 'draw'
  /** The opponent, as in "You beat ...". */
  name: string
  facts: Facts
  mode: Mode
  earned: { xp: number; ink: number; firstWin: boolean }
  /** All experience before and after, for the bar and the level up. */
  xp: { before: number; after: number }
  rating: { before: number; after: number } | null
  /** Something more to know, under the rank: why the duel didn't count, for instance. */
  note?: string
  /** An ad for double ink: resolves with true once it was watched to the end. A number: seconds until the next offer. null: no offers here. */
  double: (() => Promise<boolean>) | number | null
}

/** What was chosen on the title screen or on the chapter map. */
export type Choice = { battle: Battle; hard: boolean } | 'map' | 'ranked' | 'friend' | 'board' | 'account'

/** A spell the player doesn't own yet, lent for one story battle in the place of one of their own. */
export type Loan = { spell: string; slot: number }
/** What the screen before a battle needs to offer one. It changes in place. */
export type Lending = {
  /** The six for this battle: the player's own, with the borrowed one among them if there is one. */
  readonly six: string[]
  /** The borrowed spell. null: none yet. */
  readonly spell: string | null
  /** Plays the ad. True once it was watched to the end. null: nothing can be offered now. */
  readonly watch: (() => Promise<boolean>) | null
  /** After the ad: opens the book to choose, trace and place the spell. Hide the screen meanwhile. */
  choose(): Promise<void>
  /** The battle is won: the player's own six again. */
  end(): void
}

export interface Screens {
  settings: Settings
  /** True while a dialog is open over a duel. The fight stands still. */
  readonly paused: boolean
  /** Title, grimoire and settings. gift: what fetches the daily gift, and resolves with the ink it gave, 0 if the ad failed. null: none now, but the ads may still be loading. */
  menu(progress: Progress, gift: () => (() => Promise<number>) | null, account: Account): Promise<Choice>
  /**
   * Shows the invitation until the friend is there, and a loading screen with tips while the relay doesn't answer.
   * Resolves with 'back', the code of another duel to join, or '' when they are there.
   */
  lobby(friend: Friend, code: string, invited: boolean, pages: string[]): Promise<string>
  /** Both show their pages and get ready. Resolves with 'back', or '' when the duel begins or the line is over. */
  meet(friend: Friend, progress: Progress): Promise<string>
  /**
   * Looking for a ranked opponent. found aborts when the search is over. Resolves with 'back' when the player gives up, or ''.
   * awake: the server answers, and the seconds begin. Until then it says that the arena is waking.
   */
  search(progress: Progress, seconds: number, found: AbortSignal, awake: Promise<unknown>): Promise<string>
  /** Both ranked opponents, side by side, for a few seconds. bot: it is the computer, and says so. mage: the look they wear. */
  matched(me: Opponent, them: Opponent & { bot: boolean; mage: string }): Promise<void>
  notice(text: string): Promise<void>
  /** Waits for an opponent whose model is still on its way, behind their painting if it takes a moment. Rejects as coming does. */
  arriving(foe: { name: string; mage: string; echo: number | null }, coming: Promise<void>): Promise<void>
  /** The opponents of a story battle introduce themselves, with the special rule if there is one. Resolves with 'back', or '' when the player is ready. */
  versus(battle: Battle, hard: boolean, lending: Lending): Promise<string>
  /** The player fell in a story battle and can get back up, once. price: ink it costs, null when they can't pay. ad: can be had for an ad. failed: the ad they chose didn't finish. */
  fallen(name: string, price: number | null, ad: boolean, failed?: boolean): Promise<'ink' | 'ad' | 'no'>
  result(report: Report): Promise<Next>
  /** Says that a short ad comes before the next duel, until it is over. Nothing here can be pressed. */
  interlude(over: Promise<void>): Promise<void>
  /** shared: the friend plays on, so dialogs don't pause the duel. ranked: leaving counts as a loss, and the dialog says so. */
  inDuel(on: boolean, onLeave: () => void, shared?: boolean, ranked?: boolean): void
}
export type Opponent = { name: string; level: number; rating: number }

/** src/ui/story.ts: the chapter map, the dialogue and the first lesson. */
export interface StoryScreens {
  /** All chapters and battles. Resolves with null for back. Battles already won can be fought again, on Hard once the story is over. */
  map(progress: Progress): Promise<{ battle: Battle; hard: boolean } | null>
  /** Line by line. speaking is called with each speaker before their line shows. Resolves at the end or when skipped. */
  talk(lines: Line[], speaking: (who: string) => void): Promise<void>
  /** Prompts over the first duel. It never decides anything: it watches the fight and says what to try next. */
  lesson(): { see(fight: Fight, events: FightEvent[]): void; end(): void }
}
/** who: 'you', the id of a mage, 'echo', or '' for the narrator. */
export type Line = { who: string; text: string }

/** Where the game is published. On its own site only the storage does something. */
export interface Portal {
  /** Before anything else is loaded. Never fails and never takes long. */
  open(): Promise<void>
  /** Where progress and settings are kept. Can throw, like localStorage. */
  store: Pick<Storage, 'getItem' | 'setItem'>
  /** The player's name there. null: they have none, or are a guest. */
  readonly name: string | null
  /** A player may sign in with a name and password here. A portal with accounts of its own wants those used. */
  readonly passwords: boolean
  /** A fresh token of the player signed in at the portal. null: nobody is. Rejects when the portal can't say. */
  token(): Promise<string | null>
  /** The code of the duel they were invited to, from the portal's own link. */
  readonly invited: string | null
  /** The portal's own link to a duel. null: use the address of the page. */
  invite(code: string): string | null
  /** Rewarded ads can be offered. */
  readonly ads: boolean
  /** Plays a rewarded ad, with the game silent and still. True only when it was watched to the end. Call it from a click. */
  reward(): Promise<boolean>
  /** An ad nobody asked for may come now: the page has been open for a while, and so long ago was the last ad of any kind. */
  readonly pauseDue: boolean
  /** Plays such an ad. Only for the time between two duels with a friend. Resolves when the game can go on, also when no ad came. Never rejects. */
  pause(): Promise<void>
  /** A duel begins or resumes, or it ends or pauses. */
  playing(on: boolean): void
  /** The portal wants silence: during an ad, or because of its own setting. */
  readonly muted: boolean
  /** Called when muted changes. */
  changed(): void
}

/** src/account.ts: the player's account on the server. The game plays on without it. What the player presses can throw: an Error with a sentence for them. */
export interface Account {
  /** null: no account yet, or the server hasn't answered. */
  readonly me: Me | null
  /** Once, after portal.open(). Signs back in, in the background, and from then on keeps the server's save and progress the same. progress is changed in place. */
  open(progress: Progress): void
  /** Called when me has changed, or progress was replaced by a newer save. */
  changed(): void
  /** true once the server answers with accounts, false after that many seconds. */
  reach(seconds: number): Promise<boolean>
  /** The guest gets a name and a password. Resolves with the recovery code, to be shown once. */
  signUp(name: string, password: string): Promise<string>
  /** What was played here as a guest is replaced by the account's own save. */
  logIn(name: string, password: string): Promise<void>
  /** A new password. Resolves with a new recovery code, to be shown once. */
  recover(name: string, code: string, password: string): Promise<string>
  /** This browser starts over as a new player. */
  logOut(): Promise<void>
  /** Everything on the server is deleted for good. password: null for a guest. */
  remove(password: string | null): Promise<void>
  board(): Promise<Board>
  /** For the statistics. Kept until the server has it. */
  report(duel: Omit<DuelReport, 'key' | 'at'>): void
  /** To stand in the ranked line, with everything saved first. null: the server can't be reached. Throws when banned, or when the page is too old. */
  ticket(): Promise<string | null>
  /** Nobody came: a bot that counts. null: the server can't be reached. */
  bot(): Promise<BotDuel | null>
  /** Sends the moves of a duel with a bot, [] to give up. Kept and sent again later when the server can't be reached: null then. */
  finish(id: number, moves: number[]): Promise<Rated | null>
  /** The server has told over the duel's own line how it went. */
  rated(result: Rated): void
  /** Something may have changed on the server that nobody told us: the rating, after a duel that was left. */
  refresh(): void
}

/** src/ui/account.ts. Both resolve when the player goes back. */
export interface AccountScreens {
  board(): Promise<void>
  account(): Promise<void>
}

export interface GrimoireBook {
  /**
   * Read the book, practise runes, choose the spells for the next duel, spend points and ink. Saves by itself.
   * free: today's free upgrade waits. It plays the ad and notes the day, and resolves with true: then the book raises the spell.
   */
  browse(progress: Progress, free: (() => Promise<boolean>) | null): Promise<void>
  /** After a win: take one of these torn pages. It is learned by drawing its rune, then bound into the book. */
  learn(progress: Progress, offered: Spell[]): Promise<void>
  /** Choose one of these to borrow, trace it, and say which of the equipped spells it stands in for. Changes and saves nothing. */
  borrow(progress: Progress, offered: Spell[]): Promise<Loan>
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
