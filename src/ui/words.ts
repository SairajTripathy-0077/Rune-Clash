// What things are called on every screen. The rules say strike, ward and hex; players read attack, shield and curse.
import { PAGES } from '../rules/fight.ts'
import type { Battle } from '../rules/ladder.ts'
import { spellOf, type Spell, type SpellType } from '../rules/spells.ts'

export const KIND: Record<SpellType, string> = { strike: 'attack', ward: 'shield', hex: 'curse' }
const MEANING: Record<SpellType, string> = {
  strike: 'Hurts. A block stops it.',
  ward: 'Protects you from attacks.',
  hex: 'Goes through blocks and shields. An attack breaks it while it is being cast.',
}

/** What a spell's kind is for, in one line. */
export const meaning = ({ type, weight }: Spell): string => (type === 'strike' && weight === 'grand' ? 'Hurts. Block only just before it lands.' : MEANING[type])

/** Quick attack, Shield, Big curse. */
export function kindOf({ type, weight }: Spell): string {
  const name = { quick: `quick ${KIND[type]}`, normal: KIND[type], grand: `big ${KIND[type]}` }[weight]
  return name[0].toUpperCase() + name.slice(1)
}

/** 4 attacks, 1 shield, 1 curse. */
export const kinds = (book: string[]): string => (['strike', 'ward', 'hex'] as const)
  .map((type) => ({ type, n: book.filter((id) => spellOf(id).type === type).length }))
  .filter(({ n }) => n)
  .map(({ type, n }) => `${n} ${KIND[type]}${n === 1 ? '' : 's'}`).join(', ')

/** What these six cannot deal with, in one line. Empty: nothing. */
export function weakness(equipped: string[]): string {
  const book = equipped.map(spellOf)
  if (!book.some((s) => s.extra === 'seal' || (s.type === 'strike' && s.weight === 'quick'))) return 'Nothing here breaks a curse. Add a quick attack.'
  if (!book.some((s) => s.type === 'ward')) return 'No shield here. Only your block will stop attacks.'
  return book.length < PAGES ? `Room for ${PAGES - book.length} more.` : ''
}

/** The new spell a win brings, or the ones to choose from: Stone Shot, Firestorm or Stone Wall. Empty: none. */
export function prize(battle: Battle, known: string[]): string {
  const names = battle.pages.filter((id) => !known.includes(id)).map((id) => spellOf(id).name)
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names.join('')
}
