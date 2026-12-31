// Everything shown over a duel: two mages in a few thin lines, the player's spells, and what the rival is up to.
import '@fontsource-variable/grenze-gotisch'
import './hud.css'
import { FULL, parryTicks, type Fight, type FightEvent, type Fighter, type Side } from '../rules/fight.ts'
import { GLYPHS } from '../rules/rune.ts'
import { RATE, spellOf, type Spell, type SpellType } from '../rules/spells.ts'
import type { Hud, ScreenPoint } from '../types.ts'
import { ELEMENT_COLOR, ELEMENT_ICON, ink, TYPE_ICON } from './icons.ts'
import { kindOf } from './words.ts'

/** Ticks before landing from which the block ring is shown. */
const WARNING = 60

const icon = (path: string, cls: string) => `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true"><path fill-rule="evenodd" d="${path}"/></svg>`
// Each type has its own silhouette, so it reads before the icon inside it does.
const SHAPE: Record<SpellType, string> = {
  strike: 'M0-50L50 0L0 50L-50 0Z',
  ward: 'M-41-42H41V4C41 27 22 41 0 49C-22 41-41 27-41 4Z',
  hex: 'M0-43A43 43 0 1 1-.1-43Z',
}
const shape = (type: SpellType, cls: string) => `<svg class="${cls}" viewBox="-50 -50 100 100" aria-hidden="true"><path d="${SHAPE[type]}"/></svg>`

/** The rune, small and in the colours of its elements, is what marks a spell. */
const rune = (spell: Spell) =>
  `<svg class="rune" viewBox="-70 -70 1140 1140" aria-hidden="true">${ink(`hud-${spell.id}`, spell.weave)}<path stroke="url(#hud-${spell.id})" d="M${GLYPHS[spell.id].map((p) => `${p.x} ${p.y}`).join('L')}"/></svg>`

export function ready(): void {
  const boot = document.querySelector('#boot')
  if (!boot || boot.classList.contains('done')) return
  boot.classList.add('done')
  setTimeout(() => boot.remove(), 700)
}

function add(parent: Element, cls: string, html = ''): HTMLElement {
  const el = document.createElement('div')
  el.className = cls
  el.innerHTML = html
  parent.append(el)
  return el
}

/** Writes a share of 0-1 to the page, in hundredths, and only when it changed. */
function gauge(write: (share: number) => void): (share: number) => void {
  let shown = -1
  return (share) => {
    const now = Math.floor(Math.max(0, Math.min(1, share)) * 100) / 100
    if (now !== shown) write((shown = now))
  }
}

type Page = { el: HTMLElement; line: HTMLElement; spell: Spell; state: string; done: number }

function page(parent: Element, spell: Spell): Page {
  const el = add(parent, 'page', `${rune(spell)}<span>${spell.name}</span><i></i>`)
  el.title = `${spell.name}: ${kindOf(spell)}, ${spell.mana} mana`
  return { el, line: el.querySelector('i')!, spell, state: '', done: -1 }
}

function updatePage(p: Page, f: Fighter, index: number, now: number): void {
  const wait = Math.max(0, f.ready[index] - now)
  const state = f.casting?.spell === p.spell.id ? 'wound' : wait ? 'resting' : f.mana < p.spell.mana * RATE ? 'poor' : 'ready'
  if (state !== p.state) {
    if (p.state) p.el.classList.remove(p.state)
    p.el.classList.add((p.state = state))
  }
  const done = state === 'resting' ? 1 - Math.ceil(Math.min(1, wait / p.spell.rest) * 100) / 100 : 0
  if (done !== p.done) p.line.style.transform = `scaleX(${(p.done = done)})`
}

