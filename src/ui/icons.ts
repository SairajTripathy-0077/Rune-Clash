// Path data for a 64x64 viewBox, one colour. Draw with fill-rule="evenodd".
import type { Element, SpellType } from '../rules/spells.ts'

export const ELEMENT_COLOR: Record<Element, string> = { fire: '#ff7a26', water: '#3aa8ff', earth: '#c8a24a', air: '#8ff0c8' }

/** The colours of a rune in a box of 1000. Each keeps its own stretch of it: a long blend of fire and water is grey. */
export const ink = (id: string, weave: Element[]): string => `
  <linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="150" y1="950" x2="850" y2="50">${weave.map((e, i) =>
    `<stop offset="${(i + 0.15) / weave.length}" stop-color="${ELEMENT_COLOR[e]}"/><stop offset="${(i + 0.85) / weave.length}" stop-color="${ELEMENT_COLOR[e]}"/>`).join('')}</linearGradient>`

export const ELEMENT_ICON: Record<Element, string> = {
  fire: 'M34 3C36 15 46 19 46 30C49 28 51 25 51 21C58 28 60 35 58 43C55 55 45 61 32 61C18 61 8 52 7 40C6 29 13 23 17 15C18 21 20 25 24 27C23 17 26 9 34 3ZM32 54C25 54 21 49 22 43C23 38 28 36 30 29C37 34 43 39 42 46C41 51 37 54 32 54Z',
  water: 'M32 2C38 15 55 27 55 42C55 53 45 62 32 62C19 62 9 53 9 42C9 27 26 15 32 2ZM16 39C21 32 28 33 32 37C37 42 42 42 48 36V44C42 50 36 50 31 45C27 41 22 41 17 47Z',
  earth: 'M17 9L42 3L30 24L6 29ZM48 5L62 28L55 50L36 26ZM4 35L30 30L50 55L32 62L11 55Z',
  air: 'M2 27L14 23.5H40A5.5 5.5 0 1 0 34.5 18H27.5A12.5 12.5 0 1 1 40 30.5H14ZM8 39L20 35.5H48A12.5 12.5 0 1 1 35.5 48H42.5A5.5 5.5 0 1 0 48 42.5H20Z',
}

export const TYPE_ICON: Record<SpellType, string> = {
  strike: 'M61 3L58 19L30 47L17 34L45 6ZM51 13L25 36L28 39ZM9 30L34 55L29 60L20 51L9 62L2 55L13 44L4 35Z',
  ward: 'M32 2L57 10V30C57 46 47 56 32 62C17 56 7 46 7 30V10ZM32 10L50 16V30C50 42 43 49 32 54C21 49 14 42 14 30V16ZM32 18L43 22V31C43 38 39 43 32 46C25 43 21 38 21 31V22Z',
  hex: 'M1 37C11 22 20 16 32 16S53 22 63 37C53 52 44 58 32 58S11 52 1 37ZM32 22A15 15 0 1 0 32 52A15 15 0 1 0 32 22ZM32 24L38 37L32 50L26 37ZM32 1L36 12H28ZM10 6L19 14L12 18ZM54 6L45 14L52 18Z',
}
