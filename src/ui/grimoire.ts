// The spell book: spells are chosen, practised and improved here, and the mage grows.
import '@fontsource-variable/grenze-gotisch'
import './grimoire.css'
import { FULL, IDLE, MANA_POINT, MAX_POINTS, NO_POWER, newFight, PAGES, step, type Power } from '../rules/fight.ts'
import { levelOf, MAX_LEVEL, pointsLeft, powerOf, upgradeCost, xpFor } from '../rules/growth.ts'
import { BATTLES } from '../rules/ladder.ts'
import { GLYPHS, pathLength, recognise, type Point, type Tier } from '../rules/rune.ts'
import { RATE, SPELLS, spellOf, type Spell, type SpellType } from '../rules/spells.ts'
import { saveProgress } from '../save.ts'
import type { GrimoireBook, Loan, Progress, Sound } from '../types.ts'
import { ELEMENT_COLOR, ELEMENT_ICON, ink, TYPE_ICON } from './icons.ts'
import { kindOf, MEANING, weakness } from './words.ts'

/** Good runes needed to learn a spell. The guide fades with each. A borrowed one asks for fewer. */
const LESSONS = 3
const BORROWED_LESSONS = 2
/** The free upgrade goes no higher: upgrades count in duels between players. */
const FREE_LEVEL = 3
const WORD: Record<Tier, string> = { perfect: 'Perfect', steady: 'Steady', fizzle: 'Fizzle' }

/** The elements of a spell, as small signs. */
const signs = (s: Spell) => `<span class="gr-signs" aria-hidden="true">${s.weave.map((e) => `<svg viewBox="0 0 64 64"><path fill="${ELEMENT_COLOR[e]}" fill-rule="evenodd" d="${ELEMENT_ICON[e]}"/></svg>`).join('')}</span>`
const inkOf = (s: Spell) => `gr-ink-${s.weave.join('-')}`
const pathOf = (points: Point[]) => 'M' + points.map((p) => `${p.x} ${p.y}`).join('L')
const seconds = (ticks: number) => `${Math.round((ticks / RATE) * 100) / 100} s`

/** One line of light. */
const runePaths = (s: Spell) => ['gr-glow', 'gr-light'].map((name) => `<path class="${name}" stroke="url(#${inkOf(s)})" d="${pathOf(GLYPHS[s.id])}"/>`).join('')
const rune = (s: Spell) => `<svg class="gr-rune" viewBox="-70 -70 1140 1140" aria-hidden="true">${runePaths(s)}</svg>`

const INKS = `<svg class="gr-inks" width="0" height="0" aria-hidden="true">${[...new Map(SPELLS.map((s) => [inkOf(s), s.weave]))].map(([id, weave]) => ink(id, weave)).join('')}</svg>`

/** The symbol of attack, shield or curse. */
const symbol = (type: SpellType) => `<svg class="gr-type" viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${TYPE_ICON[type]}"/></svg>`

const about = (s: Spell) => `
  <h2>${s.name} ${signs(s)}<span class="sr-only">${s.weave.join(' and ')}</span></h2>
  <p class="gr-text">${symbol(s.type)}${kindOf(s)}. ${s.text}</p>
  <p class="gr-dim">${MEANING[s.type]}</p>`

/** A spell's power and its rest at a level, asked of the rules themselves so that the two never disagree. */
export function atLevel(s: Spell, level: number): { power: number; rest: number } {
  const fight = newFight([[s.id], [s.id]], { powers: [{ ...NO_POWER, spells: { [s.id]: level } }, NO_POWER] })
  const [me] = fight.fighters
  me.mana = FULL
  const events = step(fight, [{ ...IDLE, cast: { page: 0, tier: 'steady' } }, IDLE])
  const rest = me.ready[0] - fight.tick - s.windup
  for (;;) {
    if (me.ward) return { power: me.ward.left, rest }
    for (const e of events) if (e.type === 'launch') return { power: e.shot.power, rest }
    events.push(...step(fight, [IDLE, IDLE]))
  }
}

const levelIn = (p: Progress, s: Spell) => p.spells[s.id] ?? 1
const canUpgrade = (p: Progress, id: string) => p.ink >= (upgradeCost(p.spells[id] ?? 1) ?? Infinity)

