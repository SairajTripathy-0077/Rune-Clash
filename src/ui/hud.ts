import '@fontsource-variable/grenze-gotisch'
import './hud.css'
import { MAX_HEALTH, type Cast, DuelEvent, DuelState, MageState, Side } from '../rules/duel.ts'
import type { Tier } from '../rules/rune.ts'
import { ELEMENTS, type Element as Elem, type SpellType } from '../rules/spells.ts'
import type { Countdown, Hud } from '../types.ts'
import { ELEMENT_COLOR, ELEMENT_ICON, TYPE_ICON } from './icons.ts'

const NAMES = ['You', 'Rival']
const title = (word: string) => word[0].toUpperCase() + word.slice(1)
const icon = (path: string, cls = 'mark') => `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true"><path fill-rule="evenodd" d="${path}"/></svg>`
const stone = (e: Elem) => `
  <svg class="stone" data-element="${e}" style="--c:${ELEMENT_COLOR[e]}" viewBox="0 0 64 64" aria-hidden="true">
    <path class="face" d="M32 3L58 17V47L32 61L6 47V17Z"/>
    <path class="rim" d="M32 10L52 21V43L32 54L12 43V21Z"/>
    <path class="glyph" fill-rule="evenodd" transform="translate(14.7 14.7) scale(.54)" d="${ELEMENT_ICON[e]}"/>
    <path class="crack" d="M41 5L29 24L39 33L24 45L29 60M29 24L13 27"/>
  </svg>`

const BADGE = {
  burn: { word: 'Burn', hint: 'Burning: loses 4 health after the next clash', path: ELEMENT_ICON.fire },
  jinx: { word: 'Jinx', hint: 'Jinxed: the next spell is a quarter weaker', path: TYPE_ICON.hex },
}
const SOURCE = { spell: '', reflect: 'Reflected', burn: 'Burn', crumble: 'Crumble' }

const RAYS = Array.from({ length: 16 }, (_, i) => {
  const at = (turn: number, r: number) => `${(Math.sin(turn) * r).toFixed(1)} ${(-Math.cos(turn) * r).toFixed(1)}`
  const a = (i * Math.PI) / 8
  return `M${at(a - 0.07, 22)}L${at(a, i % 2 ? 62 : 98)}L${at(a + 0.07, 22)}Z`
}).join('')

const card = (side: Side, cast: Cast) => {
  if (!cast) return `<div class="card none side${side}"><span class="who">${NAMES[side]}</span><strong>No spell</strong></div>`
  const { spell, tier } = cast
  return `<div class="card side${side}">
    <span class="who">${NAMES[side]}</span>
    <span class="weave">${spell.weave.map(stone).join('')}</span>
    <strong>${spell.name}</strong>
    <span class="type">${icon(TYPE_ICON[spell.type])}${title(spell.type)}</span>
    <span class="tier ${tier}">${WORD[tier]}</span>
    <svg class="break" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M62 -4L48 30L60 42L36 66L46 72L30 104L40 70L30 64L52 41L40 31Z"/></svg>
  </div>`
}

// Who comes out ahead, by the type triangle alone: the HUD is not told about strength at reveal time.
function matchup([a, b]: [Cast, Cast]): { text: string; winner: Side | null } {
  const x = a?.spell.type
  const y = b?.spell.type
  if (!x && !y) return { text: 'No spells', winner: null }
  if (!x || !y) {
    const type = (x ?? y) as SpellType
    return { text: type === 'ward' ? 'Ward stands alone' : `${title(type)} lands unopposed`, winner: x ? 0 : 1 }
  }
  if (x === y) return { text: { strike: 'Strikes collide', ward: 'Wards hold', hex: 'Hexes cross' }[x], winner: null }
  const beats: Record<SpellType, SpellType> = { ward: 'strike', strike: 'hex', hex: 'ward' }
  const winner = beats[x] === y ? 0 : 1
  const type = winner ? y : x
  const text = { ward: 'Ward blocks Strike', strike: 'Strike breaks Hex', hex: 'Hex slips past Ward' }[type]
  return { text, winner }
}

