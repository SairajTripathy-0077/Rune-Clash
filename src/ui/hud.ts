import '@fontsource-variable/grenze-gotisch'
import './hud.css'
import type { Tier } from '../rules/rune.ts'
import type { Hud } from '../types.ts'
import { drawRune } from './runepad.ts'

const SLAB = 'M92 17H346L362 28L376 56L362 84L346 95H92L84 84V28Z'
const FLAME = 'M0-25C2-13 10-11 9-2C13-3 15-6 15-10C23 1 22 23 0 24C-22 23-23 1-12-10C-11-4-9-2-6-2C-10-13-1-16 0-25Z'
const token = (x: number) => `
  <g transform="translate(${x} 56)">
    <circle r="38" fill="#e8b04a" stroke="#0c0820" stroke-width="5"/>
    <circle r="34" fill="none" stroke="#8a5a1c" stroke-width="4" stroke-dasharray="2 8.68"/>
    <circle r="29" fill="#160d2b" stroke="#0c0820" stroke-width="3"/>
    <path d="${FLAME}" fill="#ff7a2e"/>
    <path d="${FLAME}" transform="translate(0 9) scale(.52)" fill="#ffd773"/>
  </g>`

const TALISMAN = `
<svg viewBox="0 0 380 112" aria-hidden="true">
  <path class="ring" d="${SLAB}"/>
  <path d="${SLAB}" fill="#2a2146" stroke="#0c0820" stroke-width="7" stroke-linejoin="round"/>
  <path d="M92 17H346L362 28L370 43L356 31L343 25H92Z" fill="#54447f"/>
  <path d="M92 95H346L362 84L370 69L356 81L343 87H92Z" fill="#171030"/>
  <path d="M168 24H342L355 34L366 56L355 78L342 88H168" fill="none" stroke="#e8b04a" stroke-width="2.5"/>
  <path d="M236 17l-5 8 7 5M318 95l4-7-6-4" fill="none" stroke="#0c0820" stroke-width="2.5"/>
  <path class="heat" d="${SLAB}" fill="none" stroke="#ff7a2e" stroke-width="4"/>
  ${token(48)}${token(124)}
  <path d="M86 40L100 56L86 72L72 56Z" fill="#e8b04a" stroke="#0c0820" stroke-width="4" stroke-linejoin="round"/>
  <circle cx="86" cy="56" r="4" fill="#ff7a2e" stroke="#0c0820" stroke-width="2"/>
</svg>`

const DECOR: Record<Tier, string> = {
  perfect: `
    <svg class="flare" viewBox="-100 -100 200 200"><path d="${Array.from({ length: 16 }, (_, i) => {
      const at = (turn: number, r: number) => `${(Math.sin(turn) * r).toFixed(1)} ${(-Math.cos(turn) * r).toFixed(1)}`
      const a = (i * Math.PI) / 8
      return `M${at(a - 0.07, 22)}L${at(a, i % 2 ? 62 : 98)}L${at(a + 0.07, 22)}Z`
    }).join('')}"/></svg>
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

export function createHud(root: HTMLElement): Hud {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'cast'
  button.hidden = true
  button.innerHTML = `${TALISMAN}<span class="cast-name">Fireball</span> <span class="cast-type">Strike</span>`
  button.setAttribute('aria-label', 'Cast Fireball, a Strike spell woven from Fire and Fire')

  const live = document.createElement('div')
  live.className = 'sr-only'
  live.setAttribute('role', 'status')
  root.append(button, live)

  let onCast: (() => void) | null = null
  let byKey = false
  button.addEventListener('click', (event) => {
    const fire = onCast
    onCast = null
    if (!fire) return
    byKey = event.detail === 0
    fire()
  })

  let shown: HTMLElement | null = null
  let timer = 0

  return {
    drawRune(glyphs, onStroke) {
      button.hidden = true
      return drawRune(root, glyphs, onStroke)
    },
    offerCast(fn) {
      onCast = fn
      button.hidden = !fn
      if (!fn) return
      // Keyboard players get focus back after each cast; pointer players don't see a ring appear.
      if (byKey) button.focus({ preventScroll: true })
      const boot = document.querySelector('#boot')
      if (boot && !boot.classList.contains('done')) {
        boot.classList.add('done')
        setTimeout(() => boot.remove(), 700)
      }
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
      live.textContent = score ? `${WORD[tier]}, ${score} accuracy` : WORD[tier]
      timer = window.setTimeout(() => shown?.remove(), 1400)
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