/** Points to spend or an upgrade within reach: worth a sign wherever the book is opened from. */
export const growthWaiting = (p: Progress) => (pointsLeft(p) > 0 && Object.values(p.points).some((n) => n < MAX_POINTS)) || p.known.some((id) => canUpgrade(p, id))

/** A volley says how many missiles: 3 × 5. */
const amount = (s: Spell, power: number) => (s.count > 1 ? `${s.count} × ${power}` : `${power}`)

/** What a spell does, costs and takes. */
function facts(s: Spell, level: number): string {
  const { power, rest } = atLevel(s, level)
  return `<p class="gr-facts"><span>${s.type === 'ward' ? 'stops ' : ''}<b>${amount(s, power)}</b> damage</span> <span>costs <b>${s.mana}</b> mana</span> <span>ready again after <b>${seconds(rest)}</b></span></p>`
}

/** What the next level changes, in words. null: there is no next. */
export function upgradeText(s: Spell, level: number): string | null {
  if (upgradeCost(level) === null) return null
  const now = atLevel(s, level), next = atLevel(s, level + 1)
  if (next.power === now.power) return `ready again after ${seconds(next.rest)} instead of ${seconds(now.rest)}`
  return `${s.type === 'ward' ? 'stops ' : ''}${amount(s, now.power)} to ${amount(s, next.power)} damage`
}

/** Whether today's free upgrade may go to this spell. */
export const freeToUpgrade = (p: Progress, id: string): boolean => p.known.includes(id) && (p.spells[id] ?? 1) < FREE_LEVEL

const AD = '<svg class="gr-type" viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M4 10H60V54H4ZM25 21V43L44 32Z"/></svg>'

/** The level of a spell and the ways up: ink, and the free one when it is offered. */
function upgrade(p: Progress, s: Spell, offer: boolean, playing: boolean, note: string): string {
  const level = levelIn(p, s)
  const cost = upgradeCost(level)
  if (cost === null) return `<p class="gr-dim" role="status">Level ${level}. As strong as it gets</p>`
  const off = (yes: boolean) => (yes || playing ? ' disabled' : '')
  return `<p role="status"><span class="gr-dim">Level ${level}.</span> Improve: ${upgradeText(s, level)}</p>
    <div class="gr-buys">
      <button type="button" class="ui-button" data-do="upgrade"${off(p.ink < cost)}>Improve for ${cost} ink</button><span class="gr-dim">You have ${p.ink} ink</span>
      ${offer ? `<button type="button" class="ui-button" data-do="free"${off(false)}>${AD}Improve free: watch an ad</button><span class="gr-dim">Once a day</span>` : ''}
    </div>
    ${note ? `<p class="gr-dim" role="status">${note}</p>` : ''}`
}

/** Where a missing spell can be won: in the next battle that offers it, or in one won before. */
function holder(p: Progress, s: Spell): { short: string; how: string } {
  const all = BATTLES.filter((b) => b.pages.includes(s.id))
  const battle = all.find((b) => BATTLES.indexOf(b) >= p.won) ?? all[0]
  const foe = battle.foes.at(-1)!
  if (battle.chapter > (BATTLES[p.won] ?? battle).chapter) return { short: `Win it in chapter ${battle.chapter}`, how: `Someone in chapter ${battle.chapter} has this spell.` }
  return { short: `Win it from ${foe.name}`, how: `${foe.name} has this spell. Win ${BATTLES.indexOf(battle) < p.won ? 'that duel again' : 'the duel'}, and you may take it.` }
}

type Attribute = keyof Progress['points']

/** What a mage with this power starts a duel with, in the numbers a player sees. */
function body(power: Power): Record<Attribute, number> {
  const [me] = newFight([['ember'], ['ember']], { powers: [power, NO_POWER] }).fighters
  return { health: me.fullHealth, mana: (me.manaRate * 10 + me.manaExtra) / 10, guard: Math.round((me.fullGuard / FULL) * 100) }
}

