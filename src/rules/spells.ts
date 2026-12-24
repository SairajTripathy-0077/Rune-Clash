export const ELEMENTS = ['fire', 'water', 'earth', 'air'] as const
export type Element = (typeof ELEMENTS)[number]

/** Ward blocks Strike, Strike interrupts Hex, Hex slips through Ward. */
export type SpellType = 'strike' | 'ward' | 'hex'
export type Extra = 'burn' | 'heal' | 'jinx' | 'drain' | 'reflect'

/** weave is always listed in ELEMENTS order. */
export type Spell = { id: string; name: string; weave: Element[]; type: SpellType; power: number; extra: Extra | null }

export const SPELLS: Spell[] = [
  { id: 'fireball', name: 'Fireball', weave: ['fire', 'fire'], type: 'strike', power: 16, extra: 'burn' },
  { id: 'stone-wall', name: 'Stone Wall', weave: ['earth', 'earth'], type: 'ward', power: 16, extra: 'reflect' },
  { id: 'healing-tide', name: 'Healing Tide', weave: ['water', 'water'], type: 'ward', power: 16, extra: 'heal' },
  { id: 'whirlwind', name: 'Whirlwind', weave: ['air', 'air'], type: 'hex', power: 16, extra: 'drain' },
  { id: 'firestorm', name: 'Firestorm', weave: ['fire', 'air'], type: 'strike', power: 24, extra: null },
  { id: 'ice-lance', name: 'Ice Lance', weave: ['water', 'air'], type: 'strike', power: 20, extra: 'jinx' },
  { id: 'sandblast', name: 'Sandblast', weave: ['earth', 'air'], type: 'strike', power: 20, extra: 'drain' },
  { id: 'magma-shell', name: 'Magma Shell', weave: ['fire', 'earth'], type: 'ward', power: 20, extra: 'burn' },
  { id: 'steam-veil', name: 'Steam Veil', weave: ['fire', 'water'], type: 'hex', power: 20, extra: 'burn' },
  { id: 'quagmire', name: 'Quagmire', weave: ['water', 'earth'], type: 'hex', power: 20, extra: 'jinx' },
  { id: 'meteor', name: 'Meteor', weave: ['fire', 'earth', 'air'], type: 'strike', power: 34, extra: null },
  { id: 'thunderhead', name: 'Thunderhead', weave: ['fire', 'water', 'air'], type: 'strike', power: 34, extra: null },
  { id: 'maelstrom', name: 'Maelstrom', weave: ['water', 'earth', 'air'], type: 'hex', power: 34, extra: null },
  { id: 'obsidian-aegis', name: 'Obsidian Aegis', weave: ['fire', 'water', 'earth'], type: 'ward', power: 34, extra: null },
]
