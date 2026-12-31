// The story's battles, in the order they are fought.
import type { Twist } from './fight.ts'
import { EVEN, styleAt, type Style } from './rival.ts'

/** mage: a file of public/models. echo: ghost colour, or null for a living mage. book null: the player's own pages. */
export type Foe = { mage: string; name: string; echo: number | null; book: string[] | null; style: Style; level: number }
export type Kind = 'lesson' | 'echo' | 'trial' | 'rival' | 'finale'
export type Battle = {
  id: string
  chapter: number
  kind: Kind
  /** One line of character. */
  line: string
  /** Two of them: one after the other. */
  foes: Foe[]
  twist: Twist | null
  /** Spell ids of the torn pages offered after winning. Some of them may be known already. */
  pages: string[]
}

export const STARTERS = ['ember', 'frost-shard', 'fireball', 'ice-lance', 'magma-shell', 'steam-veil']

/** On Hard every opponent is this many levels higher. */
export const HARD = 8

/** Ghost light, by chapter. */
const GHOST = [0, 0x9fd0ff, 0x8dffb4, 0xffc46b, 0x5fe8ff, 0xc79bff, 0xf2f5b8, 0xff8a5c, 0x86a8ff, 0xff5f8a]

const foe = (mage: string, name: string, level: number, book: string[] | null, style: Style, echo: number | null = null): Foe => ({ mage, name, echo, book, style, level })
/** A mage of this skill, with habits of their own. */
const plays = (skill: number, habits: Partial<Style> = {}): Style => ({ ...styleAt(skill), ...habits })

