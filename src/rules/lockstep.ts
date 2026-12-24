// A duel between two computers. Both run the same fight and exchange nothing but inputs. Each input counts a few ticks after
// it was made, so that it has time to reach the friend. Pure: src/friend.ts does the talking.
import { IDLE, newFight, other, PAGES, step, type Fight, type FightEvent, type Input, type Shot, type Side } from './fight.ts'
import { RATE } from './spells.ts'
import type { Tier } from './rune.ts'

const TIERS: Tier[] = ['fizzle', 'steady', 'perfect']
const LAST = PAGES * TIERS.length * 4 + 3
/** Ticks between making an input and it counting. */
export const MAX_DELAY = 15
/** How often the two computers check that they still agree, in ticks. Longer than any delay. */
const CHECK = RATE
/** A number that holds an input and a digest of the fight: digest * SPLIT + input. */
const SPLIT = 100

/** One number for the whole state of a fight. */
function digest(fight: Fight): number {
  let sum = 0
  for (const c of JSON.stringify(fight)) sum = (sum * 31 + c.charCodeAt(0)) % 1_000_003
  return sum
}

/** An input as one small number. */
export const pack = ({ guard, drawing, cast }: Input): number =>
  (guard ? 1 : 0) + (drawing ? 2 : 0) + (cast ? 4 * (1 + cast.page * TIERS.length + TIERS.indexOf(cast.tier)) : 0)

/** Throws on anything that pack() cannot have made: it comes from another computer. */
export function unpack(n: unknown): Input {
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > LAST) throw new Error('Not an input')
  const cast = (n >> 2) - 1
  return { guard: (n & 1) > 0, drawing: (n & 2) > 0, cast: cast < 0 ? null : { page: Math.floor(cast / TIERS.length), tier: TIERS[cast % TIERS.length] } }
}

const flip = (shot: Shot): Shot => ({ ...shot, side: other(shot.side) })

/** The same fight from the other seat. */
export function mirror(fight: Fight): Fight {
  const { fighters: [a, b], outcome } = fight
  return { ...fight, fighters: [b, a], shots: fight.shots.map(flip), outcome: typeof outcome === 'number' ? other(outcome) : outcome }
}

export function mirrorEvent(event: FightEvent): FightEvent {
  if (event.type === 'clash') return event
  if (event.type === 'outcome') return { ...event, outcome: event.outcome === 'draw' ? 'draw' : other(event.outcome) }
  const seen = { ...event, side: other(event.side) }
  return 'shot' in seen ? { ...seen, shot: flip(seen.shot) } : seen
}

/** books and seat: 0 is whoever sent the invitation, on both computers. delay must be the same on both too. */
export type Lockstep = ReturnType<typeof createLockstep>
export function createLockstep(books: [string[], string[]], seat: Side, delay: number) {
  const fight = newFight(books)
  const mine = Array<number>(delay).fill(pack(IDLE)), theirs = Array<number>(delay).fill(pack(IDLE))
  let owed = 0
  let agreed = 0
  const view = () => (seat === 0 ? fight : mirror(fight))
  return {
    delay,
    /** The fight as this player sees it: themselves on side 0. */
    get fight() { return view() },
    /** The friend's inputs haven't arrived, so the fight stands still. */
    get waiting() { return theirs.length === 0 },
    receive(packed: unknown): void {
      // Neither side can run further ahead than the other's delayed inputs carry it.
      if (!Array.isArray(packed) || theirs.length + packed.length > 2 * MAX_DELAY) throw new Error('Not a list of inputs')
      theirs.push(...packed)
    },
    /** Runs the ticks that are due, and returns this player's inputs to send. */
    advance(ticks: number, read: () => Input, show: (fight: Fight, events: FightEvent[]) => void): number[] {
      // The friend's inputs pile up when this computer is behind: hurry until it has caught up.
      owed += ticks * (1 + Math.max(0, theirs.length - delay) / delay)
      const sent: number[] = []
      while (owed >= 1 && theirs.length && fight.outcome === null) {
        owed--
        const check = fight.tick % CHECK === 0
        if (check) agreed = digest(fight)
        const input = pack(read())
        sent.push(input + (check ? agreed * SPLIT : 0))
        mine.push(input)
        const packed = theirs.shift()!
        const me = unpack(mine.shift()!), friend = unpack(packed % SPLIT)
        // It was packed delay ticks ago, with the digest of that moment.
        if (fight.tick >= delay && (fight.tick - delay) % CHECK === 0 && Math.floor(packed / SPLIT) !== agreed) throw new Error('The two fights differ')
        const events = step(fight, seat === 0 ? [me, friend] : [friend, me])
        show(view(), seat === 0 ? events : events.map(mirrorEvent))
      }
      if (!theirs.length) owed = Math.min(owed, 1)
      return sent
    },
  }
}
