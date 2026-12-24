import '@fontsource-variable/grenze-gotisch'
import './grimoire.css'
import { PAGES } from '../rules/fight.ts'
import { GLYPHS, pathLength, recognise, type Point, type Tier } from '../rules/rune.ts'
import { RATE, SPELLS, spellOf, type Spell } from '../rules/spells.ts'
import { saveProgress } from '../save.ts'
import type { GrimoireBook, Sound } from '../types.ts'
import { ELEMENT_COLOR, ELEMENT_ICON, TYPE_ICON } from './icons.ts'

/** Good runes needed to bind a page. The guide fades with each. */
const LESSONS = 3
const WORD: Record<Tier, string> = { perfect: 'Perfect', steady: 'Steady', fizzle: 'Fizzle' }

const icon = (path: string, color = 'currentColor') => `<svg class="gr-icon" viewBox="0 0 64 64" aria-hidden="true"><path fill="${color}" fill-rule="evenodd" d="${path}"/></svg>`
const typeMark = (s: Spell) => icon(TYPE_ICON[s.type])
const inkOf = (s: Spell) => `gr-ink-${s.weave.join('-')}`
const pathOf = (points: Point[]) => 'M' + points.map((p) => `${p.x} ${p.y}`).join('L')
const typeName = (s: Spell) => {
  const name = s.weight === 'normal' ? s.type : `${s.weight} ${s.type}`
  return name[0].toUpperCase() + name.slice(1)
}
const seconds = (ticks: number) => `${Math.round((ticks / RATE) * 100) / 100} s`

const rune = (s: Spell) => `<svg class="gr-rune" viewBox="-70 -70 1140 1140" aria-hidden="true"><path stroke="url(#${inkOf(s)})" d="${pathOf(GLYPHS[s.id])}"/></svg>`

/** Each colour keeps its own stretch of the rune: a long blend of fire and water is grey. */
const INKS = `<svg class="gr-inks" width="0" height="0" aria-hidden="true">${[...new Map(SPELLS.map((s) => [inkOf(s), s.weave]))].map(([id, weave]) => `
  <linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="150" y1="950" x2="850" y2="50">${weave.map((e, i) =>
    `<stop offset="${(i + 0.15) / weave.length}" stop-color="${ELEMENT_COLOR[e]}"/><stop offset="${(i + 0.85) / weave.length}" stop-color="${ELEMENT_COLOR[e]}"/>`).join('')}</linearGradient>`).join('')}</svg>`

const CORNER = '<svg class="gr-corner" viewBox="0 0 60 60" aria-hidden="true"><path d="M3 3H54L46 14L40 12L34 24L24 34L12 40L14 46L3 54Z"/><path d="M8 8H40L8 40Z"/><circle cx="17" cy="17" r="5"/></svg>'

const heading = (s: Spell) => `
  <header class="gr-head">
    <h2>${s.name}</h2>
    <p class="gr-type">${typeMark(s)}<span>${typeName(s)}</span><span class="gr-elements">${s.weave.map((e) => icon(ELEMENT_ICON[e], ELEMENT_COLOR[e])).join('')}
      <span class="sr-only">Woven from ${s.weave.join(' and ')}</span></span></p>
  </header>`

/** Every bar is measured against the largest of its kind, so any two pages can be compared. */
function facts(s: Spell): string {
  const ward = s.type === 'ward'
  const most = (of: (s: Spell) => number) => Math.max(...SPELLS.filter((o) => (o.type === 'ward') === ward).map(of))
  const row = (label: string, of: (s: Spell) => number, value: string) =>
    `<div><dt>${label}</dt><dd><i style="transform:scaleX(${of(s) / most(of)})"></i></dd><dd>${value}</dd></div>`
  return `<dl class="gr-facts">
    ${row(ward ? 'Stops' : 'Damage', (o) => o.power * o.count, s.count > 1 ? `${s.count} x ${s.power}` : `${s.power}`)}
    ${row('Mana', (o) => o.mana, `${s.mana}`)}
    ${row(ward ? 'Goes up in' : 'Rival can read it', (o) => o.windup, seconds(s.windup))}
    ${row(ward ? 'Stands for' : 'Time in the air', (o) => o.flight, seconds(s.flight))}
    ${row('Page rests', (o) => o.rest, seconds(s.rest))}
  </dl>`
}