const DECOR: Record<Tier, string> = {
  perfect: `
    <svg class="flare" viewBox="-100 -100 200 200"><path d="${RAYS}"/></svg>
    <svg class="slash" viewBox="0 0 600 140" preserveAspectRatio="none">
      <path fill="#0c0820" d="M0 104L58 70L44 66L132 40L360 22L520 20L600 6L556 40L590 38L540 68L566 72L478 104L300 116L96 122L120 110Z"/>
      <path fill="#e8b04a" d="M20 112L150 126L470 112L150 134ZM180 24L430 4L596 -4L432 14Z"/>
    </svg>`,
  steady: `
    <svg class="plate" viewBox="0 0 600 140" preserveAspectRatio="none">
      <path fill="#0c0820" stroke="#e8b04a" stroke-width="3" d="M96 20H504L570 70L504 120H96L30 70Z"/>
      <path fill="#e8b04a" d="M30 62L42 70L30 78L18 70ZM570 62L582 70L570 78L558 70Z"/>
    </svg>`,
  fizzle: `
    <svg class="plate left" viewBox="0 0 600 140" preserveAspectRatio="none">
      <path d="M70 26L306 20L286 58L312 76L290 122L88 116L52 92L66 74L44 52Z"/>
    </svg>
    <svg class="plate right" viewBox="0 0 600 140" preserveAspectRatio="none">
      <path d="M306 20L530 28L554 56L536 70L560 98L516 118L290 122L312 76L286 58Z"/>
    </svg>
    ${'<i></i>'.repeat(9)}`,
}

const WORD: Record<Tier, string> = { perfect: 'Perfect', steady: 'Steady', fizzle: 'Fizzle' }

export function ready(): void {
  const boot = document.querySelector('#boot')
  if (!boot || boot.classList.contains('done')) return
  boot.classList.add('done')
  setTimeout(() => boot.remove(), 700)
}