export function createHud(root: HTMLElement): Hud {
  const top = add(root, 'fight')
  top.hidden = true
  const sides = ([0, 1] as const).map((side) => {
    const el = add(
      top,
      `plaque side${side}`,
      `<div class="who"><span class="name"></span><i class="focus" title="Focus"><i></i></i></div>
      <div class="line health" role="img"><i class="ghost"></i><i class="fill"></i></div>
      <div class="line mana" title="Mana"><i></i></div>
      <div class="line guard" title="Block"><i></i></div>
      <div class="who"><span class="burn" hidden>Burning</span><span class="jinx" hidden>Jinxed</span></div>`,
    )
    const find = (s: string) => el.querySelector<HTMLElement>(s)!
    /** A line that fades away while it is full: then it says nothing. */
    const thin = (name: string) => {
      const line = find(name), fill = find(`${name} i`)
      return gauge((v) => {
        fill.style.transform = `scaleX(${v})`
        line.classList.toggle('whole', v === 1)
      })
    }
    const focus = find('.focus'), core = find('.focus i')
    return {
      el,
      name: find('.name'),
      healthBar: find('.health'),
      red: find('.fill'),
      ghost: find('.ghost'),
      mana: thin('.mana'),
      guard: thin('.guard'),
      focus: gauge((v) => {
        core.style.transform = `scale(${v})`
        focus.classList.toggle('full', v === 1)
      }),
      burn: find('.burn'),
      jinx: find('.jinx'),
      health: -1,
      full: 100,
    }
  })
  const book = add(top, 'book mine')
  let pages: Page[] = []

  // Over the rival's head. One badge per type is built now and shown by class, so nothing is made mid-fight.
  const tell = add(
    top,
    'tell',
    `${(['strike', 'ward', 'hex'] as const).map((t) => `<div class="badge ${t}">${shape(t, 'closing')}${shape(t, 'plate')}${icon(TYPE_ICON[t], 'glyph')}</div>`).join('')}
    <b class="veil">?</b><p><span class="weave"></span><span class="what"></span></p>`,
  )
  const closing = [...tell.querySelectorAll<SVGElement>('.closing')]
  const weave = tell.querySelector<HTMLElement>('.weave')!
  const what = tell.querySelector<HTMLElement>('.what')!

  // Over the player. A shield can be blocked, the circle of a hex can't.
  const block = add(top, 'block', `${(['ward', 'hex'] as const).map((t) => `<div class="aim ${t}">${shape(t, 'closing')}${shape(t, 'target')}</div>`).join('')}<p></p>`)
  const blockRings = [...block.querySelectorAll<SVGElement>('.closing')]
  const blockWord = block.querySelector('p')!

  const edge = add(top, 'edge')
  top.prepend(edge) // under the lines, which must stay readable
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const stalled = add(top, 'stalled')
  stalled.setAttribute('role', 'status')
  const words = [add(root, 'word side0'), add(root, 'word side1'), add(root, 'word drawn')]
  const pops = add(root, 'pops')
  pops.setAttribute('aria-hidden', 'true')
  const shouted = add(root, 'shout')
  const news = add(root, 'sr-only')
  news.setAttribute('role', 'status')

  let width = innerWidth
  let height = innerHeight
  addEventListener('resize', () => ([width, height] = [innerWidth, innerHeight]))

  let veiled = false
  let told = ''
  let tellAt = ''
  let tellScale = -1
  let blockState = ''
  let blockAt = ''
  let blockScale = -1
  const popped: [number, number] = [0, 0]
  const fading = new Map<HTMLElement, number>()

  /** Restart a one-off animation and clear the text when it is over. */
  function flash(el: HTMLElement, word: string, ms: number, cls = ''): void {
    el.innerHTML = `<span class="${cls}">${word}</span>`
    clearTimeout(fading.get(el))
    fading.set(el, window.setTimeout(() => (el.innerHTML = ''), ms))
  }
  /** slot: beside a mage, or over the spells for what the player has just drawn. */
  const say = (slot: 0 | 1 | 2, word: string, cls = '') => flash(words[slot], word, 1000, cls)

  /** The player is hurt: red closes in from the edges of the screen, and a phone shudders. force 0-1. */
  function wince(force: number): void {
    for (const old of edge.getAnimations()) old.cancel()
    edge.animate({ opacity: [(0.35 + 0.65 * force) * (calm.matches ? 0.5 : 1), 0], transform: [calm.matches ? 'none' : 'scale(1)', calm.matches ? 'none' : 'scale(1.25)'] }, { duration: 260 + 340 * force, easing: 'ease-out' })
    buzz(25 + 95 * force)
  }
  const buzz = (ms: number) => { if (!calm.matches) navigator.vibrate?.(ms) }

  function pop(side: Side, text: string, at: ScreenPoint, size: number, cls = ''): void {
    const [dx, dy] = [[0, 8], [44, -4], [-44, -4], [22, 36]][popped[side]++ % 4]
    const el = add(pops, `pop ${cls}`, `<b>${text}</b>`)
    el.style.fontSize = `${size}px`
    el.style.transform = `translate(${Math.round(at.x + dx)}px, ${Math.round(at.y + dy + (side ? height * 0.09 : 0))}px)` // the rival's are lower, clear of the sign above their head
    setTimeout(() => el.remove(), 800)
  }

  function health(side: Side, value: number, full = sides[side].full): void {
    const s = sides[side]
    if (value === s.health && full === s.full) return
    const loss = value < s.health
    const first = s.health < 0
    s.health = value
    s.full = full
    // The bar that moves late shows what changed: the pale ghost on damage, the fill on healing.
    const slow = 'transform .4s .35s cubic-bezier(.6, 0, .3, 1)'
    s.red.style.transition = !first && !loss ? slow : 'none'
    s.ghost.style.transition = !first && loss ? slow : 'none'
    s.red.style.transform = s.ghost.style.transform = `scaleX(${value / full})`
    s.healthBar.setAttribute('aria-label', `${s.name.textContent} health ${value} of ${full}`)
    s.el.classList.toggle('low', value <= full / 4)
  }

  function updateTell(fight: Fight, head: ScreenPoint): void {
    const f = fight.fighters[1]
    const casting = f.casting
    const state = casting && !veiled ? casting.spell : casting || f.drawing ? 'veiled' : ''
    if (state !== told) {
      told = state
      tell.className = 'tell'
      if (state === 'veiled') tell.classList.add('veiled')
      else if (state) {
        const spell = spellOf(state)
        tell.classList.add(spell.type, spell.weight)
        weave.innerHTML = spell.weave.map((e) => `<i style="color:${ELEMENT_COLOR[e]}">${icon(ELEMENT_ICON[e], '')}</i>`).join('')
        what.textContent = spell.name
        news.textContent = `Rival casts ${spell.name}, ${kindOf(spell)}`
      }
      if (state) tell.classList.add('on')
    }
    if (!state) return
    // Its name must stay clear of the head, and the sign itself of the top edge.
    const at = `translate(${Math.round(Math.max(80, Math.min(width - 80, head.x)))}px, ${Math.round(Math.max(height < 500 ? 56 : width < height ? 210 : 86, head.y - (height < 500 ? 74 : 106)))}px)`
    if (at !== tellAt) tell.style.transform = tellAt = at
    if (!casting) return
    const progress = Math.min(1, (fight.tick - casting.from) / Math.max(1, casting.until - casting.from))
    const scale = Math.round((1 + (1 - progress) * 1.3) * 100) / 100
    if (scale === tellScale) return
    tellScale = scale
    for (const ring of closing) ring.style.transform = `scale(${scale})`
  }

  function updateBlock(fight: Fight, head: ScreenPoint, lead: number): void {
    let shot = null
    for (const s of fight.shots) if (s.side === 1 && s.lands - fight.tick - lead <= WARNING && (!shot || s.lands < shot.lands)) shot = s
    let state = ''
    let left = 0
    if (shot) {
      left = Math.max(0, shot.lands - fight.tick - lead)
      const hex = spellOf(shot.spell).type === 'hex'
      state = hex ? 'on hex' : left <= parryTicks(fight.fighters[0], shot.rally) ? 'on strike now' : 'on strike'
    }
    if (state !== blockState) {
      blockState = state
      block.className = `block ${state}`
      blockWord.textContent = state === 'on hex' ? 'Can’t block' : state === 'on strike now' ? 'Now' : ''
    }
    if (!shot) return
    const at = `translate(${Math.round(head.x)}px, ${Math.round(Math.min(height - (width < height ? 330 : height < 500 ? 150 : 210), head.y + height * 0.2))}px)`
    if (at !== blockAt) block.style.transform = blockAt = at
    const scale = Math.round((1 + (left / WARNING) * 2) * 50) / 50
    if (scale === blockScale) return
    blockScale = scale
    for (const ring of blockRings) ring.style.transform = `scale(${scale})`
  }

  return {
    open(names, secret = false) {
      veiled = secret
      sides.forEach((s, i) => {
        s.name.textContent = names[i]
        s.health = -1
      })
      pages = []
      book.replaceChildren()
      top.hidden = false
    },
    close() {
      top.hidden = true
      pops.replaceChildren()
      for (const el of [...words, shouted]) el.innerHTML = ''
      told = blockState = stalled.textContent = ''
      tell.className = 'tell'
      block.className = 'block'
    },
    update(fight, heads, lead) {
      for (const side of [0, 1] as const) {
        const s = sides[side]
        const f = fight.fighters[side]
        health(side, f.health, f.fullHealth)
        s.mana(f.mana / FULL)
        s.focus(f.focus / FULL)
        s.guard(f.guard / f.fullGuard)
        const burning = f.burn.left > 0
        const jinxed = fight.tick < f.jinxed
        if (s.burn.hidden === burning) s.burn.hidden = !burning
        if (s.jinx.hidden === jinxed) s.jinx.hidden = !jinxed
      }
      const [me] = fight.fighters
      if (!pages.length) pages = me.book.map((id) => page(book, spellOf(id)))
      for (let i = 0; i < pages.length; i++) updatePage(pages[i], me, i, fight.tick)
      updateTell(fight, heads[1])
      updateBlock(fight, heads[0], lead)
    },
    play(event: FightEvent, at) {
      if (event.type === 'damage') {
        health(event.side, event.health)
        const { amount } = event, slight = event.source !== 'spell' && amount < 8
        pop(event.side, String(amount), at, slight ? 18 : Math.min(44, 24 + amount * 0.7))
        if (event.side === 0 && !slight) wince(Math.min(1, 0.2 + amount / 35))
      } else if (event.type === 'heal') {
        health(event.side, event.health)
        pop(event.side, `+${event.amount}`, at, 24, 'heal')
      } else if (event.type === 'windup' && event.side === 0 && event.tier !== 'steady') say(2, event.tier === 'perfect' ? 'Perfect' : 'Fizzle', event.tier === 'perfect' ? 'good' : '')
      else if (event.type === 'parry') {
        if (event.side === 0) buzz(15)
        say(event.side, event.back ? 'Thrown back' : 'Perfect', 'good')
      } else if (event.type === 'drop' && event.reason === 'hit') say(event.side, 'Interrupted', 'bad')
      else if (event.type === 'guarded') say(event.side, event.broken ? 'Block broken' : 'Blocked', event.broken ? 'bad' : '')
      else if (event.type === 'absorb') say(event.side, 'Blocked')
      else if (event.type === 'refused' && event.side === 0) {
        say(0, { mana: 'Not enough mana', rest: 'Resting', staggered: 'Staggered' }[event.reason])
        const el = pages[event.page]?.el
        if (!el) return
        el.classList.remove('no')
        requestAnimationFrame(() => el.classList.add('no'))
      }
    },
    shout(word) {
      flash(shouted, word, 700)
      news.textContent = word
    },
    stalled(on) {
      const text = on ? 'Waiting for your friend…' : ''
      if (stalled.textContent !== text) stalled.textContent = text
    },
  }
}

export function showFatal(message: string): void {
  document.querySelector('#boot')?.remove()
  const panel = document.createElement('div')
  panel.className = 'fatal'
  panel.setAttribute('role', 'alert')
  panel.innerHTML = '<div class="ui-panel"><h1>The duel can’t start</h1><p></p><button type="button" class="ui-button main">Reload</button></div>'
  panel.querySelector('p')!.textContent = message
  panel.querySelector('button')!.addEventListener('click', () => location.reload())
  document.body.append(panel)
}
