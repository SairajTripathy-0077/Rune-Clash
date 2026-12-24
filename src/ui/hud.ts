import '@fontsource-variable/grenze-gotisch'
import './hud.css'
import { FULL, MAX_HEALTH, PARRY, type Fight, type FightEvent, type Fighter, type Side } from '../rules/fight.ts'
import { GLYPHS } from '../rules/rune.ts'
import { RATE, spellOf, type Spell, type SpellType } from '../rules/spells.ts'
import type { Hud, ScreenPoint } from '../types.ts'
import { ELEMENT_COLOR, ELEMENT_ICON, TYPE_ICON } from './icons.ts'

/** Ticks before landing from which the block ring is shown. */
const WARNING = 60

const icon = (path: string, cls: string) => `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true"><path fill-rule="evenodd" d="${path}"/></svg>`
// Each type has its own silhouette, so it reads before the icon inside it does.
const SHAPE: Record<SpellType, string> = {
  strike: 'M0-48L17-20L46 0L17 20L0 48L-17 20L-46 0L-17-20Z',
  ward: 'M-38-40H38V4C38 27 20 39 0 47C-20 39-38 27-38 4Z',
  hex: 'M0-43A43 43 0 1 1-.1-43Z',
}
const shape = (d: string, cls: string) => `<svg class="${cls}" viewBox="-50 -50 100 100" aria-hidden="true"><path d="${d}"/></svg>`

function rune(spell: Spell): string {
  const points = (GLYPHS as Record<string, { x: number; y: number }[] | undefined>)[spell.id]
  if (!points) return icon(TYPE_ICON[spell.type], 'rune solid')
  return `<svg class="rune" viewBox="-70 -70 1140 1140" aria-hidden="true"><path d="M${points.map((p) => `${p.x} ${p.y}`).join('L')}"/></svg>`
}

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

type Bar = { el: HTMLElement; value: number }
const bar = (el: HTMLElement): Bar => ({ el, value: -1 })
function fill(b: Bar, ratio: number): void {
  const value = Math.round(Math.max(0, Math.min(1, ratio)) * 200) / 200
  if (value === b.value) return
  b.value = value
  b.el.style.transform = `scaleX(${value})`
}

type Page = { el: HTMLElement; shade: HTMLElement; count: HTMLElement; spell: Spell; state: string; left: number; seconds: number }

function page(parent: Element, spell: Spell, key: number): Page {
  const [a, b = a] = spell.weave.map((e) => ELEMENT_COLOR[e])
  const el = add(
    parent,
    `page ${spell.type} ${spell.weight}`,
    `<i class="face">${rune(spell)}</i>${icon(TYPE_ICON[spell.type], 'type')}<i class="stripe" style="background:linear-gradient(90deg,${a} 50%,${b} 50%)"></i>
    <i class="shade"></i><b class="count"></b>${key ? `<span class="cost">${spell.mana}</span><kbd>${key}</kbd>` : ''}`,
  )
  el.title = `${spell.name}: ${spell.type}, ${spell.mana} mana`
  return { el, shade: el.querySelector('.shade')!, count: el.querySelector('.count')!, spell, state: '', left: -1, seconds: -1 }
}

function updatePage(p: Page, f: Fighter, index: number, now: number): void {
  const wait = Math.max(0, f.ready[index] - now)
  const state = f.casting?.spell === p.spell.id ? 'wound' : wait ? 'resting' : f.mana < p.spell.mana * RATE ? 'poor' : 'ready'
  if (state !== p.state) {
    if (p.state) p.el.classList.remove(p.state)
    p.el.classList.add((p.state = state))
  }
  const left = state === 'resting' ? Math.ceil(Math.min(1, wait / p.spell.rest) * 50) / 50 : 0
  if (left !== p.left) p.shade.style.transform = `scaleY(${(p.left = left)})`
  const seconds = state === 'resting' && wait <= RATE ? Math.ceil((wait / RATE) * 10) : 0
  if (seconds !== p.seconds) p.count.textContent = (p.seconds = seconds) ? (seconds / 10).toFixed(1) : ''
}

