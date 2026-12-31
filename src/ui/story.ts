// The story around the duels: the chapter map, the dialogue, and the prompts over the very first duel.
import type { Fight, FightEvent } from '../rules/fight.ts'
import { earn } from '../rules/growth.ts'
import { BATTLES, HARD, type Battle } from '../rules/ladder.ts'
import { GLYPHS } from '../rules/rune.ts'
import { RATE, spellOf } from '../rules/spells.ts'
import { CHAPTERS, SPEAKERS } from '../story.ts'
import type { Line, Progress, StoryScreens } from '../types.ts'
import { CHECK, LOCK, TYPE_ICON } from './icons.ts'
import { TWISTS } from './screens.ts'
import { prize } from './words.ts'
import './story.css' // after the one of the screens

/** Letters a second. An echo is slower. */
const PACE = 60
const ECHO_PACE = 32
/** Milliseconds that a voice rests after a comma, and after a sentence. */
const BREATH = 110
const STOP = 260
/** Milliseconds in which a new screen takes no clicks: they were meant for the one before. */
const SETTLE = 300
/** Seconds the lesson's last prompt stays. */
const READING = 10
/** Strikes to try a prompt on, before the lesson goes on without it. */
const TRIES = 5
/** A pointing hand, its fingertip at 23 3 of 64. */
const HAND = 'M17 9A6 6 0 0 1 29 9V27A5 5 0 0 1 39 28A5 5 0 0 1 48 31A5 5 0 0 1 56 35V46C56 56 49 62 40 62H33C26 62 22 59 18 53L7 39A5 5 0 0 1 14 32L17 35Z'

const icon = (path: string, cls = '') => `<svg class="st-icon ${cls}" viewBox="0 0 64 64" aria-hidden="true"><path fill-rule="evenodd" d="${path}"/></svg>`
const line = (points: { x: number; y: number }[]) => `M${points.map((p) => `${p.x} ${p.y}`).join('L')}`

/** The furthest battle that can be fought, or the last one when all are won. */
const furthest = (won: number) => Math.min(won, BATTLES.length - 1)
const foesOf = (battle: Battle) => [...new Set(battle.foes.map((f) => f.name))].join(' and ')

type Lesson = 'draw' | 'block' | 'parry' | 'read' | 'over'
/** Follows the first duel. It returns what to try now, and what went wrong with the last try. */
export function createCoach(): (fight: Fight, events: FightEvent[]) => { step: Lesson; miss: 'late' | 'early' | 'hex' | null } {
  let step: Lesson = 'draw'
  let miss: 'late' | 'early' | 'hex' | null = null
  let since = 0
  let tries = 0
  return (fight, events) => {
    const go = (to: Lesson) => {
      step = to
      miss = null
      since = fight.tick
      tries = 0
    }
    for (const e of events) {
      if (step === 'draw' && e.type === 'windup' && e.side === 0) go('block')
      else if (step !== 'block' && step !== 'parry') continue
      else if (e.type === 'parry' && e.side === 0) go('read')
      else if (e.type === 'guarded' && e.side === 0) {
        if (step === 'block') go('parry')
        else {
          miss = 'early'
          tries++
        }
      } else if (e.type === 'hit' && e.side === 0) {
        miss = spellOf(e.shot.spell).type === 'hex' ? 'hex' : 'late'
        if (miss === 'late') tries++
      }
      if (tries >= TRIES) go(step === 'block' ? 'parry' : 'read')
    }
    if (fight.outcome !== null || (step === 'read' && fight.tick - since > READING * RATE)) go('over')
    return { step, miss }
  }
}

