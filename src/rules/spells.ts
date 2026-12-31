export const ELEMENTS = ['fire', 'water', 'earth', 'air'] as const
export type Element = (typeof ELEMENTS)[number]

/** Guard stops Strikes, Strikes interrupt Hexes, Hexes slip past guards and wards. */
export type SpellType = 'strike' | 'ward' | 'hex'
/** quick: a short rune for pressure and interrupting. grand: slow, breaks a held guard, and can be interrupted. */
export type Weight = 'quick' | 'normal' | 'grand'
export type Extra = 'burn' | 'heal' | 'jinx' | 'drain' | 'reflect' | 'seal'
/** Strikes in the air collide when they meet. Spells from the sky or along the floor don't. */
export type Lane = 'air' | 'sky' | 'floor' | 'self'

export type Spell = {
  id: string
  name: string
  weave: Element[]
  type: SpellType
  weight: Weight
  power: number
  extra: Extra | null
  mana: number
  /** Ticks the finished rune hangs in the air before the spell leaves. This is what a rival reads. */
  windup: number
  /** Ticks from leaving the hand to landing. For wards: how long they stand. */
  flight: number
  /** Ticks before the same page can be cast again. */
  rest: number
  lane: Lane
  /** How many missiles it throws. */
  count: number
  text: string
}

/** The fight advances in ticks, 60 a second. */
export const RATE = 60

const spell = (
  name: string, weave: Element[], type: SpellType, weight: Weight,
  power: number, mana: number, [windup, flight, rest]: [number, number, number],
  extra: Extra | null, text: string, lane: Lane = type === 'strike' ? 'air' : type === 'hex' ? 'floor' : 'self', count = 1,
): Spell => ({
  id: name.toLowerCase().replaceAll(' ', '-'), name, weave, type, weight, power, extra, mana,
  windup: Math.round(windup * RATE), flight: Math.round(flight * RATE), rest: Math.round(rest * RATE), lane, count, text,
})

/** Times are in seconds here: windup, flight, rest. */
export const SPELLS: Spell[] = [
  spell('Ember', ['fire'], 'strike', 'quick', 5, 9, [0.25, 0.6, 1], null, 'A quick spark. Good for breaking a curse.'),
  spell('Frost Shard', ['water'], 'strike', 'quick', 4, 11, [0.2, 0.45, 1], null, 'The fastest attack of all.'),
  spell('Stone Shot', ['earth'], 'strike', 'quick', 7, 12, [0.35, 0.75, 1.4], null, 'Slower and heavier than an ember.'),
  spell('Gust Blade', ['air'], 'strike', 'quick', 4, 10, [0.25, 0.55, 1.4], 'drain', 'Cuts away a little mana.'),

  spell('Fireball', ['fire', 'fire'], 'strike', 'normal', 11, 20, [0.5, 0.8, 2.5], 'burn', 'Sets the target alight.'),
  spell('Ice Lance', ['water', 'air'], 'strike', 'normal', 11, 21, [0.65, 0.5, 3], 'jinx', 'Slow to form, then very fast. Weakens the target.'),
  spell('Sandblast', ['earth', 'air'], 'strike', 'normal', 10, 18, [0.5, 0.8, 3], 'drain', 'Scours away mana.'),
  spell('Ember Volley', ['fire'], 'strike', 'normal', 5, 22, [0.5, 0.7, 3.5], null, 'Three sparks in a row, each one to be blocked.', 'air', 3),
  spell('Wisp', ['fire', 'water'], 'strike', 'normal', 13, 20, [0.5, 2.6, 4], null, 'Drifts slowly. Send something fast to land with it.'),
  spell('Firestorm', ['fire', 'air'], 'strike', 'normal', 15, 25, [0.7, 0.95, 4], null, 'Raw power, plainly announced.'),

  spell('Stone Wall', ['earth', 'earth'], 'ward', 'normal', 12, 16, [0.2, 4, 4], 'reflect', 'Throws the first attack back.'),
  spell('Healing Tide', ['water', 'water'], 'ward', 'normal', 7, 26, [0.35, 4, 7], 'heal', 'Heals you, and shields a little.'),
  spell('Magma Shell', ['fire', 'earth'], 'ward', 'normal', 15, 22, [0.25, 4.5, 5], 'burn', 'Whoever attacks it catches fire.'),
  spell('Obsidian Aegis', ['fire', 'water', 'earth'], 'ward', 'grand', 32, 38, [0.6, 6, 10], 'seal', 'The only shield that also stops curses.'),

  spell('Whirlwind', ['air', 'air'], 'hex', 'normal', 9, 22, [1.4, 0.8, 4], 'drain', 'Goes through blocks and carries off mana.'),
  spell('Steam Veil', ['fire', 'water'], 'hex', 'normal', 8, 22, [1.4, 0.85, 4], 'burn', 'Goes through blocks and scalds.'),
  spell('Quagmire', ['water', 'earth'], 'hex', 'normal', 9, 22, [1.4, 0.9, 4], 'jinx', 'Goes through blocks and weakens.'),

  spell('Meteor', ['fire', 'earth', 'air'], 'strike', 'grand', 28, 45, [1.5, 1, 8], 'burn', 'Falls from the sky. Breaks a held block.', 'sky'),
  spell('Thunderhead', ['fire', 'water', 'air'], 'strike', 'grand', 30, 45, [1.5, 0.6, 8], 'jinx', 'A long build, then no time at all. Breaks a held block.', 'sky'),
  spell('Maelstrom', ['water', 'earth', 'air'], 'hex', 'grand', 20, 45, [1.6, 1.1, 9], 'drain', 'A whirlpool that swallows block and mage alike.'),
]

const BY_ID = new Map(SPELLS.map((s) => [s.id, s]))

export function spellOf(id: string): Spell {
  const found = BY_ID.get(id)
  if (!found) throw new Error(`Unknown spell ${id}`)
  return found
}