export function createHud(root: HTMLElement): Hud {
  const top = add(root, 'fight')
  top.hidden = true
  const plaque = (side: Side) =>
    add(
      top,
      `plaque side${side}`,
      `<div class="row"><span class="name"></span><div class="health" role="img"><i class="ghost"></i><i class="fill"></i><b class="hp"></b></div></div>
      <div class="slim mana" title="Mana">${icon(ELEMENT_ICON.water, 'mark')}<span><i></i></span></div>
      <div class="slim focus" title="Focus">${shape('M0-48L40 0L0 48L-40 0Z', 'mark')}<span><i></i></span></div>
      <div class="slim guard" title="Guard" hidden>${icon(TYPE_ICON.ward, 'mark')}<span><i></i></span></div>
      <div class="status"><span class="burn" hidden>Burning</span><span class="jinx" hidden>Jinxed</span></div>`,
    )
  const sides = ([0, 1] as const).map((side) => {
    const el = plaque(side)
    const find = (s: string) => el.querySelector<HTMLElement>(s)!
    return {
      el,
      name: find('.name'),
      healthBar: find('.health'),
      hp: find('.hp'),
      red: find('.fill'),
      ghost: find('.ghost'),
      mana: bar(find('.mana i')),
      focus: bar(find('.focus i')),
      focusRow: find('.focus'),
      guard: bar(find('.guard i')),
      guardRow: find('.guard'),
      burn: find('.burn'),
      jinx: find('.jinx'),
      health: -1,
      pages: [] as Page[],
    }
  })
  const mine = add(top, 'book mine')
  const theirs = add(sides[1].el, 'book theirs')

  // Over the rival's head. One badge per type is built now and shown by class, so nothing is made mid-fight.
  const tell = add(
    top,
    'tell',
    `${shape('M0-50L9-30L29-41L27-19L50-15L33 0L50 15L27 19L29 41L9 30L0 50L-9 30L-29 41L-27 19L-50 15L-33 0L-50-15L-27-19L-29-41L-9-30Z', 'danger')}
    ${(['strike', 'ward', 'hex'] as const).map((t) => `<div class="badge ${t}">${shape(SHAPE[t], 'plate')}${shape(SHAPE[t], 'closing')}${icon(TYPE_ICON[t], 'glyph')}</div>`).join('')}
    <div class="veil">${shape('M0-44L38-22V22L0 44L-38 22V-22Z', 'plate')}<b>?</b></div>
    <p class="weave"></p><p class="what"></p>`,
  )
  const closing = new Map([...tell.querySelectorAll<HTMLElement>('.badge')].map((b) => [b.classList[1], b.querySelector<SVGElement>('.closing')!]))
  const weave = tell.querySelector<HTMLElement>('.weave')!
  const what = tell.querySelector<HTMLElement>('.what')!

  const block = add(
    top,
    'block',
    `${shape(SHAPE.hex, 'target')}${shape(SHAPE.hex, 'closing')}${shape('M-50-12L-34 0L-50 12ZM50-12L34 0L50 12ZM-12-50L0-34L12-50ZM-12 50L0 34L12 50Z', 'chevrons')}
    ${icon(TYPE_ICON.strike, 'glyph strike')}${icon(TYPE_ICON.hex, 'glyph hex')}<p></p>`,
  )
  const blockRing = block.querySelector<SVGElement>('.closing')!
  const blockWord = block.querySelector('p')!

  const stalled = add(top, 'stalled')
  stalled.setAttribute('role', 'status')
  const words = [add(root, 'word side0'), add(root, 'word side1'), add(root, 'word middle')]
  const pops = add(root, 'pops')
  pops.setAttribute('aria-hidden', 'true')
  const shouted = add(root, 'shout')
  const news = add(root, 'sr-only')
  news.setAttribute('role', 'status')

  let width = innerWidth
  let height = innerHeight
  addEventListener('resize', () => ([width, height] = [innerWidth, innerHeight]))

  let told = ''
  let tellAt = ''
  let tellScale = -1
  let blockState = ''
  let blockAt = ''
  let blockScale = -1
  const popped: [number, number] = [0, 0]
  const fading = new Map<HTMLElement, number>()

  /** Restart a one-off animation and clear the text when it is over. */
  function flash(el: HTMLElement, html: string, ms: number): void {
    el.innerHTML = `<span>${html}</span>`
    clearTimeout(fading.get(el))
    fading.set(el, window.setTimeout(() => (el.innerHTML = ''), ms))
  }
  const say = (slot: 0 | 1 | 2, html: string, cls = '') => flash(words[slot], cls ? `<em class="${cls}">${html}</em>` : html, 1000)

  function pop(side: Side, html: string, cls: string, at: ScreenPoint, size: number): void {
    const [dx, dy] = [[0, 8], [56, -4], [-56, -4], [28, 46]][popped[side]++ % 4]
    const el = add(pops, `pop ${cls}`, `<b>${html}</b>`)
    el.style.fontSize = `${size}px`
    el.style.transform = `translate(${Math.round(at.x + dx)}px, ${Math.round(at.y + dy + (side ? height * 0.078 : 0))}px)` // the rival's are lower, clear of the spell name above their head
    setTimeout(() => el.remove(), 800)
  }

  function health(side: Side, value: number): void {
    const s = sides[side]
    if (value === s.health) return
    const loss = value < s.health
    const first = s.health < 0
    s.health = value
    // The bar that moves late shows what changed: the pale ghost on damage, the fill on healing.
    const slow = 'transform .4s .35s cubic-bezier(.6, 0, .3, 1)'
    s.red.style.transition = !first && !loss ? slow : 'none'
    s.ghost.style.transition = !first && loss ? slow : 'none'
    s.red.style.transform = s.ghost.style.transform = `scaleX(${value / MAX_HEALTH})`
    s.hp.textContent = String(value)
    s.healthBar.setAttribute('aria-label', `${s.name.textContent} health ${value}`)
    s.el.classList.toggle('low', value <= 25)
  }

  function updateTell(fight: Fight, head: ScreenPoint): void {
    const f = fight.fighters[1]
    const casting = f.casting
    const state = casting ? casting.spell : f.drawing ? 'veiled' : ''
    if (state !== told) {
      told = state
      tell.className = 'tell'
      if (state === 'veiled') tell.classList.add('veiled')
      else if (state) {
        const spell = spellOf(state)
        tell.classList.add(spell.type, spell.weight)
        weave.innerHTML = spell.weave.map((e) => `<i style="color:${ELEMENT_COLOR[e]}">${icon(ELEMENT_ICON[e], 'element')}</i>`).join('')
        what.textContent = spell.name
        news.textContent = `Rival casts ${spell.name}, ${spell.type}`
      }
      if (state) tell.classList.add('on')
    }
    if (!state) return
    const at = `translate(${Math.round(Math.max(70, Math.min(width - 70, head.x)))}px, ${Math.round(Math.max(height < 500 ? 118 : 190, head.y - 56))}px)`
    if (at !== tellAt) tell.style.transform = tellAt = at
    if (!casting) return
    const progress = Math.min(1, (fight.tick - casting.from) / Math.max(1, casting.until - casting.from))
    const scale = Math.round((1 + (1 - progress) * 1.3) * 100) / 100
    if (scale === tellScale) return
    tellScale = scale
    for (const ring of closing.values()) ring.style.transform = `scale(${scale})`
  }

  function updateBlock(fight: Fight, head: ScreenPoint, lead: number): void {
    let shot = null
    for (const s of fight.shots) if (s.side === 1 && s.lands - fight.tick - lead <= WARNING && (!shot || s.lands < shot.lands)) shot = s
    let state = ''
    let left = 0
    if (shot) {
      left = Math.max(0, shot.lands - fight.tick - lead)
      const hex = spellOf(shot.spell).type === 'hex'
      state = hex ? 'on hex' : left <= Math.max(6, PARRY - shot.rally * 2) ? 'on strike now' : 'on strike'
    }
    if (state !== blockState) {
      blockState = state
      block.className = `block ${state}`
      blockWord.textContent = state === 'on hex' ? 'No guard' : ''
    }
    if (!shot) return
    const at = `translate(${Math.round(head.x)}px, ${Math.round(Math.min(height - (width < height ? 250 : height < 500 ? 150 : 170), head.y + height * 0.2))}px)`
    if (at !== blockAt) block.style.transform = blockAt = at
    const scale = Math.round((1 + (left / WARNING) * 2) * 50) / 50
    if (scale !== blockScale) blockRing.style.transform = `scale(${(blockScale = scale)})`
  }

  return {
    open(names) {
      sides.forEach((s, i) => {
        s.name.textContent = names[i]
        s.health = -1
        s.pages = []
      })
      mine.replaceChildren()
      theirs.replaceChildren()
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
        if (!s.pages.length) s.pages = f.book.map((id, i) => page(side ? theirs : mine, spellOf(id), side ? 0 : i + 1))
        health(side, f.health)
        fill(s.mana, f.mana / FULL)
        const before = s.focus.value
        fill(s.focus, f.focus / FULL)
        if (s.focus.value !== before) s.focusRow.classList.toggle('full', f.focus >= FULL)
        const guarded = f.guard >= FULL
        if (s.guardRow.hidden !== guarded) s.guardRow.hidden = guarded
        if (!guarded) fill(s.guard, f.guard / FULL)
        const burning = f.burn.left > 0
        const jinxed = fight.tick < f.jinxed
        if (s.burn.hidden === burning) s.burn.hidden = !burning
        if (s.jinx.hidden === jinxed) s.jinx.hidden = !jinxed
        for (let i = 0; i < s.pages.length; i++) updatePage(s.pages[i], f, i, fight.tick)
      }
      updateTell(fight, heads[1])
      updateBlock(fight, heads[0], lead)
    },
    play(event: FightEvent, at) {
      if (event.type === 'damage') {
        health(event.side, event.health)
        const small = event.source !== 'spell'
        pop(event.side, `\u2212${event.amount}`, event.source, at, small ? 24 : Math.min(64, 30 + event.amount * 1.3))
      } else if (event.type === 'heal') {
        health(event.side, event.health)
        pop(event.side, `+${event.amount}`, 'heal', at, 34)
      } else if (event.type === 'windup' && event.side === 0 && event.tier !== 'steady') {
        const cast = sides[0].pages.find((p) => p.spell.id === event.spell.id)
        if (!cast) return
        cast.el.querySelector('.tier')?.remove()
        const chip = add(cast.el, `tier ${event.tier}`)
        chip.textContent = event.tier === 'perfect' ? 'Perfect' : 'Fizzle'
        setTimeout(() => chip.remove(), 900)
      } else if (event.type === 'parry') say(event.side, event.shot.rally ? `Parry! <small>\u00d7${event.shot.rally + 1}</small>` : 'Parry!', 'parry')
      else if (event.type === 'drop') say(event.side, event.reason === 'hit' ? 'Interrupted' : 'Feint', event.reason)
      else if (event.type === 'guarded' && event.broken) say(event.side, 'Guard broken', 'broken')
      else if (event.type === 'clash') say(2, 'Clash')
      else if (event.type === 'absorb') say(event.side, 'Warded')
      else if (event.type === 'status') say(event.side, event.status === 'burn' ? 'Burning' : 'Jinxed', event.status)
      else if (event.type === 'drain' && event.amount) say(event.side, 'Mana drained', 'drain')
      else if (event.type === 'focus') say(event.side, 'Full focus', 'parry')
      else if (event.type === 'refused' && event.side === 0) {
        say(0, { mana: 'Not enough mana', rest: 'Resting', staggered: 'Staggered' }[event.reason], 'refused')
        const el = sides[0].pages[event.page]?.el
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
  panel.innerHTML = '<div><h1>The duel can’t start</h1><p></p><button type="button">Reload</button></div>'
  panel.querySelector('p')!.textContent = message
  panel.querySelector('button')!.addEventListener('click', () => location.reload())
  document.body.append(panel)
}
