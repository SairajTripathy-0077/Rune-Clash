// The rivals, in the order they are fought.
import { EVEN, type Style } from './rival.ts'

export type Rival = {
  id: string
  name: string
  /** One line of character. */
  line: string
  book: string[]
  style: Style
  /** Spell ids of the torn pages offered after beating them. */
  pages: string[]
}

export const STARTERS = ['ember', 'frost-shard', 'fireball', 'ice-lance', 'magma-shell', 'steam-veil']

export const RIVALS: Rival[] = [
  {
    id: 'pip', name: 'Pip Tallow', line: 'First week at the academy. Has already set fire to his notes.',
    book: ['ember', 'stone-shot', 'fireball', 'firestorm', 'stone-wall'],
    style: { ...EVEN, react: 31, draw: 155, pause: 58, fizzle: 0.37, perfect: 0, guard: 0.2, parry: 0, slop: 18, jumpy: 0.1, interrupt: 0, feint: 0, patience: 0.9, grand: 0 },
    pages: ['stone-shot', 'firestorm', 'stone-wall'],
  },
  {
    id: 'marrow', name: 'Sister Marrow', line: 'She will outlast you, and she would like you to know it.',
    book: ['sandblast', 'fireball', 'stone-wall', 'magma-shell', 'healing-tide'],
    style: { ...EVEN, react: 29, draw: 172, pause: 50, fizzle: 0.31, perfect: 0.06, guard: 0.75, parry: 0.1, slop: 16, jumpy: 0.6, interrupt: 0.1, feint: 0, ward: 2 },
    pages: ['healing-tide', 'sandblast', 'stone-wall'],
  },
  {
    id: 'quill', name: 'Quill Hastings', line: 'Never finished a sentence, a meal or a grand spell.',
    book: ['ember', 'frost-shard', 'gust-blade', 'stone-shot', 'ember-volley'],
    style: { ...EVEN, react: 23, draw: 126, pause: 18, fizzle: 0.33, perfect: 0.06, guard: 0.1, parry: 0.1, slop: 14, jumpy: 0, interrupt: 0.6, feint: 0, patience: 0.4 },
    pages: ['gust-blade', 'ember-volley', 'stone-shot'],
  },
  {
    id: 'ondine', name: 'Ondine Vell', line: 'Lost her voice to a hex. Has never been so persuasive.',
    book: ['frost-shard', 'whirlwind', 'steam-veil', 'quagmire', 'magma-shell', 'maelstrom'],
    style: { ...EVEN, react: 21, draw: 120, pause: 24, fizzle: 0.2, perfect: 0.13, guard: 0.45, parry: 0.2, slop: 11, jumpy: 0.2, interrupt: 0.4, hex: 3 },
    pages: ['whirlwind', 'quagmire', 'maelstrom'],
  },
  {
    id: 'corvane', name: 'Lord Corvane', line: 'Returns everything he is given, with interest.',
    book: ['ember', 'ice-lance', 'sandblast', 'stone-wall', 'healing-tide', 'obsidian-aegis'],
    style: { ...EVEN, react: 21, draw: 170, pause: 52, fizzle: 0.18, perfect: 0.13, guard: 0.15, parry: 0.75, slop: 10, jumpy: 0, interrupt: 0.5, ward: 1.5 },
    pages: ['obsidian-aegis', 'sandblast', 'healing-tide'],
  },
  {
    id: 'bramm', name: 'Bramm the Late', line: 'Takes his time. Then he takes the roof off.',
    book: ['stone-shot', 'firestorm', 'obsidian-aegis', 'meteor', 'thunderhead', 'maelstrom'],
    style: { ...EVEN, react: 18, draw: 92, pause: 18, fizzle: 0.1, perfect: 0.26, guard: 0.5, parry: 0.3, slop: 9, interrupt: 0.4, patience: 0.95, grand: 4 },
    pages: ['meteor', 'thunderhead', 'firestorm'],
  },
  {
    id: 'isaura', name: 'Isaura Nine', line: 'Burned eight apprentices. Asks politely after the ninth.',
    book: ['ember', 'ember-volley', 'wisp', 'magma-shell', 'meteor', 'thunderhead'],
    style: { ...EVEN, react: 17, draw: 100, pause: 10, fizzle: 0.1, perfect: 0.3, guard: 0.2, parry: 0.15, slop: 9, interrupt: 0.8, feint: 0.1, ward: 0.5 },
    pages: ['wisp', 'meteor', 'thunderhead'],
  },
  {
    id: 'vesper', name: 'Archmage Vesper', line: 'Taught all the others. Regrets most of it.',
    book: ['frost-shard', 'ice-lance', 'stone-wall', 'whirlwind', 'quagmire', 'maelstrom'],
    style: { ...EVEN, react: 15, draw: 102, pause: 8, fizzle: 0.06, perfect: 0.36, guard: 0.3, parry: 0.6, slop: 7, jumpy: 0, interrupt: 0.9, feint: 0.3 },
    pages: ['whirlwind', 'quagmire', 'maelstrom'],
  },
]