/** What these six pages cannot deal with, in one line. */
function weakness(equipped: string[]): string {
  const pages = equipped.map(spellOf)
  if (!pages.some((s) => s.extra === 'seal' || (s.type === 'strike' && s.weight === 'quick'))) return 'Nothing here breaks a hex. Bring a quick strike.'
  if (!pages.some((s) => s.type === 'ward')) return 'No ward here. Only your guard will stop strikes.'
  return pages.length < PAGES ? `Room for ${PAGES - pages.length} more.` : ''
}

type Reading = { good: boolean; tier: Tier }

/** A patch of page to draw on. It shows the rune being drawn, takes a stroke, and lays it over the true shape. */
function createField(sound: Pick<Sound, 'slip' | 'verdict'>, onRead: (reading: Reading) => void) {
  const el = document.createElement('div')
  el.className = 'gr-field'
  let spell: Spell | null = null
  let book: Spell[] = []
  let guide = 1
  let line: Point[] = []
  let pen: number | null = null
  let timer = 0

  const part = <T extends Element>(name: string) => el.querySelector<T>(`.gr-${name}`)!

  function rest(): void {
    clearTimeout(timer)
    pen = null
    el.dataset.state = 'rest'
    part('verdict').textContent = ''
    part('line').setAttribute('d', '')
  }

  /** guide: 1 shows the rune being drawn, less leaves a fading trace, 0 leaves nothing. */
  function show(next: Spell, others: string[], strength: number): void {
    spell = next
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
        <path class="gr-true" stroke="url(#${inkOf(next)})" d="${d}"/>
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
    part('verdict').innerHTML = found && !mine ? `<b>Fizzle</b> That reads as ${book[found.page].name}.` : `<b>${WORD[tier]}</b>${found ? ` ${Math.round(found.accuracy)} of 100` : ' Follow the shape.'}`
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
  dialog.innerHTML = `${INKS}
    <div class="gr-table">
      <div class="gr-offer"></div>
      <div class="gr-book">
        ${CORNER.repeat(4)}<i class="gr-ribbon"></i>
        <section class="gr-page gr-left"></section>
        <section class="gr-page gr-right"></section>
      </div>
      <div class="gr-strip"></div>
    </div>`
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
    const buttons = [...dialog.querySelectorAll('button')].filter((b) => b.offsetWidth)
    ;(buttons.find((b) => b.dataset.do === name) ?? buttons.find((b) => b.classList.contains('gr-main')) ?? buttons[0])?.focus({ preventScroll: true })
  }

  root.append(dialog)
  dialog.showModal()
  return { dialog, part, fill, focus }
}

/** The six pages for the next duel. swap: tapping one trades it for this spell. */
function strip(equipped: string[], chosen: string | null, swap: Spell | null): string {
  const slots = Array.from({ length: PAGES }, (_, i) => {
    const s = equipped[i] ? spellOf(equipped[i]) : null
    if (!s) return `<li><span class="gr-slot gr-empty"><span class="gr-number">${i + 1}</span>Empty</span></li>`
    return `<li><button type="button" class="gr-slot" data-do="slot ${i}" aria-current="${s.id === chosen}" aria-label="${swap ? `Swap ${s.name} for ${swap.name}` : `Page ${i + 1}: ${s.name}, ${typeName(s)}`}">
      <span class="gr-number">${i + 1}</span>${rune(s)}<span class="gr-name">${s.name}</span>${typeMark(s)}</button></li>`
  }).join('')
  const warning = weakness(equipped)
  return `<p class="gr-note" role="status">${swap ? `Which page makes room for ${swap.name}?` : `<b>For your next duel</b> <span>${warning}</span>`}</p><ol class="gr-slots${swap ? ' gr-swapping' : ''}">${slots}</ol>`
}