const ATTRIBUTES: { key: Attribute; name: string; now(n: number): string; adds(n: number): string }[] = [
  { key: 'health', name: 'Health', now: (n) => `${n}`, adds: (n) => `${n} health` },
  { key: 'mana', name: 'Mana', now: (n) => `${n} a second`, adds: (n) => `${n} mana a second, and spells ready ${MANA_POINT}% sooner` },
  { key: 'guard', name: 'Block', now: (n) => `${n}%`, adds: (n) => `${n}% block, and it throws back harder` },
]

/** The mage who owns the book. The name is set by the caller, as text. Points are first laid out, and only spent by the button below. */
function magePage(p: Progress, wish: Progress['points']): string {
  const level = levelOf(p.xp)
  const top = level === MAX_LEVEL
  const into = p.xp - xpFor(level)
  const span = top ? 1 : xpFor(level + 1) - xpFor(level)
  const laid = wish.health + wish.mana + wish.guard
  const left = pointsLeft(p) - laid
  const base = body(NO_POWER)
  const now = body({ ...powerOf(p), health: p.points.health + wish.health, mana: p.points.mana + wish.mana, guard: p.points.guard + wish.guard })
  return `<h2></h2>
    <p class="gr-text">Level ${level}${top ? ', the highest there is' : `. ${span - into} experience to level ${level + 1}`}</p>
    <div class="ui-bar" role="progressbar" aria-label="Experience" aria-valuemin="0" aria-valuemax="${span}" aria-valuenow="${top ? span : into}" style="--done:${top ? 1 : into / span}"></div>
    <div class="gr-pointline"><p class="gr-points" role="status">${left ? `<b>${left}</b> ${left === 1 ? 'point' : 'points'} to spend` : laid || top ? 'Every point is placed' : 'No points to spend'}</p>
    <p class="gr-dim">Each level brings one point.</p></div>
    <ul class="gr-attributes">${ATTRIBUTES.map(({ key, name, now: say, adds }) => {
      const n = p.points[key] + wish[key]
      const one = Math.round((body({ ...NO_POWER, [key]: 1 })[key] - base[key]) * 10) / 10
      return `<li class="${wish[key] ? 'gr-wished' : ''}"><p>${name} <b>${say(now[key])}</b></p>
        <button type="button" class="ui-button" data-do="point ${key}" aria-label="${name}, ${n} of ${MAX_POINTS} points. ${n === MAX_POINTS ? 'As strong as it gets' : `One more point: +${adds(one)}`}" aria-disabled="${!left || n === MAX_POINTS}">+</button>
        <div class="ui-bar" style="--done:${n / MAX_POINTS}"></div>
        <p class="gr-more">${n === MAX_POINTS ? 'As strong as it gets' : `One more point: +${adds(one)}`}</p></li>`
    }).join('')}</ul>
    <div class="gr-actions">${laid ? `<button type="button" class="ui-button main" data-do="spend">Spend ${laid} ${laid === 1 ? 'point' : 'points'}</button><button type="button" class="ui-button quiet" data-do="unwish">Take back</button>`
      : Object.values(p.points).some((n) => n > 0) ? '<button type="button" class="ui-button quiet" data-do="reset">Take all points back</button>' : ''}</div>`
}

type Reading = { good: boolean; tier: Tier }