export function createHud(root: HTMLElement): Hud {
  const add = (cls: string, html = '', role = '') => {
    const el = document.createElement('div')
    el.className = cls
    el.innerHTML = html
    if (role) el.setAttribute('role', role)
    root.append(el)
    return el
  }
  const plaque = (side: Side) => `
    <section class="plaque side${side}" aria-label="${NAMES[side]}">
      <div class="vitals">
        <span class="name">${NAMES[side]}</span>
        <div class="health"><i class="ghost"></i><i class="fill"></i><b class="hp"></b></div>
      </div>
      <div class="stones" role="img">${ELEMENTS.map(stone).join('')}</div>
      <div class="badges">${Object.entries(BADGE)
        .map(([key, b]) => `<span class="badge ${key}" title="${b.hint}" hidden>${icon(b.path)}${b.word}</span>`)
        .join('')}</div>
    </section>`
  const top = add(
    'top',
    `${plaque(0)}
    <div class="middle">
      <span class="turn"></span>
      <div class="clock" role="timer" hidden><b></b><span class="groove"><i></i></span></div>
      <span class="ruin" hidden>Ruin crumbling</span>
    </div>
    ${plaque(1)}`,
  )
  top.hidden = true
  const said = add('say', '<p></p>', 'status')
  const news = add('sr-only', '', 'status')
  const pops = add('pops')
  pops.setAttribute('aria-hidden', 'true')

  const find = <T extends Element = HTMLElement>(from: ParentNode, selector: string) => from.querySelector<T>(selector)!
  const sides = [...top.querySelectorAll<HTMLElement>('.plaque')].map((el) => ({
    el,
    fill: find<HTMLElement>(el, '.fill'),
    ghost: find<HTMLElement>(el, '.ghost'),
    hp: find<HTMLElement>(el, '.hp'),
    stones: find<HTMLElement>(el, '.stones'),
    health: -1,
  }))
  const turn = find<HTMLElement>(top, '.turn')
  const clock = find<HTMLElement>(top, '.clock')
  const seconds = find<HTMLElement>(clock, 'b')
  const sand = find<HTMLElement>(clock, 'i')
  const ruin = find<HTMLElement>(top, '.ruin')

  function setHealth(side: Side, health: number): void {
    const s = sides[side]
    if (health === s.health) return
    const loss = health < s.health
    const first = s.health < 0
    s.health = health
    // The bar that moves late shows what changed: the pale ghost on damage, the fill on healing.
    const slow = 'transform .5s .4s cubic-bezier(.6, 0, .3, 1)'
    s.fill.style.transition = !first && !loss ? slow : 'none'
    s.ghost.style.transition = !first && loss ? slow : 'none'
    s.fill.style.transform = s.ghost.style.transform = `scaleX(${health / MAX_HEALTH})`
    s.hp.textContent = String(health)
    s.el.classList.toggle('low', health <= 25)
    s.el.classList.remove('struck')
    if (loss && !first) {
      void s.el.offsetWidth
      s.el.classList.add('struck')
    }
  }

  function setSpent(side: Side, spent: Elem[]): void {
    const s = sides[side]
    for (const el of s.stones.children) el.classList.toggle('spent', spent.includes((el as SVGElement).dataset.element as Elem))
    const list = (want: boolean) => ELEMENTS.filter((e) => spent.includes(e) === want).map(title).join(', ') || 'none'
    const label = `Ready: ${list(false)}. Spent: ${list(true)}`
    s.stones.setAttribute('aria-label', label)
    s.stones.title = label
  }

  function setStatus(side: Side, status: Pick<MageState, 'burning' | 'jinxed'>): void {
    find<HTMLElement>(sides[side].el, '.badge.burn').hidden = !status.burning
    find<HTMLElement>(sides[side].el, '.badge.jinx').hidden = !status.jinxed
  }

  // One announcement once the numbers settle, not one per number.
  let settle = 0
  function announceHealth(): void {
    clearTimeout(settle)
    settle = window.setTimeout(() => (news.textContent = `Your health ${sides[0].health}. Rival health ${sides[1].health}.`), 700)
  }

  let time: Countdown | null = null
  let frame = 0
  let shownSecond = -1
  function run(): void {
    if (!time) return
    const left = Math.max(0, time.left)
    sand.style.transform = `scaleX(${Math.min(1, left / time.total)})`
    const whole = Math.ceil(left)
    if (whole !== shownSecond) {
      shownSecond = whole
      seconds.textContent = String(whole)
      clock.classList.toggle('urgent', whole <= 5)
      clock.setAttribute('aria-label', `${whole} seconds left`)
    }
    frame = requestAnimationFrame(run)
  }

  type Box = { left: number; top: number; right: number; bottom: number }
  const taken = new Set<Box>()
  function pop(kind: string, html: string, at: { x: number; y: number }, size = 40): void {
    const el = document.createElement('div')
    el.className = `pop ${kind}`
    el.style.setProperty('--size', `${size}px`)
    el.innerHTML = `<div>${html}</div>`
    pops.append(el)
    const [w, h] = [el.offsetWidth, el.offsetHeight]
    const roof = top.offsetHeight + 16
    const floor = innerHeight - h - 8
    const start = Math.min(floor, Math.max(roof, at.y - h / 2))
    const hit = (b: Box) => [...taken].find((o) => o.left < b.right && o.right > b.left && o.top < b.bottom && o.bottom > b.top)
    // Climb above whatever is already there, then try below, then the next column over.
    const place = (x: number): Box | null => {
      for (const up of [true, false]) {
        const box = { left: x - w / 2, right: x + w / 2, top: start, bottom: start + h }
        for (let other = hit(box); other; other = hit(box)) {
          box.top = up ? other.top - h - 4 : other.bottom + 4
          box.bottom = box.top + h
          if (box.top < roof || box.top > floor) break
        }
        if (!hit(box) && box.top >= roof && box.top <= floor) return box
      }
      return null
    }
    const inside = (x: number) => Math.min(innerWidth - w / 2 - 8, Math.max(w / 2 + 8, x))
    let x = inside(at.x)
    let box: Box | null = null
    for (const shift of [0, -1, 1, -2, 2]) {
      x = inside(at.x + shift * (w + 12))
      if ((box = place(x))) break
    }
    box ??= { left: x - w / 2, right: x + w / 2, top: start, bottom: start + h }
    el.style.left = `${x}px`
    el.style.top = `${box.top}px`
    taken.add(box)
    setTimeout(() => {
      taken.delete(box)
      el.remove()
    }, 1500)
  }

  let shown: HTMLElement | null = null
  let timer = 0
  let faceOff: HTMLElement | null = null
  let faceTimer = 0

  return {
    show(state: DuelState | null) {
      top.hidden = !state
      if (!state) {
        pops.replaceChildren()
        taken.clear()
        faceOff?.remove()
        shown?.remove()
        for (const s of sides) s.health = -1
        return
      }
      turn.textContent = `Turn ${state.turn}`
      ruin.hidden = state.turn < 10
      top.classList.toggle('crumbling', state.turn >= 10)
      const changed = state.mages.some((m, i) => m.health !== sides[i].health)
      state.mages.forEach((m, i) => {
        setHealth(i as Side, m.health)
        setSpent(i as Side, m.spent)
        setStatus(i as Side, m)
      })
      if (changed) announceHealth()
    },
    countdown(next) {
      cancelAnimationFrame(frame)
      time = next
      shownSecond = -1
      clock.hidden = !next
      run()
    },
    verdict(tier, accuracy) {
      const score = accuracy === null ? '' : `${Math.round(accuracy)}%`
      shown?.remove()
      clearTimeout(timer)
      shown = document.createElement('div')
      shown.className = `verdict ${tier}`
      shown.setAttribute('aria-hidden', 'true')
      const letters = [...WORD[tier]].map((c, i) => `<b style="--i:${i}">${c}</b>`).join('')
      shown.innerHTML = `${DECOR[tier]}<p class="word">${tier === 'fizzle' ? letters : WORD[tier]}</p>${score && `<p class="score">${score}</p>`}`
      root.append(shown)
      news.textContent = score ? `${WORD[tier]}, ${score} accuracy` : WORD[tier]
      timer = window.setTimeout(() => shown?.remove(), 1400)
    },

    reveal(casts) {
      faceOff?.remove()
      clearTimeout(faceTimer)
      shown?.remove()
      const { text, winner } = matchup(casts)
      faceOff = add(
        `reveal${winner === null ? ' even' : ` won${winner}`}`,
        `<svg class="burst" viewBox="-100 -100 200 200"><path d="${RAYS}"/></svg>${card(0, casts[0])}<p class="matchup"><span>${text}</span></p>${card(1, casts[1])}`,
      )
      faceOff.setAttribute('aria-hidden', 'true')
      const spoken = casts.map((c, i) => `${NAMES[i]}: ${c ? `${c.spell.name}, ${c.spell.type}, ${c.tier}` : 'no spell'}.`)
      news.textContent = `${spoken.join(' ')} ${text}.`
      faceTimer = window.setTimeout(() => faceOff?.remove(), 1350)
    },
    play(event: DuelEvent, at) {
      if (event.type === 'damage') {
        setHealth(event.side, event.health)
        const label = SOURCE[event.source]
        pop(`damage ${event.source}`, `<b>\u2212${event.amount}</b>${label && `<span>${label}</span>`}`, at, Math.min(88, 34 + event.amount * 1.3))
        announceHealth()
      } else if (event.type === 'heal') {
        setHealth(event.side, event.health)
        pop('heal', `<b>+${event.amount}</b><span>Healed</span>`, at, 46)
        announceHealth()
      } else if (event.type === 'status') {
        find<HTMLElement>(sides[event.side].el, `.badge.${event.status}`).hidden = false
        const b = BADGE[event.status]
        pop(event.status, `${icon(b.path)}<span>${event.status === 'burn' ? 'Set alight' : 'Jinxed'}</span>`, at)
      } else if (event.type === 'drain') {
        const s = find<SVGElement>(sides[event.side].stones, `[data-element="${event.element}"]`)
        setSpent(event.side, [...sides[event.side].stones.querySelectorAll<SVGElement>('.spent')].map((e) => e.dataset.element as Elem).concat(event.element))
        s.classList.add('breaking')
        setTimeout(() => s.classList.remove('breaking'), 700)
        pop('drain', `<i>${stone(event.element)}${stone(event.element)}</i><span>${title(event.element)} drained</span>`, at)
      }
    },
    say(text) {
      said.firstElementChild!.textContent = text
    },
  }
}

export function showFatal(message: string): void {
  document.querySelector('#boot')?.remove()
  const panel = document.createElement('div')
  panel.className = 'fatal'
  panel.setAttribute('role', 'alert')
  panel.innerHTML = '<div><h1>The duel can’t start</h1><p></p><button type="button">Reload</button></div>'
  panel.querySelector('p')!.textContent = message
  panel.querySelector('button')!.addEventListener('click', () => location.reload())
  document.body.append(panel)
}