export function createStory(root: HTMLElement): StoryScreens {
  const still = matchMedia('(prefers-reduced-motion: reduce)')

  /** A full screen over the scene. Clicks and held keys that began on the screen before don't count. */
  function screen(cls: string, label: string, html: string): HTMLElement {
    const el = document.createElement('section')
    el.className = cls
    el.setAttribute('aria-label', label)
    el.innerHTML = html
    el.tabIndex = -1 // a click beside the buttons leaves the keyboard here
    const from = performance.now()
    el.addEventListener('click', (e) => { if (performance.now() - from < SETTLE) e.stopImmediatePropagation() }, true)
    el.addEventListener('keydown', (e) => { if (e.repeat && e.key === 'Enter') e.preventDefault() }, true)
    root.append(el)
    return el
  }

  function map({ won, hard: beaten, known }: Progress): Promise<{ battle: Battle; hard: boolean } | null> {
    const over = won >= BATTLES.length
    const left = BATTLES.findIndex((b) => !beaten.includes(b.id))
    let hard = over && left >= 0
    let picked = hard ? left : furthest(won)
    const upright = matchMedia('(max-aspect-ratio: 1/1)')

    // Upright, the chapters and the battles of one are two steps. st-in: the second.
    const el = screen('st-map st-in', 'The story', `
      <div class="ui-scrim left"></div>
      <button type="button" class="ui-button quiet st-back">Back</button>
      <nav class="st-chapters" aria-label="Chapters"><ol></ol></nav>
      <div class="st-battles">
        <h1></h1>
        <ol></ol>
        <div class="st-info" aria-live="polite"></div>
        <button type="button" class="ui-button main st-fight">Fight</button>
        ${over ? `<label><input type="checkbox" role="switch" ${hard ? 'checked' : ''}><span>Hard<small>Stronger rivals, more ink</small></span></label>` : ''}
      </div>`)
    const find = <T extends HTMLElement = HTMLElement>(s: string) => el.querySelector<T>(s)!
    const battlesOf = (chapter: number) => BATTLES.filter((b) => b.chapter === chapter)
    const done = (battle: Battle) => (hard ? beaten.includes(battle.id) : BATTLES.indexOf(battle) < won)

    /** One row of a list. What is still closed can't be pressed. */
    function row(name: string, after: string, open: boolean, current: boolean, at: number): HTMLElement {
      const button = document.createElement('button')
      button.type = 'button'
      button.disabled = !open
      button.dataset.at = String(at)
      button.toggleAttribute('aria-current', current)
      button.innerHTML = `<span></span>${after}${open ? '' : '<span class="sr-only">, locked</span>'}`
      button.firstElementChild!.textContent = name
      const item = document.createElement('li')
      item.append(button)
      return item
    }

    const level = (of: number) => of + (hard ? HARD : 0)

    /** Who waits in a battle, what a win brings, and what is different about it. */
    function about(battle: Battle): HTMLElement[] {
      const { foes, twist, chapter } = battle
      const twice = BATTLES.some((b) => b !== battle && b.chapter === chapter && foesOf(b) === foesOf(battle))
      const spells = prize(battle, known)
      const { ink } = earn({ mode: 'story', outcome: 'win', level: level(Math.max(...foes.map((f) => f.level))), hard })
      return [
        foes.map((f) => `${f.name}, level ${level(f.level)}`).join(', then '),
        spells ? `New spell: ${spells}` : `Win: +${ink} ink`,
        twist ? TWISTS[twist] : '',
        // The same rival twice in a chapter: the battle's own line tells them apart.
        twice ? battle.line : '',
        // Where echoes first come two in a row. By then the player has learned whose they are.
        chapter === 2 && foes[0].echo !== null ? 'An echo: what is left of an earlier apprentice.' : '',
      ].filter(Boolean).map((text) => Object.assign(document.createElement('p'), { textContent: text }))
    }

    /** Shows what is picked, and gives this the keyboard. */
    function fill(focus: string): void {
      const { chapter } = BATTLES[picked]
      find('.st-chapters ol').replaceChildren(...CHAPTERS.map(({ title }, c) => {
        const battles = battlesOf(c), open = BATTLES.indexOf(battles[0]) <= won
        const beat = battles.filter(done).length
        const after = open
          ? `<span class="st-count ${hard && beat === battles.length ? 'st-best' : ''}"><span class="sr-only">, </span>${beat} of ${battles.length} won</span>`
          : icon(LOCK, 'st-lock')
        return row(title, after, open, c === chapter, c)
      }))
      find('h1').textContent = CHAPTERS[chapter].title
      find('.st-battles ol').replaceChildren(...battlesOf(chapter).map((battle, i, all) => {
        const at = BATTLES.indexOf(battle), name = foesOf(battle)
        const best = beaten.includes(battle.id)
        const after = best || done(battle) ? `${icon(CHECK, best ? 'st-best' : '')}<span class="sr-only">, won${best ? ' on Hard' : ''}</span>` : ''
        return row(i && foesOf(all[i - 1]) === name ? `${name}, again` : name, after, at <= won, at === picked, at)
      }))
      find('.st-info').replaceChildren(...about(BATTLES[picked]))
      find('.st-chapters [aria-current]').scrollIntoView({ block: 'center' })
      find(focus).focus({ preventScroll: true })
    }
    /** Goes to the chapter's next battle, or else to its rival. */
    function turn(chapter: number, focus: string): void {
      const battles = battlesOf(chapter)
      picked = Math.min(furthest(won), BATTLES.indexOf(battles.find((b) => !done(b)) ?? battles.at(-1)!))
      fill(focus)
    }
    const CHAPTER = '.st-chapters [aria-current]', BATTLE = '.st-battles [aria-current]'
    fill('.st-fight')

    return new Promise((resolve) => {
      const close = (chosen: { battle: Battle; hard: boolean } | null) => {
        el.remove()
        resolve(chosen)
      }
      const back = () => {
        if (!upright.matches || !el.classList.contains('st-in')) return close(null)
        el.classList.remove('st-in')
        fill(CHAPTER)
      }
      el.addEventListener('change', ({ target }) => {
        hard = (target as HTMLInputElement).checked
        if (hard && left >= 0) picked = left
        fill('input')
      })
      el.addEventListener('click', ({ target }) => {
        const button = (target as Element).closest('button')
        if (!button) return
        const at = Number(button.dataset.at)
        if (button.matches('.st-back')) back()
        else if (button.matches('.st-fight') || button.matches(BATTLE)) close({ battle: BATTLES[picked], hard })
        else if (button.closest('.st-chapters')) {
          el.classList.add('st-in')
          turn(at, upright.matches ? '.st-fight' : CHAPTER)
        } else {
          picked = at
          fill(BATTLE)
        }
      })
      el.addEventListener('keydown', (e) => {
        el.classList.add('st-keys')
        if (e.key === 'Escape' && !e.repeat) {
          e.preventDefault()
          return back()
        }
        const by = { ArrowUp: -1, ArrowDown: 1 }[e.key]
        if (!by && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        if (!by) return find(e.key === 'ArrowLeft' ? CHAPTER : BATTLE).focus()
        const chapters = !!(e.target as Element).closest('.st-chapters')
        const all = [...el.querySelectorAll<HTMLElement>(chapters ? '.st-chapters button:enabled' : '.st-battles :is(button:enabled, input)')]
        const to = all[all.indexOf(e.target as HTMLElement) + by]
        if (!to) return
        if (chapters) turn(Number(to.dataset.at), CHAPTER)
        else if (to.dataset.at) {
          picked = Number(to.dataset.at)
          fill(BATTLE)
        } else to.focus()
      })
    })
  }

  async function talk(lines: Line[], speaking: (who: string) => void): Promise<void> {
    const el = screen('st-talk', 'Dialogue', `
      <button type="button" class="ui-button quiet st-skip">Skip</button>
      <button type="button" class="st-box" aria-label="Next">
        <b class="st-name"></b><span class="st-words"><span></span><span class="st-rest"></span></span>
        <svg class="st-more" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7H21L12 19Z"/></svg>
      </button>
      <p class="sr-only" role="status"></p>`)
    const [skip, box] = el.querySelectorAll('button')
    const [said, rest] = el.querySelectorAll('.st-words span')
    let skipped = false
    let last: string | null = null
    let press = () => {}
    const pressed = () => new Promise<void>((done) => { press = done })
    el.addEventListener('mousedown', (e) => e.preventDefault()) // keeps the keyboard's focus where it is
    el.addEventListener('click', (e) => {
      if (skip.contains(e.target as Node)) skipped = true
      press()
    })
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.repeat) return
      e.preventDefault()
      e.stopPropagation() // or the duel that begins now would take it as a pause
      skipped = true
      press()
    })
    box.focus({ preventScroll: true })

    for (const { who, text } of lines) {
      speaking(who)
      const name = SPEAKERS[who] ?? ''
      box.className = `st-box ${{ '': 'st-teller', echo: 'st-echo' }[who] ?? ''}`
      box.querySelector('.st-name')!.textContent = name
      el.querySelector('[role]')!.textContent = name ? `${name}: ${text}` : text
      if (who !== last) box.animate({ opacity: [0, 1] }, 200)
      last = who
      // When each letter comes: the voice rests between its sentences.
      let time = 0
      const when = [...text].map((letter, i) => {
        const at = time
        time += 1000 / (who === 'echo' ? ECHO_PACE : PACE)
        if (text[i + 1] === ' ') time += /[.!?…:]/.test(letter) ? STOP : letter === ',' ? BREATH : 0
        return at
      })
      const from = performance.now()
      let frame = 0
      let done = false
      // The rest of the line is there but unseen, so no word jumps to the next row while it is written.
      const show = (letters: number) => {
        done = letters >= text.length
        said.textContent = text.slice(0, letters)
        rest.textContent = text.slice(letters)
        box.classList.toggle('st-done', done)
      }
      const write = () => {
        const now = performance.now() - from
        show(when.filter((at) => at <= now).length)
        if (!done) frame = requestAnimationFrame(write)
      }
      if (still.matches) show(text.length)
      else write()
      await pressed()
      cancelAnimationFrame(frame)
      if (!done && !skipped) {
        show(text.length)
        await pressed()
      }
      if (skipped) break
    }
    el.remove()
  }

  function lesson(): ReturnType<StoryScreens['lesson']> {
    const el = document.createElement('div')
    el.className = 'st-lesson'
    el.innerHTML = `<svg class="st-guide" viewBox="0 0 1000 1000" aria-hidden="true"></svg>${icon(HAND, 'st-hand')}<p class="st-prompt" role="status"></p>`
    const guide = el.querySelector('.st-guide')!, prompt = el.querySelector('.st-prompt')!
    const coach = createCoach()
    let shown = ''

    /** The rune, drawn again and again by a hand. */
    function draw(page: string): string {
      const d = line(GLYPHS[page])
      const [{ x, y }] = GLYPHS[page]
      const loop = 'dur="2.8s" repeatCount="indefinite" calcMode="linear" keyTimes="0;.6;1"'
      const move = still.matches ? '' : `<animateMotion path="${d}" keyPoints="0;1;1" ${loop}/>`
      const trace = still.matches ? '' : `<animate attributeName="stroke-dashoffset" values="100;0;0" ${loop}/>`
      return `<path class="st-shape" d="${d}"/><path class="st-trace" pathLength="100" d="${d}">${trace}</path>`
        + `<g ${still.matches ? `transform="translate(${x} ${y})"` : ''}>${move}<path class="st-finger" transform="scale(3.6) translate(-23 -3)" d="${HAND}"/></g>`
    }
    /** Blocking has another button on a screen that is touched. */
    const touch = () => !!root.querySelector('.hands.touch')
    const guard = () => (touch() ? 'the shield' : 'Space')
    const PROMPTS = {
      draw: () => (touch() ? 'Draw this rune on the screen with your finger' : 'Hold the mouse button and draw this rune on the screen'),
      block: () => `Hold ${guard()} to block`,
      parry: () => `Tap ${guard()} just before it lands to throw it back`,
      read: () => `<span>Signs over her head.</span> <span>${icon(TYPE_ICON.strike)} Attack: block it</span> <span>${icon(TYPE_ICON.hex)} Curse: attack to stop it</span> <span>${icon(TYPE_ICON.ward)} Shield: use a curse</span>`,
    }
    const MISSES = { late: 'Too late. Press a little sooner.', early: 'Blocked. Now tap a little later to throw it back.', hex: 'That was a curse. A block does not stop it.' }

    function see(fight: Fight, events: FightEvent[]): void {
      const { step, miss } = coach(fight, events)
      const now = `${step} ${miss}`
      if (now === shown) return
      const fresh = !shown.startsWith(step)
      shown = now
      if (step === 'over') return el.remove()
      if (!el.isConnected) root.append(el)
      const { book } = fight.fighters[0]
      if (fresh) {
        guide.innerHTML = step === 'draw' ? draw(book.includes('ember') ? 'ember' : book[0]) : ''
        el.className = `st-lesson st-at-${step} ${touch() ? 'st-touch' : ''}`
      }
      prompt.innerHTML = miss ? MISSES[miss] : PROMPTS[step]()
      if (!still.matches) prompt.animate({ opacity: [0, 1] }, 200)
    }
    return { see, end: () => el.remove() }
  }

  return { map, talk, lesson }
}
