import './weave.css'
import { legalSpells, type DuelState } from '../rules/duel.ts'
import { ELEMENTS, type Element, type Spell, type SpellType } from '../rules/spells.ts'
import type { Countdown } from '../types.ts'
import { ELEMENT_COLOR, ELEMENT_ICON, TYPE_ICON } from './icons.ts'

const TYPES: [SpellType, string, string][] = [
  ['strike', 'Strike', 'Strikes'],
  ['ward', 'Ward', 'Wards'],
  ['hex', 'Hex', 'Hexes'],
]
const MATCHUP: Record<SpellType, string> = {
  strike: 'Breaks hexes. Blocked by wards.',
  ward: 'Blocks strikes. Hexes slip through.',
  hex: 'Slips past wards. Broken by strikes.',
}

function effect({ type, extra }: Spell): string {
  switch (extra) {
    case 'burn': return type === 'ward' ? 'Burns them for 4 if they strike it.' : 'Burns them for 4 more next turn.'
    case 'heal': return 'Heals you for 8, unless a hex gets in.'
    case 'jinx': return 'Their next spell is a quarter weaker.'
    case 'drain': return 'Takes one more element from them.'
    case 'reflect': return 'Throws back all the damage it stops.'
    case null: return type === 'ward' ? 'Throws back half the damage it stops.' : 'Pure power, nothing extra.'
  }
}

const cap = (word: string) => word[0].toUpperCase() + word.slice(1)
const icon = (path: string) => `<svg class="loom-icon" viewBox="0 0 64 64" aria-hidden="true"><path fill-rule="evenodd" d="${path}"/></svg>`

const medallion = (e: Element) => `
<svg class="loom-medal" viewBox="0 0 100 100" aria-hidden="true">
  <circle class="loom-focus" cx="50" cy="52" r="48"/>
  <circle class="loom-brass" cx="50" cy="52" r="43"/>
  <path class="loom-shine" d="M14 62A38.5 38.5 0 0 1 72 20"/>
  <circle class="loom-notches" cx="50" cy="52" r="38"/>
  <circle class="loom-well" cx="50" cy="52" r="32"/>
  <circle class="loom-heat" cx="50" cy="52" r="32"/>
  <g transform="translate(27.6 28.6) scale(.7)" fill-rule="evenodd">
    <path class="loom-glyph" d="${ELEMENT_ICON[e]}"/>
    <path class="loom-glint" d="${ELEMENT_ICON[e]}"/>
  </g>
  <path class="loom-crack" d="M30 24L42 40L36 50L49 62L44 82M42 40L56 36"/>
  <path class="loom-eye" d="M50 1L59 10L50 19L41 10Z"/>
</svg>`