/** A patch of page to draw on. It shows the rune being drawn, takes a stroke, and lays it over the true shape. */
function createField(sound: Pick<Sound, 'slip' | 'verdict'>, onRead: (reading: Reading) => void) {
  const el = document.createElement('div')
  el.className = 'gr-field'
  let spell: Spell | null = null
  let book: Spell[] = []
  let guide = 1
  let hint = ''
  let line: Point[] = []
  let pen: number | null = null
  let timer = 0

  const part = <T extends Element>(name: string) => el.querySelector<T>(`.gr-${name}`)!

  function rest(): void {
    clearTimeout(timer)
    pen = null
    el.dataset.state = 'rest'
    part('verdict').textContent = hint
    part('line').setAttribute('d', '')
  }

  /** guide: 1 shows the rune being drawn, less leaves a fading trace, 0 leaves nothing. */
  function show(next: Spell, others: string[], strength: number, say = strength === 1 ? 'Trace it in one stroke' : strength ? 'Again, with less help' : 'Now from memory'): void {
    spell = next
    hint = say
    book = [next, ...others.filter((id) => id !== next.id).map(spellOf)]
    guide = strength
    const glyph = GLYPHS[next.id]
    const [from] = glyph
    let to = from
    for (const p of glyph) if (Math.hypot(p.x - from.x, p.y - from.y) >= 130) { to = p; break }
    const turn = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI
    const d = pathOf(glyph)
    el.style.setProperty('--guide', String(guide))
    el.innerHTML = `
      <svg class="gr-paper" viewBox="-110 -110 1220 1220" role="img" aria-label="The rune of ${next.name}. Draw it here.">
        <g class="gr-true">${runePaths(next)}</g>
        ${guide === 1 ? `<path class="gr-tracer" pathLength="100" d="${d}"/>` : ''}
        ${guide ? `<g class="gr-start" transform="translate(${from.x} ${from.y})"><circle r="40"/><path transform="rotate(${turn})" d="M62 -34L112 0L62 34Z"/></g>` : ''}
        <path class="gr-line" d=""/>
      </svg><p class="gr-verdict" role="status"></p>`
    rest()
  }

  const at = (e: PointerEvent): Point => {
    const box = part('paper').getBoundingClientRect()
    const scale = 1220 / box.width
    return { x: Math.round((e.clientX - box.left) * scale - 110), y: Math.round((e.clientY - box.top) * scale - 110) }
  }

  function read(): void {
    if (!spell || pathLength(line) < 150) return rest()
    const found = recognise(line, book.map((s) => s.id))
    const mine = found?.page === 0
    const tier = found && mine ? found.tier : 'fizzle'
    const good = tier !== 'fizzle'
    if (found) sound.verdict(tier)
    else sound.slip()

    // Slide and stretch the stroke onto the true shape, so only the difference in form shows.
    const box = (points: Point[]) => {
      const xs = points.map((p) => p.x), ys = points.map((p) => p.y)
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
      return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, size: Math.hypot(x1 - x0, y1 - y0) }
    }
    const a = box(line), b = box(GLYPHS[spell.id])
    part<SVGPathElement>('line').style.transform = `translate(${b.x}px, ${b.y}px) scale(${b.size / a.size}) translate(${-a.x}px, ${-a.y}px)`
    part('verdict').textContent = WORD[tier]
    el.dataset.state = tier
    timer = window.setTimeout(() => {
      rest()
      onRead({ good, tier })
    }, good ? 1100 : 1700)
  }

  el.addEventListener('pointerdown', (e) => {
    if (pen !== null || !spell || e.button > 0) return
    // Drawing again at once cuts the verdict short, but it still counts.
    if (el.dataset.state !== 'rest') {
      const tier = el.dataset.state as Tier
      const before = spell
      rest()
      onRead({ good: tier !== 'fizzle', tier })
      if (spell !== before || !el.isConnected) return
    }
    pen = e.pointerId
    el.setPointerCapture(pen)
    line = [at(e)]
    part<SVGPathElement>('line').style.transform = ''
    el.dataset.state = 'draw'
    e.preventDefault()
  })
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pen) return
    const steps = e.getCoalescedEvents?.() ?? []
    for (const step of steps.length ? steps : [e]) line.push(at(step))
    part('line').setAttribute('d', pathOf(line))
  })
  el.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pen) return
    pen = null
    read()
  })
  el.addEventListener('pointercancel', (e) => { if (e.pointerId === pen) rest() })

  return { el, show, stop: () => clearTimeout(timer) }
}