export function createGrimoire(root: HTMLElement, sound: Pick<Sound, 'press' | 'learned' | 'slip' | 'verdict'>): GrimoireBook {
  return {
    browse(progress) {
      return new Promise((resolve) => {
        const { dialog, part, fill, focus } = openBook(root, 'Your grimoire')
        const field = createField(sound, () => {})
        let chosen = spellOf(progress.equipped[0])
        let swapping = false

        const list = () => fill({
          left: `<header class="gr-head"><h1>Grimoire</h1><p>${progress.known.length} of ${SPELLS.length} pages</p></header>
            <ul class="gr-list">${SPELLS.map((s, i) => {
              if (!progress.known.includes(s.id)) return `<li class="gr-stub" style="--i:${i % 3}"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M2 2H38L31 14L43 25L30 37L37 52L24 63L33 78L20 88L24 98H2Z"/></svg><span class="sr-only">A page is missing here</span></li>`
              const place = progress.equipped.indexOf(s.id)
              return `<li><button type="button" class="gr-cell" data-do="spell ${s.id}" aria-current="${s === chosen}" aria-label="${s.name}, ${typeName(s)}${place < 0 ? '' : `, page ${place + 1} for the next duel`}">
                ${place < 0 ? '' : `<span class="gr-number">${place + 1}</span>`}${rune(s)}<span class="gr-name">${typeMark(s)}${s.name}</span></button></li>`
            }).join('')}</ul>`,
        })
        const bar = () => fill({ strip: strip(progress.equipped, chosen.id, swapping ? chosen : null) })
        const actions = () => {
          const place = progress.equipped.indexOf(chosen.id)
          const button = (name: string, text: string, off = false, kind = '') => `<button type="button" class="gr-button ${kind}" data-do="${name}"${off ? ' disabled' : ''}>${text}</button>`
          fill({
            actions: swapping ? button('swap', 'Never mind')
              : place < 0 ? button('equip', progress.equipped.length < PAGES ? 'Bring to the duel' : 'Swap into the duel', false, 'gr-main')
              : button('earlier', 'Earlier', place === 0) + button('drop', 'Leave behind', progress.equipped.length === 1) + button('later', 'Later', place === progress.equipped.length - 1),
          })
        }
        const page = () => {
          fill({
            right: `<button type="button" class="gr-button gr-back" data-do="back">Back</button>${heading(chosen)}
              <div class="gr-body"><div class="gr-patch"></div><div class="gr-side"><p class="gr-text">${chosen.text}</p>${facts(chosen)}</div></div>
              <div class="gr-actions"></div>`,
          })
          part('patch').append(field.el)
          field.show(chosen, progress.equipped, 1)
          actions()
        }
        const change = () => {
          saveProgress(progress)
          list()
          bar()
          actions()
        }
        const move = (by: number) => {
          const { equipped } = progress
          const from = equipped.indexOf(chosen.id)
          ;[equipped[from], equipped[from + by]] = [equipped[from + by], equipped[from]]
          change()
        }
        const choose = (id: string) => {
          chosen = spellOf(id)
          swapping = false
          list()
          page()
          bar()
          dialog.dataset.page = 'right'
        }

        dialog.addEventListener('click', (e) => {
          const [what, which] = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do?.split(' ') ?? []
          if (what === 'close') dialog.close()
          else if (what === 'back') {
            dialog.dataset.page = 'left'
            focus(`spell ${chosen.id}`)
          } else if (what === 'spell') choose(which)
          else if (what === 'slot' && !swapping) choose(progress.equipped[Number(which)])
          else if (what === 'slot') {
            progress.equipped[Number(which)] = chosen.id
            swapping = false
            change()
          } else if (what === 'swap' || (what === 'equip' && progress.equipped.length === PAGES)) {
            swapping = !swapping
            bar()
            actions()
            if (swapping) focus('slot 0')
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
          field.stop()
          dialog.remove()
          resolve()
        })

        dialog.dataset.stage = 'browse'
        dialog.dataset.page = 'left'
        part('table').insertAdjacentHTML('beforeend', '<button type="button" class="gr-button gr-close" data-do="close">Close the book</button>')
        list()
        page()
        bar()
        focus(`spell ${chosen.id}`)
      })
    },

    learn(progress, offered) {
      if (!offered.length) return Promise.resolve()
      return new Promise((resolve) => {
        const { dialog, part, fill, focus } = openBook(root, 'A page for your grimoire')
        let spell = offered[0]
        let lessons = 0
        let mastered = false
        const field = createField(sound, ({ good }) => {
          // A slip brings the guide back a step, never a lesson already earned.
          if (good) lessons++
          if (lessons === LESSONS) bound(true)
          else lesson(good ? 1 - lessons / (LESSONS - 1) : 1)
        })

        const lesson = (guide: number) => {
          fill({
            seals: `${Array.from({ length: LESSONS }, (_, i) => `<i class="${i < lessons ? 'gr-sealed' : ''}"></i>`).join('')}
              <span>${guide === 1 ? 'Trace it.' : guide ? 'Again, with less help.' : 'Now from memory.'}</span>`,
          })
          field.show(spell, progress.equipped, guide)
        }

        const practise = () => {
          dialog.dataset.stage = 'practise'
          dialog.dataset.page = 'right'
          fill({
            left: `${heading(spell)}<p class="gr-text">${spell.text}</p>${facts(spell)}`,
            right: `<p class="gr-title">Draw ${spell.name}</p><div class="gr-patch"></div><p class="gr-seals" role="status"></p>
              <div class="gr-actions"><button type="button" class="gr-button" data-do="skip">Practise later</button></div>`,
          })
          part('patch').append(field.el)
          lesson(1)
          focus('skip')
        }

        const bound = (drawn: boolean) => {
          dialog.dataset.stage = 'bound'
          dialog.dataset.page = 'right'
          field.stop()
          if (drawn) {
            mastered = true
            sound.learned()
          }
          const place = progress.equipped.indexOf(spell.id)
          const swap = place < 0 ? spell : null
          fill({
            right: `<p class="gr-title">${spell.name}</p>
              <div class="gr-bound${drawn ? ' gr-flourish' : ''}"><svg class="gr-rays" viewBox="-100 -100 200 200" aria-hidden="true"><path d="${Array.from({ length: 20 }, (_, i) => {
                const p = (turn: number, r: number) => `${(Math.sin(turn) * r).toFixed(1)} ${(-Math.cos(turn) * r).toFixed(1)}`
                const a = (i * Math.PI) / 10
                return `M${p(a - 0.035, 62)}L${p(a, i % 2 ? 78 : 96)}L${p(a + 0.035, 62)}Z`
              }).join('')}"/><circle r="58"/></svg>${rune(spell)}</div>
              <p class="gr-text" role="status">${mastered ? 'Bound into your grimoire.' : 'Practise it in your grimoire any time.'}
                ${swap ? '' : `It is page ${place + 1} for your next duel.`}</p>
              <div class="gr-actions"><button type="button" class="gr-button gr-main" data-do="done">${swap ? 'Keep my six pages' : 'Close the book'}</button></div>`,
            strip: strip(progress.equipped, spell.id, swap),
          })
          focus('done')
        }

        dialog.addEventListener('click', (e) => {
          const [what, which] = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do?.split(' ') ?? []
          if (what === 'take' && dialog.dataset.stage === 'choose') {
            spell = spellOf(which)
            // Saved at once, so closing the tab during the lesson never loses the page.
            progress.known.push(spell.id)
            if (progress.equipped.length < PAGES) progress.equipped.push(spell.id)
            saveProgress(progress)
            dialog.dataset.stage = 'taken'
            dialog.querySelector(`[data-do="${what} ${which}"]`)!.classList.add('gr-flying')
            setTimeout(() => { if (dialog.open) practise() }, 480)
          } else if (what === 'skip') bound(false)
          else if (what === 'slot' && !progress.equipped.includes(spell.id)) {
            progress.equipped[Number(which)] = spell.id
            saveProgress(progress)
            bound(false)
          } else if (what === 'done') dialog.close()
        })
        dialog.addEventListener('cancel', (e) => {
          if (dialog.dataset.stage === 'bound') return
          e.preventDefault()
          if (dialog.dataset.stage === 'practise') bound(false)
        })
        dialog.addEventListener('close', () => {
          // Browsers let a second Escape through. The reward is not lost to it.
          if (dialog.dataset.stage === 'choose') return dialog.showModal()
          field.stop()
          dialog.remove()
          resolve()
        })

        dialog.dataset.stage = 'choose'
        fill({
          offer: `<h1>Take one page</h1><div class="gr-torn">${offered.map((s, i) => `
            <button type="button" class="gr-sheet" style="--i:${i}" data-do="take ${s.id}">
              <span class="gr-title">${s.name}</span><span class="gr-type">${typeMark(s)}${typeName(s)}</span>${rune(s)}<span class="gr-text">${s.text}</span>
            </button>`).join('')}</div>`,
        })
        focus(`take ${offered[0].id}`)
      })
    },
  }
}