/** The player's choice of spell for this turn. null: time ran out. */
export function chooseWeave(parent: HTMLElement, state: DuelState, time: Countdown, onChange: (weave: Element[]) => void): Promise<Spell | null> {
  const me = state.mages[0]
  const legal = legalSpells(state, 0)
  const ready = ELEMENTS.filter((e) => !me.spent.includes(e))
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const picks: Element[] = []

  const match = (weave: Element[]) => legal.find((s) => s.weave.join() === ELEMENTS.flatMap((e) => weave.filter((w) => w === e)).join())
  const spell = () => match(picks)

  const theirs = legalSpells(state, 1)
  const counts = TYPES.map(([type, one, many]) => {
    const n = theirs.filter((s) => s.type === type).length
    return `<span class="loom-count${n ? '' : ' loom-none'}">${icon(TYPE_ICON[type])}${n || 'No'} ${n === 1 ? one : many}</span>`
  }).join(' ')

  const loom = document.createElement('div')
  loom.className = 'loom'
  loom.innerHTML = `
    <svg class="loom-threads" aria-hidden="true"></svg>
    <div class="loom-spell loom-frame" role="status" aria-atomic="true"></div>
    <div class="loom-beads" role="group" aria-label="Your weave">${'<button type="button" class="loom-bead"></button>'.repeat(3)}</div>
    <div class="loom-talismans" role="group" aria-label="Elements">${ELEMENTS.map((e, i) => `
      <button type="button" class="loom-talisman" style="--c:${ELEMENT_COLOR[e]}" aria-keyshortcuts="${i + 1}">
        ${medallion(e)}<kbd class="loom-key" aria-hidden="true">${i + 1}</kbd><span class="loom-label"></span>
      </button>`).join('')}
    </div>
    <div class="loom-rival loom-frame"><span class="loom-they">They can cast</span> ${
      theirs.length === 1 ? `<span class="loom-count">${icon(TYPE_ICON[theirs[0].type])}only ${theirs[0].name}</span>` : counts}</div>
    <div class="loom-commit">
      <p class="loom-cost loom-frame" id="loom-cost" role="status"></p>
      <button type="button" class="loom-draw" aria-describedby="loom-cost" aria-keyshortcuts="Enter">Draw the rune</button>
    </div>`
  const find = <T extends HTMLElement>(name: string) => [...loom.querySelectorAll<T>(`.loom-${name}`)]
  const threads = loom.querySelector('.loom-threads')!
  const [panel] = find('spell')
  const [cost] = find('cost')
  const [draw] = find<HTMLButtonElement>('draw')
  const beads = find<HTMLButtonElement>('bead')
  const talismans = find<HTMLButtonElement>('talisman')

  function describe(): string {
    const made = spell()
    if (made) {
      const power = me.jinxed ? Math.floor((made.power * 75) / 100) : made.power
      const notes = [made.type === 'hex' && `hits for ${Math.floor(power / 2)}`, me.jinxed && 'jinxed'].filter(Boolean).join(', ')
      return `<strong class="loom-name">${made.name}</strong>
        <p class="loom-type">${icon(TYPE_ICON[made.type])}${cap(made.type)} <span class="loom-power">Power ${power}${notes && ` (${notes})`}</span></p>
        <p>${effect(made)}</p>
        <p>${MATCHUP[made.type]}</p>`
    }
    if (picks.length) {
      return `<strong class="loom-name">${cap(picks[0])} and...</strong>
        <p>${ready.length === 1 ? 'Tap it once more.' : `Pick a second element, or ${cap(picks[0])} again.`}</p>`
    }
    if (ready.length === 1) return `<strong class="loom-name">Only ${cap(ready[0])} is ready</strong><p>Tap it twice.</p>`
    const { strike, ward, hex } = TYPE_ICON
    return `<strong class="loom-name">Pick two elements</strong>
      <p class="loom-rule">${icon(strike)}Strike breaks ${icon(hex)}Hex</p>
      <p class="loom-rule">${icon(hex)}Hex slips past ${icon(ward)}Ward</p>
      <p class="loom-rule">${icon(ward)}Ward blocks ${icon(strike)}Strike</p>`
  }

  function drawThreads(): void {
    const { offsetWidth: w, offsetHeight: h } = loom
    threads.setAttribute('viewBox', `0 0 ${w} ${h}`)
    threads.innerHTML = picks.map((e, i) => {
      const from = talismans[ELEMENTS.indexOf(e)]
      const x0 = from.offsetLeft + from.offsetWidth / 2
      const y0 = from.offsetTop + 8
      const x1 = beads[i].offsetLeft + beads[i].offsetWidth / 2
      const y1 = beads[i].offsetTop + beads[i].offsetHeight / 2
      // Two strands bowing opposite ways, so they cross like a twisted cord.
      const strand = (bow: number) => `M${x0} ${y0}C${x0 + bow} ${y0 - 46} ${x1 + (x0 - x1) * 0.5 - bow} ${y1 + 6} ${x1} ${y1}`
      return `<g class="${i === picks.length - 1 ? 'loom-new' : ''}" style="--c:${ELEMENT_COLOR[e]};transform-origin:${x0}px ${y0}px">
        <path class="loom-glow" d="${strand(0)}"/><path class="loom-strand" d="${strand(16)}"/><path class="loom-strand" d="${strand(-16)}"/><path class="loom-core" d="${strand(0)}"/></g>`
    }).join('')
  }

  function show(): void {
    const made = spell()
    panel.innerHTML = describe()
    panel.classList.toggle('loom-made', !!made)

    const grand = legal.filter((s) => s.weave.length === 3)
    const third = new Set(picks).size === picks.length && grand.some((s) => picks.every((e) => s.weave.includes(e)))
    beads.forEach((bead, i) => {
      const e = picks[i]
      bead.hidden = i === 2 && !grand.length
      bead.disabled = !e
      bead.classList.toggle('loom-off', i === 2 && !third)
      bead.style.setProperty('--c', e ? ELEMENT_COLOR[e] : '')
      bead.innerHTML = e ? icon(ELEMENT_ICON[e]) : i === 2 ? '<b>+</b>' : ''
      bead.ariaLabel = e ? `Remove ${cap(e)}` : i === 2 ? 'Optional third element' : 'Empty'
    })

    talismans.forEach((talisman, i) => {
      const e = ELEMENTS[i]
      const spent = me.spent.includes(e)
      const next = picks.length ? match([...picks, e]) : undefined
      const chosen = picks.includes(e)
      const open = !spent && (!picks.length || !!next)
      talisman.classList.toggle('loom-spent', spent)
      talisman.classList.toggle('loom-chosen', chosen)
      talisman.classList.toggle('loom-off', !open && !chosen && !spent)
      talisman.ariaDisabled = String(!open && !chosen)
      talisman.querySelector('.loom-label')!.innerHTML =
        spent ? 'Ready next turn' : next ? `${icon(TYPE_ICON[next.type])}<span>${next.name}</span>` : chosen ? 'Take back' : cap(e)
      talisman.ariaLabel = spent ? `${cap(e)}, spent. Ready next turn`
        : next ? `${cap(e)}, makes ${next.name}, ${cap(next.type)}` : chosen ? `Take back ${cap(e)}` : cap(e)
    })

    const names = made ? [...new Set(made.weave)] : []
    const left = ELEMENTS.filter((e) => !names.includes(e))
    const warn = left.length === 1
    cost.classList.toggle('loom-warn', warn)
    cost.classList.toggle('loom-blank', !made)
    cost.textContent = !made ? '\u00a0' : warn
      ? `Only ${cap(left[0])} left next turn!`
      : `Next turn: no ${names.map(cap).join(' or ')}`
    draw.ariaDisabled = String(!made)
    drawThreads()
  }

  return new Promise((resolve) => {
    const listeners = new AbortController()
    const { signal } = listeners
    const watch = setInterval(() => { if (time.left <= 0) finish(null) }, 50)

    function finish(result: Spell | null): void {
      if (signal.aborted) return
      listeners.abort()
      clearInterval(watch)
      loom.inert = true
      loom.classList.add('loom-gone')
      setTimeout(() => loom.remove(), 180)
      resolve(result)
    }

    function refuse(button: HTMLElement): void {
      if (!calm) button.animate({ transform: ['translateX(-5px)', 'translateX(5px)', 'translateX(-2px)', 'none'] }, 180)
    }

    function change(): void {
      show()
      onChange([...picks])
    }

    function tap(i: number): void {
      const e = ELEMENTS[i]
      if (!me.spent.includes(e) && (!picks.length || match([...picks, e]))) picks.push(e)
      else if (picks.includes(e)) picks.splice(picks.lastIndexOf(e), 1)
      else return refuse(talismans[i])
      change()
    }

    function remove(i: number): void {
      const [e] = picks.splice(i, 1)
      const focused = document.activeElement === beads[i]
      change()
      if (focused && beads[i].disabled) talismans[ELEMENTS.indexOf(e)].focus({ preventScroll: true })
    }

    function confirm(): void {
      const made = spell()
      if (time.left <= 0) finish(null)
      else if (made) finish(made)
      else refuse(draw)
    }

    talismans.forEach((t, i) => t.addEventListener('click', () => tap(i), { signal }))
    beads.forEach((b, i) => b.addEventListener('click', () => remove(i), { signal }))
    draw.addEventListener('click', confirm, { signal })
    addEventListener('resize', drawThreads, { signal })
    addEventListener('keydown', (event) => {
      const at = event.target as HTMLElement
      // Keys typed in a dialog or on another button are not for the loom.
      if (document.querySelector('dialog[open]') || (at !== document.body && !loom.contains(at))) return
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]
      if (/^[1-4]$/.test(event.key)) tap(Number(event.key) - 1)
      else if (event.key === 'Backspace') { if (picks.length) remove(picks.length - 1) }
      // Before a spell is made, and on a bead, Enter presses the focused button as usual.
      else if (event.key === 'Enter' && spell() && !beads.includes(at as HTMLButtonElement)) confirm()
      else if (step) {
        const stops = [...beads, ...talismans, draw].filter((b) => !b.disabled && !b.hidden)
        const from = stops.indexOf(at as HTMLButtonElement)
        stops[from < 0 ? beads.filter((b) => !b.disabled).length : (from + step + stops.length) % stops.length].focus({ preventScroll: true })
      } else return
      event.preventDefault()
    }, { signal })

    parent.append(loom)
    show()
    if (time.left <= 0) return finish(null)
    talismans[ELEMENTS.indexOf(ready[0])].focus({ preventScroll: true })
  })
}