/** The empty book, open on the table. The caller fills its pages and handles its buttons, named by data-do. */
function openBook(root: HTMLElement, label: string) {
  const dialog = document.createElement('dialog')
  dialog.className = 'gr'
  dialog.ariaLabel = label
  dialog.innerHTML = `${INKS}<nav class="gr-tabs"></nav><section class="gr-left"></section><section class="gr-right"></section>`
  const part = (name: string) => dialog.querySelector<HTMLElement>(`.gr-${name}`)!

  // Arrow keys go to the nearest button that way, as they would with a gamepad.
  dialog.addEventListener('keydown', (e) => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!way) return
    e.preventDefault()
    const middle = (el: Element) => {
      const r = el.getBoundingClientRect()
      return [r.left + r.width / 2, r.top + r.height / 2]
    }
    const [x, y] = middle(document.activeElement ?? dialog)
    let best = Infinity
    let next: HTMLElement | null = null
    for (const button of dialog.querySelectorAll('button')) {
      if (button === document.activeElement || !button.offsetWidth) continue
      const [bx, by] = middle(button)
      const along = (bx - x) * way[0] + (by - y) * way[1]
      const aside = Math.abs((bx - x) * way[1]) + Math.abs((by - y) * way[0])
      if (along > 4 && along + aside * 2.5 < best) {
        best = along + aside * 2.5
        next = button
      }
    }
    next?.focus()
  })

  /** Fill parts of the book, keeping the focus on the button that had it. */
  function fill(parts: Record<string, string>): void {
    const focused = dialog.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.do : undefined
    for (const [name, html] of Object.entries(parts)) part(name).innerHTML = html
    if (focused && !dialog.contains(document.activeElement)) focus(focused)
  }
  function focus(name: string): void {
    const buttons = [...dialog.querySelectorAll('button')].filter((b) => b.offsetWidth && !b.disabled)
    ;(buttons.find((b) => b.dataset.do === name) ?? buttons.find((b) => b.matches('.main, .gr-back')) ?? buttons[0])?.focus({ preventScroll: true })
  }

  root.append(dialog)
  dialog.showModal()
  return { dialog, part, fill, focus }
}

const row = (s: Spell, name: string, label: string, current: boolean, kind = '', after = '') =>
  `<li><button type="button" class="gr-row ${kind}" data-do="${name}" aria-current="${current}" aria-label="${label}">${symbol(s.type)}<span>${s.name}</span>${after || signs(s)}</button></li>`

/** The six spells for the next duel. swap: pressing one trades it for this spell. ask: the question then, when the six may not be kept. */
function six(equipped: string[], chosen: string | null, swap: Spell | null, ask = ''): string {
  const slots = Array.from({ length: PAGES }, (_, i) => {
    const s = equipped[i] ? spellOf(equipped[i]) : null
    return s ? row(s, `slot ${i}`, swap ? `Use ${swap.name} instead of ${s.name}` : `${i + 1}: ${s.name}, ${kindOf(s)}`, s.id === chosen, 'gr-ready') : '<li class="gr-row gr-far">Empty</li>'
  }).join('')
  return `<div class="gr-six"><h2 class="gr-head" role="status">${ask || (swap ? `Replace with ${swap.name}` : 'Your six')}</h2><ol>${slots}</ol>
    ${ask ? '' : swap ? '<button type="button" class="ui-button quiet" data-do="swap">Keep these six</button>' : `<p class="gr-dim">${weakness(equipped)}</p>`}</div>`
}

/** A torn-out spell to pick. */
const sheet = (s: Spell) => `
  <button type="button" class="gr-sheet" data-do="take ${s.id}">${rune(s)}<b>${s.name}</b><span>${signs(s)}${symbol(s.type)}${kindOf(s)}</span><span>${s.text}</span></button>`

