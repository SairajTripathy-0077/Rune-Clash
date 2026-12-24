import { PAGES } from './rules/fight.ts'
import { STARTERS } from './rules/ladder.ts'
import { SPELLS } from './rules/spells.ts'
import type { Progress } from './types.ts'

const KEY = 'runeclash.progress'
const VERSION = 1

/** The spell ids in a saved list, each once. Anything else in there is dropped. */
export const spellIds = (list: unknown) => [...new Set(Array.isArray(list) ? list : [])].filter((id): id is string => SPELLS.some((s) => s.id === id))

export function loadProgress(): Progress {
  let raw: { version?: unknown; known?: unknown; equipped?: unknown; beaten?: unknown } | null = null
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {} // blocked or broken storage: start fresh
  if (raw?.version !== VERSION) return { known: [...STARTERS], equipped: [...STARTERS], beaten: 0 }
  const known = spellIds([...STARTERS, ...spellIds(raw.known)])
  const equipped = spellIds(raw.equipped).filter((id) => known.includes(id)).slice(0, PAGES)
  return {
    known,
    equipped: equipped.length ? equipped : [...STARTERS],
    beaten: Number.isSafeInteger(raw.beaten) ? Math.max(0, raw.beaten as number) : 0,
  }
}

export function saveProgress({ known, equipped, beaten }: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: VERSION, known, equipped, beaten }))
  } catch {} // blocked or full: progress still holds for this visit
}