export const BATTLES: Battle[] = [
  {
    id: 'prologue', chapter: 0, kind: 'lesson', twist: null, pages: [],
    line: 'Holding back. She calls it good manners.',
    foes: [foe('isaura', 'Isaura Nine', 1, ['ember', 'fireball', 'steam-veil'], plays(0, { draw: 190, pause: 260, fizzle: 0.6, guard: 0.1, jumpy: 0, hex: 0.4 }))],
  },

  // Every strike is quick: hold the guard.
  {
    id: 'pip-1', chapter: 1, kind: 'echo', twist: null, pages: [],
    line: 'Someone left a ghost in the yard. It throws things.',
    foes: [foe('friend', 'The First Echo', 1, ['ember', 'frost-shard', 'stone-shot'], plays(0.56, { guard: 0 }), GHOST[1])],
  },
  // One big strike at a time: throw it back.
  {
    id: 'pip-2', chapter: 1, kind: 'echo', twist: null, pages: [],
    line: 'The same ghost in a borrowed face. It hits harder in this one.',
    foes: [foe('quill', 'The First Echo', 2, ['fireball', 'firestorm', 'magma-shell'], plays(0.1, { guard: 0.4, jumpy: 0.5 }), GHOST[1])],
  },
  {
    id: 'pip-3', chapter: 1, kind: 'trial', twist: 'glass', pages: [],
    line: 'Late for something. Never got to the end of telling you what.',
    foes: [foe('quill', 'Quill Hastings', 2, ['ember', 'gust-blade', 'ember-volley', 'ice-lance'], plays(0.35, { pause: 35, guard: 0.1, parry: 0 }))],
  },
  {
    id: 'pip', chapter: 1, kind: 'rival', twist: null, pages: ['stone-shot', 'firestorm', 'stone-wall'],
    line: 'First week at the academy. Has already set fire to his notes.',
    foes: [foe('pip', 'Pip Tallow', 3, ['ember', 'stone-shot', 'fireball', 'firestorm', 'stone-wall'], {
      ...EVEN, react: 28, draw: 138, pause: 43, fizzle: 0.31, perfect: 0.06, guard: 0.2, parry: 0, slop: 18, jumpy: 0.1, interrupt: 0.1, feint: 0, patience: 0.9, grand: 0,
    })],
  },

  // Hexes slip past the guard: interrupt them.
  {
    id: 'marrow-1', chapter: 2, kind: 'echo', twist: null, pages: [],
    line: 'A patient who never checked out.',
    foes: [foe('pip', 'The Second Echo', 3, ['ember', 'steam-veil', 'whirlwind', 'magma-shell'], plays(0.5, { hex: 4 }), GHOST[2])],
  },
  // Walls that throw strikes back: hex it, or wait them out.
  {
    id: 'marrow-2', chapter: 2, kind: 'echo', twist: null, pages: [],
    line: 'Still doing its rounds. Nobody has had the heart to tell it.',
    foes: [foe('marrow', 'The Second Echo', 4, ['frost-shard', 'sandblast', 'stone-wall', 'healing-tide'], plays(0.5, { ward: 4 }), GHOST[2])],
  },
  {
    id: 'marrow-3', chapter: 2, kind: 'trial', twist: 'thin', pages: ['stone-shot', 'firestorm', 'stone-wall'],
    line: 'There is no mana to spare in here. He has brought sandwiches.',
    foes: [foe('pip', 'Pip Tallow', 4, ['ember', 'stone-shot', 'firestorm', 'stone-wall'], plays(0.35, { patience: 0.9 }))],
  },
  {
    id: 'marrow', chapter: 2, kind: 'rival', twist: null, pages: ['healing-tide', 'sandblast', 'stone-wall'],
    line: 'She will outlast you, and she would like you to know it.',
    foes: [foe('marrow', 'Sister Marrow', 5, ['sandblast', 'fireball', 'stone-wall', 'magma-shell', 'healing-tide'], {
      ...EVEN, react: 25, draw: 149, pause: 36, fizzle: 0.26, perfect: 0.13, guard: 0.75, parry: 0.1, slop: 16, jumpy: 0.6, interrupt: 0.3, feint: 0, ward: 2,
    })],
  },

  // It throws everything back: hexes, and strikes it does not expect.
  {
    id: 'quill-1', chapter: 3, kind: 'echo', twist: null, pages: [],
    line: 'It files whatever you throw at it under R, for Returned.',
    foes: [foe('corvane', 'The Third Echo', 6, ['stone-shot', 'ice-lance', 'fireball'], plays(0.15, { guard: 0, parry: 0.7, slop: 10, jumpy: 0 }), GHOST[3])],
  },
  // Everything it does costs mana, mostly the player's.
  {
    id: 'quill-2', chapter: 3, kind: 'echo', twist: null, pages: [],
    line: 'It talks and talks. None of it ends.',
    foes: [foe('quill', 'The Third Echo', 6, ['gust-blade', 'sandblast', 'whirlwind', 'healing-tide'], plays(0.65, { hex: 2 }), GHOST[3])],
  },
  {
    id: 'quill-3', chapter: 3, kind: 'trial', twist: 'gauntlet', pages: ['stone-shot', 'firestorm', 'stone-wall'],
    line: 'Two voices in the shelves. They take turns, which is polite.',
    foes: [
      foe('ondine', 'The Upper Shelf', 6, ['frost-shard', 'quagmire', 'stone-wall'], plays(0.18, { hex: 2 }), GHOST[3]),
      foe('bramm', 'The Lower Shelf', 7, ['stone-shot', 'firestorm', 'magma-shell'], plays(0.15), GHOST[3]),
    ],
  },
  {
    id: 'quill', chapter: 3, kind: 'rival', twist: null, pages: ['gust-blade', 'ember-volley', 'stone-shot'],
    line: 'Never finished a sentence, a meal or a big spell.',
    foes: [foe('quill', 'Quill Hastings', 7, ['ember', 'frost-shard', 'gust-blade', 'stone-shot', 'ember-volley'], {
      ...EVEN, react: 20, draw: 126, pause: 19, fizzle: 0.2, perfect: 0.2, guard: 0.1, parry: 0.15, slop: 14, jumpy: 0, interrupt: 0.74, feint: 0, patience: 0.4,
    })],
  },

  // A slow wisp with something fast behind it: two beats to block.
  {
    id: 'ondine-1', chapter: 4, kind: 'echo', twist: null, pages: [],
    line: 'It drifts towards you. Then, all at once, it doesn’t drift.',
    foes: [foe('marrow', 'The Fourth Echo', 8, ['ember', 'frost-shard', 'wisp', 'magma-shell'], plays(0.58, { normal: 3 }), GHOST[4])],
  },
  // It weakens first and strikes after, from behind a guard.
  {
    id: 'ondine-2', chapter: 4, kind: 'echo', twist: null, pages: [],
    line: 'Wet footprints, and nobody standing in them.',
    foes: [foe('ondine', 'The Fourth Echo', 9, ['stone-shot', 'ice-lance', 'quagmire', 'healing-tide'], plays(0.62, { guard: 0.8, parry: 0.1, jumpy: 0.6, hex: 2 }), GHOST[4])],
  },
  {
    id: 'ondine-3', chapter: 4, kind: 'trial', twist: 'veiled', pages: ['gust-blade', 'ember-volley', 'stone-shot'],
    line: 'Has asked for silence. That includes the warnings.',
    foes: [foe('marrow', 'Sister Marrow', 9, ['gust-blade', 'stone-shot', 'ember-volley', 'steam-veil', 'healing-tide'], plays(0.48, { guard: 0.6, ward: 1.5 }))],
  },
  {
    id: 'ondine', chapter: 4, kind: 'rival', twist: null, pages: ['whirlwind', 'quagmire', 'maelstrom'],
    line: 'They say a curse took her voice. She has never been so persuasive.',
    foes: [foe('ondine', 'Ondine Vell', 10, ['frost-shard', 'whirlwind', 'steam-veil', 'quagmire', 'magma-shell', 'maelstrom'], {
      ...EVEN, react: 18, draw: 112, pause: 14, fizzle: 0.12, perfect: 0.26, guard: 0.45, parry: 0.2, slop: 11, jumpy: 0.2, interrupt: 0.65, hex: 3,
    })],
  },

  // Grand spells break a held guard: stop them early.
  {
    id: 'corvane-1', chapter: 5, kind: 'echo', twist: null, pages: [],
    line: 'Something in the vault is counting. It is nearly done.',
    foes: [foe('isaura', 'The Fifth Echo', 11, ['ember', 'fireball', 'magma-shell', 'meteor'], plays(0.75, { grand: 3, patience: 0.95 }), GHOST[5])],
  },
  // It hides behind wards: break them or slip past.
  {
    id: 'corvane-2', chapter: 5, kind: 'echo', twist: null, pages: [],
    line: 'It guards an empty shelf. Best not to mention the shelf.',
    foes: [foe('corvane', 'The Fifth Echo', 11, ['ice-lance', 'sandblast', 'stone-wall', 'magma-shell', 'obsidian-aegis'], plays(0.64, { ward: 4 }), GHOST[5])],
  },
  {
    id: 'corvane-3', chapter: 5, kind: 'trial', twist: 'storm', pages: ['gust-blade', 'ember-volley', 'firestorm'],
    line: 'More mana than anyone could need. She needs it.',
    foes: [foe('ondine', 'Ondine Vell', 12, ['gust-blade', 'ember-volley', 'firestorm', 'whirlwind', 'maelstrom'], plays(0.8, { pause: 16, hex: 1.5 }))],
  },
  {
    id: 'corvane', chapter: 5, kind: 'rival', twist: null, pages: ['obsidian-aegis', 'sandblast', 'healing-tide'],
    line: 'Returns everything he is given, with interest.',
    foes: [foe('corvane', 'Lord Corvane', 13, ['ember', 'ice-lance', 'sandblast', 'stone-wall', 'healing-tide', 'obsidian-aegis'], {
      ...EVEN, react: 19, draw: 146, pause: 46, fizzle: 0.14, perfect: 0.21, guard: 0.15, parry: 0.75, slop: 10, jumpy: 0, interrupt: 0.64, ward: 1.5,
    })],
  },

  // It drops half its spells to draw the guard out: wait for the strike itself.
  {
    id: 'bramm-1', chapter: 6, kind: 'echo', twist: null, pages: [],
    line: 'It starts to cast. Then it doesn’t. Then it does.',
    foes: [foe('vesper', 'The Sixth Echo', 13, ['frost-shard', 'fireball', 'ice-lance', 'firestorm'], plays(0.75, { feint: 0.45 }), GHOST[6])],
  },
  // It heals and saves up for one stroke of lightning.
  {
    id: 'bramm-2', chapter: 6, kind: 'echo', twist: null, pages: [],
    line: 'It has waited for years. It can wait for you to blink.',
    foes: [foe('bramm', 'The Sixth Echo', 14, ['stone-shot', 'healing-tide', 'stone-wall', 'thunderhead'], plays(0.87, { grand: 4, ward: 1.5, patience: 0.95 }), GHOST[6])],
  },
  {
    id: 'bramm-3', chapter: 6, kind: 'trial', twist: 'crumbling', pages: ['obsidian-aegis', 'sandblast', 'healing-tide'],
    line: 'Here about a debt. The ceiling is not his department.',
    foes: [foe('corvane', 'Lord Corvane', 15, ['ember', 'sandblast', 'fireball', 'healing-tide', 'obsidian-aegis'], plays(0.6, { parry: 0.6, ward: 2 }))],
  },
  {
    id: 'bramm', chapter: 6, kind: 'rival', twist: null, pages: ['meteor', 'thunderhead', 'firestorm'],
    line: 'Takes his time. Then he takes the roof off.',
    foes: [foe('bramm', 'Bramm the Late', 16, ['stone-shot', 'firestorm', 'obsidian-aegis', 'meteor', 'thunderhead', 'maelstrom'], {
      ...EVEN, react: 17, draw: 87, pause: 14, fizzle: 0.1, perfect: 0.26, guard: 0.5, parry: 0.45, slop: 9, interrupt: 0.6, patience: 0.95, grand: 4,
    })],
  },

  // It never stops striking and never defends: block fast, then answer.
  {
    id: 'isaura-1', chapter: 7, kind: 'echo', twist: null, pages: [],
    line: 'It never learned when to stop. That was the trouble.',
    foes: [foe('pip', 'The Seventh Echo', 16, ['ember', 'stone-shot', 'gust-blade', 'fireball', 'ember-volley'], plays(0.4, { pause: 4, guard: 0, parry: 0.05, patience: 0.3 }), GHOST[7])],
  },
  // Three hexes, one after the other: interrupt or fall.
  {
    id: 'isaura-2', chapter: 7, kind: 'echo', twist: null, pages: [],
    line: 'It still says please. The curses don’t.',
    foes: [foe('isaura', 'The Seventh Echo', 17, ['frost-shard', 'magma-shell', 'whirlwind', 'steam-veil', 'quagmire'], plays(0.85, { hex: 5 }), GHOST[7])],
  },
  {
    id: 'isaura-3', chapter: 7, kind: 'trial', twist: 'gauntlet', pages: ['obsidian-aegis', 'sandblast', 'healing-tide'],
    line: 'They want you to stop. Quill very nearly said why.',
    foes: [
      foe('quill', 'Quill Hastings', 17, ['gust-blade', 'ice-lance', 'sandblast', 'ember-volley'], plays(0.5, { pause: 16, interrupt: 0.6 })),
      foe('bramm', 'Bramm the Late', 17, ['stone-shot', 'healing-tide', 'obsidian-aegis', 'meteor'], plays(0.5, { grand: 4, patience: 0.95 })),
    ],
  },
  {
    id: 'isaura', chapter: 7, kind: 'rival', twist: null, pages: ['wisp', 'meteor', 'thunderhead'],
    line: 'Burned eight apprentices. Asks politely after the ninth.',
    foes: [foe('isaura', 'Isaura Nine', 18, ['ember', 'ember-volley', 'wisp', 'magma-shell', 'meteor', 'thunderhead'], {
      ...EVEN, react: 16, draw: 98, pause: 9, fizzle: 0.1, perfect: 0.33, guard: 0.2, parry: 0.25, slop: 9, interrupt: 0.8, feint: 0.1, ward: 0.5,
    })],
  },

  // The player's first book, in better hands.
  {
    id: 'vesper-1', chapter: 8, kind: 'echo', twist: null, pages: [],
    line: 'The last one before you. It still has the book you started with.',
    foes: [foe('friend', 'The Eighth Echo', 18, STARTERS, plays(0.75), GHOST[8])],
  },
  // A drifting wisp, a feint, and the sky: nothing comes alone.
  {
    id: 'vesper-2', chapter: 8, kind: 'echo', twist: null, pages: [],
    line: 'It has one word left, and it is saving it.',
    foes: [foe('vesper', 'The Eighth Echo', 19, ['gust-blade', 'wisp', 'stone-wall', 'thunderhead', 'maelstrom'], plays(0.88, { grand: 2 }), GHOST[8])],
  },
  {
    id: 'vesper-3', chapter: 8, kind: 'trial', twist: 'crumbling', pages: ['wisp', 'meteor', 'thunderhead'],
    line: 'Asks you, politely, to turn round. The roof agrees with her.',
    foes: [foe('isaura', 'Isaura Nine', 20, ['ember', 'wisp', 'healing-tide', 'steam-veil', 'meteor', 'thunderhead'], plays(0.9, { parry: 0.2 }))],
  },
  {
    id: 'vesper', chapter: 8, kind: 'rival', twist: null, pages: ['whirlwind', 'quagmire', 'maelstrom'],
    line: 'Taught all the others. Regrets most of it.',
    foes: [foe('vesper', 'Archmage Vesper', 21, ['frost-shard', 'ice-lance', 'stone-wall', 'whirlwind', 'quagmire', 'maelstrom'], {
      ...EVEN, react: 15, draw: 100, pause: 9, fizzle: 0.06, perfect: 0.36, guard: 0.3, parry: 0.6, slop: 7, jumpy: 0, interrupt: 0.9, feint: 0.3,
    })],
  },

  {
    id: 'last-1', chapter: 9, kind: 'finale', twist: 'gauntlet', pages: ['whirlwind', 'quagmire', 'maelstrom'],
    line: 'They are not guarding the page from you.',
    foes: [
      foe('marrow', 'The Second Echo', 21, ['sandblast', 'stone-wall', 'healing-tide', 'quagmire'], plays(0.77, { ward: 1.5 }), GHOST[2]),
      foe('corvane', 'The Fifth Echo', 21, ['ember', 'ice-lance', 'obsidian-aegis', 'whirlwind', 'maelstrom'], plays(0.77), GHOST[5]),
    ],
  },
  {
    id: 'last-2', chapter: 9, kind: 'finale', twist: 'storm', pages: [],
    line: 'Their hands, their voice. Not their words.',
    foes: [foe('vesper', 'Archmage Vesper', 22, ['frost-shard', 'gust-blade', 'stone-wall', 'meteor', 'thunderhead', 'maelstrom'], plays(1, { grand: 3 }), GHOST[9])],
  },
  {
    id: 'last', chapter: 9, kind: 'finale', twist: null, pages: [],
    line: 'It has read every word you ever cast.',
    foes: [foe('page', 'The Last Page', 22, null, plays(0.95))],
  },
]