export function createGrimoire(root: HTMLElement, sound: Pick<Sound, 'press' | 'learned' | 'slip' | 'verdict'>): GrimoireBook {
  const book: GrimoireBook = {
    browse(progress, free) {
      return new Promise((resolve) => {
        const { dialog, part, fill, focus } = openBook(root, 'Your spell book')
        const none = { health: 0, mana: 0, guard: 0 }
        let chosen = spellOf(progress.equipped[0])
        let swapping = false
        let onMage = false
        let wish = { ...none }
        let guide = 1
        // The free upgrade: still on offer, its ad running, and what came of the last try.
        let offer = free
        let playing = false
        let note = ''
        const field = createField(sound, ({ good }) => {
          const known = good && guide === 0
          guide = good && !known ? guide - 0.5 : 1
          field.show(chosen, progress.equipped, guide, known ? 'You know it by heart' : undefined)
        })
        const current = () => {
          const place = progress.equipped.indexOf(chosen.id)
          return onMage ? 'mage' : place < 0 ? `spell ${chosen.id}` : `slot ${place}`
        }

        const tabs = () => {
          const left = pointsLeft(progress)
          fill({
            tabs: `<button type="button" class="ui-button quiet" data-do="spells" aria-current="${!onMage}">Spells</button>
              <button type="button" class="ui-button quiet" data-do="mage" aria-current="${onMage}">Your mage${left > 0 ? ` <b>${left}<span class="sr-only"> ${left === 1 ? 'point' : 'points'} to spend</span></b>` : ''}</button>
              <button type="button" class="ui-button quiet gr-close" data-do="close">Close</button>`,
          })
        }
        const list = () => {
          // Where only one thing has room, the six come forward for this.
          dialog.toggleAttribute('data-swapping', swapping)
          const others = SPELLS.filter((s) => !progress.equipped.includes(s.id))
          const known = others.filter((s) => progress.known.includes(s.id)), missing = others.filter((s) => !known.includes(s))
          const group = (name: string, rows: string[]) => (rows.length ? `<h2 class="gr-head">${name}</h2><ul>${rows.join('')}</ul>` : '')
          const top = part('left').querySelector('.gr-others')?.scrollTop ?? 0
          fill({
            left: `<h1 class="sr-only">Spell book</h1>${six(progress.equipped, chosen.id, swapping ? chosen : null)}
              <div class="gr-others">${group('Your other spells', known.map((s) => row(s, `spell ${s.id}`, `${s.name}, ${kindOf(s)}`, s === chosen)))}
              ${group('Spells to win', missing.map((s) => row(s, `spell ${s.id}`, `${s.name}, ${kindOf(s)}. ${holder(progress, s).how}`, s === chosen, 'gr-far', `<small>${holder(progress, s).short}</small>`)))}</div>`,
          })
          part('others').scrollTop = top
        }
        const actions = () => {
          const place = progress.equipped.indexOf(chosen.id)
          const button = (name: string, text: string, off = false, kind = 'quiet') => `<button type="button" class="ui-button ${kind}" data-do="${name}"${off ? ' disabled' : ''}>${text}</button>`
          fill({
            actions: swapping ? ''
              : place < 0 ? button('equip', 'Use in duels', false, 'main')
              : button('drop', 'Take out', progress.equipped.length === 1) + button('earlier', 'Show earlier', place === 0) + button('later', 'Show later', place === progress.equipped.length - 1),
          })
        }
        const page = () => {
          const back = '<button type="button" class="ui-button quiet gr-back" data-do="back">Back</button>'
          if (!progress.known.includes(chosen.id)) return fill({ right: `${back}<div class="gr-patch gr-far">${rune(chosen)}</div><div class="gr-side">${about(chosen)}<p>${holder(progress, chosen).how}</p></div>` })
          guide = 1
          fill({ right: `${back}<div class="gr-patch"></div><div class="gr-side">${about(chosen)}<div class="gr-numbers"></div><div class="gr-grow"></div><div class="gr-actions"></div></div>` })
          part('patch').append(field.el)
          field.show(chosen, progress.equipped, guide)
          numbers()
          actions()
        }
        const numbers = () => fill({ numbers: facts(chosen, levelIn(progress, chosen)), grow: upgrade(progress, chosen, !!offer && freeToUpgrade(progress, chosen.id), playing, note) })
        const mage = () => {
          fill({ left: '', right: magePage(progress, wish) })
          // The name is text, never markup.
          part('right').querySelector('h2')!.textContent = progress.name || 'Your mage'
        }
        const laidOut = () => ({ health: progress.points.health + wish.health, mana: progress.points.mana + wish.mana, guard: progress.points.guard + wish.guard })
        const change = () => {
          saveProgress(progress)
          tabs()
          if (onMage) return mage()
          list()
          numbers()
          actions()
          if (!dialog.contains(document.activeElement) || document.activeElement === dialog) focus(current())
        }
        const move = (by: number) => {
          const { equipped } = progress
          const from = equipped.indexOf(chosen.id)
          ;[equipped[from], equipped[from + by]] = [equipped[from + by], equipped[from]]
          change()
        }
        const raise = (s: Spell) => (progress.spells[s.id] = levelIn(progress, s) + 1)
        /** The buttons wait while the ad runs. The spell chosen when it was asked for is the one that rises. */
        const watch = async () => {
          if (!offer || playing || !freeToUpgrade(progress, chosen.id)) return
          const spell = chosen
          playing = true
          note = 'Playing the ad…'
          numbers()
          // Above a modal dialog nothing can be drawn or pressed, and the ad has to be seen.
          dialog.close()
          dialog.show()
          for (const b of dialog.querySelectorAll('button')) b.disabled = true
          const watched = await offer().catch(() => false)
          playing = false
          note = watched ? '' : 'The ad didn’t finish, so nothing changed.'
          if (watched) {
            offer = null
            raise(spell)
            saveProgress(progress)
          }
          if (!dialog.isConnected) return
          dialog.close()
          dialog.showModal()
          open(false, 'right')
          focus(watched ? current() : 'free')
        }
        const choose = (id: string) => {
          note = ''
          chosen = spellOf(id)
          swapping = false
          open(false, 'right')
          // On one page at a time, the list it was chosen from is now out of sight.
          if (!part('left').offsetWidth) focus('back')
        }
        const open = (you: boolean, side: 'left' | 'right') => {
          onMage = you
          wish = { ...none }
          dialog.dataset.view = you ? 'mage' : 'spells'
          dialog.dataset.page = side
          tabs()
          if (you) return mage()
          list()
          page()
        }

        dialog.addEventListener('click', (e) => {
          const [what, which] = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do?.split(' ') ?? []
          if (what === 'close') dialog.close()
          else if (what === 'back') {
            dialog.dataset.page = 'left'
            focus(current())
          } else if (what === 'spell') choose(which)
          else if (what === 'mage' || what === 'spells') {
            swapping = false
            open(what === 'mage', 'left')
          } else if (what === 'point') {
            const key = which as Attribute
            if (pointsLeft(progress) > wish.health + wish.mana + wish.guard && laidOut()[key] < MAX_POINTS) {
              wish[key]++
              mage()
            }
          } else if (what === 'unwish') {
            wish = { ...none }
            mage()
            focus('point health')
          } else if (what === 'spend') {
            progress.points = laidOut()
            wish = { ...none }
            change()
            focus('point health')
          } else if (what === 'reset') {
            progress.points = { ...none }
            change()
            focus('point health')
          } else if (what === 'upgrade') {
            const cost = upgradeCost(levelIn(progress, chosen))
            if (cost === null || progress.ink < cost) return
            progress.ink -= cost
            raise(chosen)
            note = ''
            change()
            if (!canUpgrade(progress, chosen.id)) focus(current())
          } else if (what === 'free') void watch()
          else if (what === 'slot' && !swapping) choose(progress.equipped[Number(which)])
          else if (what === 'slot') {
            progress.equipped[Number(which)] = chosen.id
            swapping = false
            change()
          } else if (what === 'swap' || (what === 'equip' && progress.equipped.length === PAGES)) {
            swapping = !swapping
            list()
            actions()
            focus(swapping ? 'slot 0' : 'equip')
          } else if (what === 'equip') {
            progress.equipped.push(chosen.id)
            change()
          } else if (what === 'drop') {
            progress.equipped.splice(progress.equipped.indexOf(chosen.id), 1)
            change()
          } else if (what === 'earlier') move(-1)
          else if (what === 'later') move(1)
        })
        dialog.addEventListener('close', () => {
          // Closed only to be opened again, around an ad.
          if (dialog.open) return
          field.stop()
          dialog.remove()
          resolve()
        })

        dialog.dataset.stage = 'browse'
        open(false, 'left')
        focus(current())
      })
    },

    learn(progress, offered) {
      return offered.length ? take(progress, offered, false).then(() => {}) : Promise.resolve()
    },

    borrow: (progress, offered) => take(progress, offered, true).then((loan) => loan!),
  }
  return book

  /** Choose a torn-out spell, draw it, and place it among the six. loan: it is only borrowed, and nothing is kept. */
  function take(progress: Progress, offered: Spell[], loan: boolean): Promise<Loan | null> {
    return new Promise((resolve) => {
      const { dialog, part, fill, focus } = openBook(root, loan ? 'Borrow a spell' : 'A new spell for your spell book')
      const goal = loan ? BORROWED_LESSONS : LESSONS
      let spell = offered[0]
      let lessons = 0
      let mastered = false
      let lent: Loan | null = null
      const field = createField(sound, ({ good }) => {
        // A slip brings the guide back a step, never a lesson already earned.
        if (good) lessons++
        if (lessons === goal) bound(true)
        else lesson(good ? 1 - lessons / (LESSONS - 1) : 1)
      })

      const lesson = (guide: number) => {
        fill({
          seals: `${Array.from({ length: goal }, (_, i) => `<i class="${i < lessons ? 'gr-sealed' : ''}"></i>`).join('')}
            <span class="sr-only">${lessons} of ${goal} drawn</span>`,
        })
        field.show(spell, progress.equipped, guide)
      }

      const practise = () => {
        dialog.dataset.stage = 'practise'
        fill({
          right: `<div class="gr-patch"></div><div class="gr-side"><p class="gr-seals" role="status"></p>${about(spell)}${facts(spell, levelIn(progress, spell))}
            <div class="gr-actions"><button type="button" class="ui-button quiet" data-do="skip">${loan ? 'I know it' : 'Practise later'}</button></div></div>`,
        })
        part('patch').append(field.el)
        lesson(1)
        focus('skip')
      }

      const lend = (slot: number) => {
        lent = { spell: spell.id, slot }
        dialog.close()
      }

      const bound = (drawn: boolean) => {
        dialog.dataset.stage = 'bound'
        field.stop()
        if (drawn) {
          mastered = true
          sound.learned()
        }
        // A free place among the six is taken without asking.
        if (loan && progress.equipped.length < PAGES) return lend(progress.equipped.length)
        const swap = progress.equipped.includes(spell.id) ? null : spell
        const words = loan ? 'Borrowed for this battle.' : mastered ? 'It is yours now.' : 'Practise it in your spell book any time.'
        fill({
          right: `<div class="gr-patch">${rune(spell)}</div><div class="gr-side"><h2>${spell.name}</h2>
            <p class="gr-text" role="status">${words}</p>
            ${swap ? six(progress.equipped, null, swap, loan ? 'Which of your six does it stand in for?' : '') : '<div class="gr-actions"><button type="button" class="ui-button main" data-do="done">Continue</button></div>'}</div>`,
        })
        focus(!swap ? 'done' : loan ? 'slot 0' : 'swap')
      }

      dialog.addEventListener('click', (e) => {
        const [what, which] = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do?.split(' ') ?? []
        if (what === 'take' && dialog.dataset.stage === 'choose') {
          spell = spellOf(which)
          if (!loan) {
            // Saved at once, so closing the tab during the lesson never loses the spell.
            progress.known.push(spell.id)
            if (progress.equipped.length < PAGES) progress.equipped.push(spell.id)
            saveProgress(progress)
          }
          practise()
        } else if (what === 'skip') bound(false)
        else if (what === 'slot' && loan) lend(Number(which))
        else if (what === 'slot' && !progress.equipped.includes(spell.id)) {
          progress.equipped[Number(which)] = spell.id
          saveProgress(progress)
          bound(false)
        } else if (what === 'done' || what === 'swap') dialog.close()
      })
      dialog.addEventListener('cancel', (e) => {
        // A loan is only over once it has its place.
        if (dialog.dataset.stage === 'bound' && !loan) return
        e.preventDefault()
        if (dialog.dataset.stage === 'practise') bound(false)
      })
      dialog.addEventListener('close', () => {
        // Browsers let a second Escape through. Neither the reward nor the ad's loan is lost to it.
        if (loan ? !lent : dialog.dataset.stage === 'choose') return dialog.showModal()
        field.stop()
        dialog.remove()
        resolve(lent)
      })

      dialog.dataset.stage = 'choose'
      fill({ right: `<h1>${loan ? 'Borrow one spell for this battle' : 'Take one spell'}</h1><div class="gr-torn">${offered.map(sheet).join('')}</div>` })
      focus(`take ${offered[0].id}`)
    })
  }
}
