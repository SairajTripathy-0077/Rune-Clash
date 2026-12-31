// Every screen and dialog around a duel, from the title to the result.
import './screens.css'
import './moments.css'
import { codeIn } from '../friend.ts'
import { portal } from '../portal.ts'
import { MAX_POINTS, type Twist } from '../rules/fight.ts'
import { earn, GIFT, levelOf, MAX_LEVEL, pointsLeft, powerOf, xpFor } from '../rules/growth.ts'
import { BATTLES, HARD, type Battle, type Foe } from '../rules/ladder.ts'
import { rankOf } from '../rules/rank.ts'
import { spellOf } from '../rules/spells.ts'
import { validName } from '../save.ts'
import { TYPE_ICON } from './icons.ts'
import { KIND, kinds, prize, weakness } from './words.ts'
import { ARTS, picture } from './art.ts'
import type { Choice, Facts, Next, Opponent, Progress, Screens, Settings } from '../types.ts'
import { growthWaiting } from './grimoire.ts'
import logo from './parts/logo.svg?raw'

// ---- drawings ----

const icon = (path: string, cls = '', color = 'currentColor') =>
  `<svg class="rc-icon ${cls}" viewBox="0 0 64 64" aria-hidden="true"><path fill="${color}" fill-rule="evenodd" d="${path}"/></svg>`
/** The small screen on every button that plays an ad. */
const AD = icon('M4 10H60V54H4ZM25 21V43L44 32Z', 'rc-ad')
/** Names come from other players and other data: never as markup. */
export const esc = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

// ---- words ----

/** The pictures in How to play. Each mark: where the thing is, in percent, on which side of it the words stand, and the words. A computer has no block button. */
type Mark = [x: number, y: number, side: 'right' | 'above' | 'below', words: string]
const BARS = 'Your health, mana and focus'
const RIVAL = 'What the rival is casting'
const SHOTS: Record<'wide' | 'tall', { file: string; width: number; height: number; marks: Mark[] }> = {
  wide: { file: 'art/duel.webp', width: 1280, height: 720, marks: [[10, 8, 'below', BARS], [59, 23.6, 'right', RIVAL], [49, 92, 'above', 'Your spells']] },
  tall: { file: 'art/duel-tall.webp', width: 780, height: 1688, marks: [[18, 8.8, 'below', BARS], [80, 31.6, 'right', RIVAL], [50, 75.5, 'above', 'Your spells'], [31, 93, 'above', 'The block button']] },
}

const HELP = `
  <figure class="hp">
    <div class="hp-shot"><img alt="A duel, with its parts marked"><div aria-hidden="true"></div></div>
    <ol></ol>
  </figure>
  <ul class="hp-rules"><li>Block stops attacks.</li><li>An attack breaks a curse.</li><li>A curse goes through blocks and shields.</li></ul>
  <dl class="mo-rows">
    <div><dt>Draw a rune</dt><dd>Casts its spell. A clean one hits harder.</dd></div>
    <div><dt>Hold Space on a computer</dt><dd>Blocks. On a touch screen, hold the shield button.</dd></div>
    <div><dt>Tap it just as an attack lands</dt><dd>Throws the attack back.</dd></div>
    <div><dt>Full focus</dt><dd>Your next spell that isn’t quick is faster and stronger. Clean runes and throwing back fill it.</dd></div>
  </dl>`

/** What the level, the ink and the rank are for. The names are filled in when it opens. */
const GROWTH = `
  <dl class="mo-rows">
    <div><dt></dt><dd>Duels bring experience. Each level brings a point for health, mana or block.</dd></div>
    <div><dt></dt><dd>Ink improves spells. Every duel brings some, a win more, and your first win each day double.</dd></div>
    <div><dt></dt><dd>Moves only in ranked duels.</dd></div>
  </dl>
  <div class="rc-list"><button type="button" class="ui-button" data-book>Open the spell book</button></div>`

const choice = (name: string, heading: string, options: [string, string][]) => `
  <fieldset class="mo-row mo-choice"><legend>${heading}</legend>${options
    .map(([value, word]) => `<label><input type="radio" name="${name}" value="${value}"><span>${word}</span></label>`)
    .join('')}</fieldset>`
const SETTINGS = `
  <label class="mo-row"><span>Effects</span><input type="range" name="volume" min="0" max="100" step="5"><output></output></label>
  <label class="mo-row"><span>Music</span><input type="range" name="music" min="0" max="100" step="5"><output></output></label>
  ${choice('pace', 'Duel speed', [['1', 'Full'], ['0.8', 'Relaxed'], ['0.6', 'Slow']])}
  ${choice('quality', 'Picture', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']])}
  <label class="mo-row mo-switch"><span>Left-handed</span><input type="checkbox" role="switch" name="lefty"><b aria-hidden="true"></b></label>
  <p class="mo-credits">Lettering: Grenze Gotisch by The Grenze Gotisch Project Authors, SIL Open Font License 1.1. 3D: three.js by the three.js authors, MIT License.</p>`

export const TWISTS: Record<Twist, string> = {
  thin: 'Mana is scarce. It comes back slowly for both of you.',
  storm: 'A mana storm. It pours back fast for both of you.',
  crumbling: 'The ceiling gives way early, so don’t take your time.',
  glass: 'You both start with half your health.',
  veiled: 'You see that a spell is coming, but not which kind.',
  gauntlet: 'Two opponents, one after the other. Your health carries over.',
}

export const rankName = (rating: number) => {
  const { name, step } = rankOf(rating)
  return step ? `${name} ${'I'.repeat(step)}` : name
}
const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** A line of news with a clock, over a bar that fills. */
export const status = (text: string) => `<p class="wa-line"><span class="rc-status" role="status">${text}</span><time></time></p><div class="ui-bar" role="progressbar" aria-label="Waiting"></div>`
/** Shows in there that the arena has been waking for so many seconds. */
export function waking(el: Element, seconds: number): void {
  el.querySelector('time')!.textContent = clockText(seconds)
  // Nobody can tell how far the relay is, so the bar follows the usual minute and slows down towards the end.
  el.querySelector<HTMLElement>('.ui-bar')!.style.setProperty('--done', String(1 - Math.exp(-seconds / 25)))
  const news = !navigator.onLine ? 'You are offline. Check your connection.'
    : seconds < 90 ? 'Waking the arena. This takes about a minute.' : 'It is slow to wake today. Still trying…'
  const line = el.querySelector('.rc-status')!
  if (line.textContent !== news) line.textContent = news // or screen readers would say it every second
}
/** How full the experience bar is within a level, 0 to 1. */
const share = (xp: number, level: number) => (level >= MAX_LEVEL ? 1 : (xp - xpFor(level)) / (xpFor(level + 1) - xpFor(level)))

const WORDS = { win: 'Victory', lose: 'Defeat', draw: 'Draw' }
/** Why it went so, or what to try next. After a win only what the player has not done yet. Empty: nothing to say. */
export function advice(outcome: 'win' | 'lose' | 'draw', { parries, perfects }: Facts): string {
  if (!parries) return 'Block just as an attack lands, and it flies back.'
  if (!perfects) return 'Draw without rushing. A clean rune hits much harder.'
  return outcome === 'win' ? '' : 'A quick attack breaks a curse. A big attack breaks a block you hold: tap just before it lands.'
}

/** Nothing can be pressed while an ad plays: a second offer would share its answer, and a duel would start under it. Returns what ends that. */
function hush(el: HTMLElement): () => void {
  const buttons = [...el.querySelectorAll('button')].filter((b) => !b.disabled)
  for (const b of buttons) b.disabled = true
  return () => { for (const b of buttons) b.disabled = false }
}

/** What winning this story battle brings. */
export function winLine(battle: Battle, hard: boolean, known: string[]): string {
  const spells = prize(battle, known)
  if (spells) return `You win: a new spell, ${spells}`
  const { ink, xp } = earn({ mode: 'story', outcome: 'win', level: Math.max(...battle.foes.map((f) => f.level)) + (hard ? HARD : 0), hard })
  return `You win: ${ink} ink and ${xp} experience`
}

/** What the rivals of a battle bring, in one line. */
export const usesLine = ({ foes }: Battle): string =>
  foes.some((f) => !f.book) ? 'Uses your own spells' : `${foes.length > 1 ? 'Between them:' : 'Uses'} ${kinds(foes.flatMap((f) => f.book!))}`

/** Points that can still be placed. */
const toPlace = (p: Progress) => (Object.values(p.points).some((n) => n < MAX_POINTS) ? Math.max(0, pointsLeft(p)) : 0)

/** Whoever has no painting of their own borrows the ninth apprentice’s. An echo is its mage in one light. */
const painting = (mage: string, echo: number | null = null) =>
  `<div class="mo-paint ${echo === null ? '' : 'echo'}"${echo === null ? '' : ` style="--echo:#${echo.toString(16).padStart(6, '0')}"`}>${picture(ARTS[mage] ?? ARTS.ninth)}</div><div class="ui-scrim"></div>`

// ---- storage ----

const KEY = 'runeclash.settings'

function load(): Settings {
  let raw: Partial<Record<keyof Settings, unknown>> | null = null
  try {
    raw = JSON.parse(portal.store.getItem(KEY) ?? 'null')
  } catch {} // blocked or broken storage: start fresh
  const level = (v: unknown, normal: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : normal)
  return {
    volume: level(raw?.volume, 0.8),
    music: level(raw?.music, 0.6),
    quality: (['low', 'medium', 'high'] as const).find((q) => q === raw?.quality) ?? 'auto',
    pace: ([0.8, 0.6] as const).find((p) => p === raw?.pace) ?? 1,
    lefty: raw?.lefty === true,
  }
}

// ---- screens ----

/** refresh: the account, or what it brought, has changed. */
export function createScreens(root: HTMLElement, onSettings: (settings: Settings) => void, openBook: () => Promise<void>): Screens & { refresh(): void } {
  const settings = load()

  // <dialog> traps focus, closes on Escape and returns focus by itself.
  function dialog(name: string, heading: string, body: string, sheet = true): HTMLDialogElement {
    const el = document.createElement('dialog')
    el.className = `rc-dialog rc-${name}`
    el.setAttribute('aria-labelledby', `rc-${name}-heading`)
    const close = '<button type="button" class="rc-close" data-close aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5L19 19M19 5L5 19"/></svg></button>'
    el.innerHTML = `<div class="rc-slab ${sheet ? 'ui-panel' : ''}">
      <header><h2 id="rc-${name}-heading">${heading}</h2>${sheet ? close : ''}</header>
      <div class="rc-body">${body}</div></div>`
    el.addEventListener('click', (event) => {
      if (event.target === el || (event.target as Element).closest('[data-close]')) el.close()
    })
    root.append(el)
    return el
  }
  const help = dialog('help', 'How to play', HELP)
  help.querySelector('.rc-body')!.setAttribute('tabindex', '0')
  /** The picture is only fetched once somebody asks how to play. */
  function showShot(): void {
    const { file, width, height, marks } = SHOTS[matchMedia('(max-aspect-ratio: 4/5)').matches ? 'tall' : 'wide']
    const img = help.querySelector('img')!
    Object.assign(img, { width, height, src: import.meta.env.BASE_URL + file })
    help.querySelector<HTMLElement>('.hp')!.style.setProperty('--ratio', String(width / height))
    img.nextElementSibling!.innerHTML = marks
      .map(([x, y, side, words], i) => `<span class="hp-mark ${side}" style="left:${x}%;top:${y}%"><b>${i + 1}</b><span>${words}</span></span>`)
      .join('')
    help.querySelector('.hp ol')!.innerHTML = marks.map(([, , , words]) => `<li>${words}</li>`).join('')
  }
  const growth = dialog('growth', 'Level and ink', GROWTH)
  growth.querySelector('[data-book]')!.addEventListener('click', () => {
    growth.close()
    root.querySelector<HTMLElement>('.rc-title [data-choice="book"]')!.click()
  })
  const options = dialog('settings', 'Settings', SETTINGS)
  const pause = dialog('pause', 'Paused', `
    <div class="rc-list">
      <button type="button" class="ui-button main" data-close autofocus>Back to the duel</button>
      <button type="button" class="ui-button quiet" data-open="help">How to play</button>
      <button type="button" class="ui-button quiet" data-open="settings">Settings</button>
      <button type="button" class="ui-button quiet" data-open="leave">Leave the duel</button>
    </div>`, false)
  const leave = dialog('leave', 'Leave the duel?', `
    <p></p>
    <div class="rc-list">
      <button type="button" class="ui-button main" data-close autofocus>Keep fighting</button>
      <button type="button" class="ui-button quiet" data-leave>Leave</button>
    </div>`, false)
  const dialogs = { help, growth, settings: options, pause, leave }
  const isOpen = () => Object.values(dialogs).some((d) => d.open)
  const closeAll = () => Object.values(dialogs).reverse().forEach((d) => d.close())

  function open(name: keyof typeof dialogs): void {
    if (name === 'help') showShot()
    if (name === 'growth' && me) {
      const names = [`Level ${levelOf(me.xp)}`, `${me.ink} ink`, `Rank: ${rankName(me.rating)}`]
      growth.querySelectorAll('dt').forEach((dt, i) => (dt.textContent = names[i]))
    }
    dialogs[name].showModal()
    if (name === 'help') help.querySelector('.rc-body')!.scrollTop = 0
  }
  root.addEventListener('click', (event) => {
    const name = (event.target as Element).closest<HTMLElement>('[data-open]')?.dataset.open
    if (name) open(name as keyof typeof dialogs)
  })
  // Arrow keys walk through any list of buttons.
  root.addEventListener('keydown', (event) => {
    const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key]
    const list = (event.target as Element).closest('.rc-list')
    if (!step || !list) return
    const buttons = [...list.querySelectorAll<HTMLButtonElement>('button:not(:disabled, [hidden])')]
    buttons[(buttons.indexOf(event.target as HTMLButtonElement) + step + buttons.length) % buttons.length]?.focus()
    event.preventDefault()
  })

  const inputs = [...options.querySelectorAll('input')]
  const paint = () => {
    for (const input of inputs) {
      const value = settings[input.name as keyof Settings]
      if (input.type === 'radio') input.checked = input.value === String(value)
      else if (input.type === 'checkbox') {
        input.checked = settings.lefty
        input.parentElement!.querySelector('b')!.textContent = settings.lefty ? 'On' : 'Off'
      } else {
        const percent = Math.round(Number(value) * 100)
        input.value = String(percent)
        input.style.setProperty('--at', `${percent}%`)
        input.setAttribute('aria-valuetext', `${percent}%`)
        input.parentElement!.querySelector('output')!.textContent = percent ? String(percent) : 'Off'
      }
    }
  }
  paint()
  options.addEventListener('input', (event) => {
    const { name, value, checked } = event.target as HTMLInputElement
    if (name === 'quality') settings.quality = value as Settings['quality']
    else if (name === 'pace') settings.pace = Number(value) as Settings['pace']
    else if (name === 'lefty') settings.lefty = checked
    else settings[name as 'volume' | 'music'] = Number(value) / 100
    paint()
    try {
      portal.store.setItem(KEY, JSON.stringify(settings))
    } catch {} // blocked or full: the choice still holds for this visit
    onSettings(settings)
  })

  const pauseButton = document.createElement('button')
  pauseButton.type = 'button'
  pauseButton.className = 'rc-pause-button'
  pauseButton.dataset.open = 'pause'
  pauseButton.setAttribute('aria-label', 'Pause')
  pauseButton.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M18 15V33M30 15V33"/></svg>'
  pauseButton.hidden = true
  root.append(pauseButton)
  addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.repeat || pauseButton.hidden || isOpen()) return
    event.preventDefault() // or the same key press would close it again
    open('pause')
  })
  let onLeave = () => {}
  leave.querySelector('[data-leave]')!.addEventListener('click', () => {
    closeAll()
    onLeave()
  })

  /**
   * Show a full screen until one of its choices is made.
   * until can take the screen down before that: then its reason is the answer. reopened: the grimoire has been closed again.
   */
  function ask(name: string, label: string, html: string, until?: AbortSignal, reopened?: () => void): Promise<string> {
    const el = document.createElement('section')
    el.className = `rc-screen rc-${name}`
    el.setAttribute('aria-label', label)
    el.innerHTML = html
    root.append(el)
    el.querySelector<HTMLElement>('[data-first]')!.focus({ preventScroll: true })
    return new Promise((resolve) => {
      const done = new AbortController()
      let reading = Promise.resolve()
      const answer = (choice: string) => {
        done.abort()
        closeAll()
        el.remove()
        resolve(choice)
      }
      until?.addEventListener('abort', () => reading.then(() => { if (!done.signal.aborted) answer(until.reason) }), { signal: done.signal })
      root.addEventListener('click', async (event) => {
        const button = (event.target as Element).closest<HTMLElement>('[data-choice]')
        if (!button) return
        if (button.dataset.choice === 'book') {
          el.hidden = true
          await (reading = openBook())
          el.hidden = false
          reopened?.()
          button.focus({ preventScroll: true })
          return
        }
        answer(button.dataset.choice!)
      }, { signal: done.signal })
    })
  }
  /** look: 'main' or true for the one thing to do, 'quiet' for the way back. */
  const button = (attributes: string, text: string, look: boolean | string = '') =>
    `<button type="button" class="ui-button ${look === true ? 'main' : look || ''}" ${attributes}>${text}</button>`

  /** A painting of somebody the player has met, and over it whatever there is to say while they wait. */
  const waiting = (words: string) => {
    const met = ['ninth', ...BATTLES.slice(0, me?.won ?? 0).flatMap((b) => b.foes).filter((f) => f.echo === null).map((f) => f.mage)]
    const arts = Object.values(ARTS).filter((a) => met.includes(a.id))
    return `${picture(arts[Math.floor(Math.random() * arts.length)])}<div class="ui-scrim"></div><div class="wa-box">${words}</div>`
  }

  let together = false
  /** Brings the title up to date while it is open. */
  let refreshTitle = () => {}
  /** Where the player went from the title, to find the keyboard there again. */
  let went = ''
  /** The progress the title was last shown with. It is changed in place, so it stays true. */
  let me: Progress | null = null
  /** The story battle that was announced last, for the spells it brings. */
  let battleNow: Battle | null = null
  const one = (selector: string) => root.querySelector<HTMLElement>(selector)!
  /** A new player who was brought here by a link is shown how to play, once. */
  const HELPED = 'runeclash.helped'
  let helped = false
  function helpOnce(): void {
    try {
      helped ||= !!portal.store.getItem(HELPED)
      portal.store.setItem(HELPED, '1')
    } catch {} // blocked storage: once for each visit
    if (!helped) open('help')
    helped = true
  }

  return {
    settings,
    refresh: () => refreshTitle(),
    get paused() {
      return !pauseButton.hidden && !together && isOpen()
    },
    async menu(progress, gift, account) {
      me = progress
      battleNow = null
      const next = BATTLES.at(progress.won)
      const offer = `${AD}${GIFT} ink for an ad`
      const line = (attributes: string, text: string) => `<button type="button" class="ti-line" ${attributes}>${text}</button>`
      let el: HTMLElement
      let answered = false
      const refresh = () => {
        const { me } = account
        el.querySelector('.ti-name')!.textContent = me?.name ?? validName(portal.name) ?? progress.name
        // Until the server answers, nobody knows whether they are signed in.
        el.querySelector<HTMLElement>('.ti-sign')!.hidden = !portal.passwords || !(me ? me.guest : answered)
        el.querySelector('.ti-level span')!.textContent = `Level ${levelOf(progress.xp)}`
        el.querySelector('.ti-level span + span')!.textContent = `${progress.ink} ink`
        el.querySelector('.ti-rank')!.textContent = `${rankName(progress.rating)}, against a player of your rank`
        const waits = toPlace(progress) ? 'A point to spend' : growthWaiting(progress) ? 'A spell to improve' : ''
        const sign = el.querySelector<HTMLElement>('.ti-new')!
        sign.textContent = waits
        sign.hidden = !waits
      }
      const story = !next ? line('data-first data-choice="map"', 'Story<small>Every battle, now on Hard</small>')
        : line('data-first data-choice="next"', !progress.won ? 'Begin<small>A short lesson, then your first rival</small>'
          : `Continue<small>${esc([...new Set(next.foes.map((f) => f.name))].join(' and '))}, for ${prize(next, progress.known) ? 'a new spell' : 'ink and experience'}</small>`)
      const asked = ask('title', 'Runeclash', `
        <div class="ui-scrim left"></div>
        <h1>${logo}</h1>
        <div class="rc-list">
          <div class="ti-group">
            ${story}
            ${next?.chapter ? line('data-choice="map"', 'Chapters') : ''}
            ${line('data-choice="ranked"', 'Ranked<small class="ti-rank"></small>')}
            ${line('data-choice="friend"', 'Duel a friend<small>Send them a link</small>')}
          </div>
          <div class="ti-group">
            ${line('data-choice="board"', 'Leaderboard')}
            ${line('data-choice="book"', 'Spell book<small class="ti-new"></small>')}
            ${line('data-open="settings"', 'Settings')}
            ${line('data-open="help"', 'Help')}
            ${line('data-gift hidden', offer)}
            <p class="ti-gift" role="status"></p>
          </div>
        </div>
        <div class="ti-me">
          <button type="button" class="ti-account" data-choice="account"><span class="ti-name"></span> <small class="ti-sign">Sign in</small><span class="sr-only">, your account</span></button>
          <button type="button" class="ti-level" data-open="growth"><span></span> <span></span><span class="sr-only">, what they are for</span></button>
        </div>`, undefined, () => refresh())
      el = one('.rc-title')
      refreshTitle = refresh
      refresh()
      if (went === 'board' || went === 'account') el.querySelector<HTMLElement>(`[data-choice="${went}"]`)!.focus({ preventScroll: true })
      if (!account.me) void account.reach(90).then((yes) => {
        answered = yes
        refresh()
      })
      const claim = el.querySelector<HTMLButtonElement>('[data-gift]')!
      claim.hidden = !gift()
      // The ads load once the title is there. Their line moves the others, so not while the mouse is on them.
      const look = setInterval(() => {
        if (claim.hidden && !el.querySelector('.rc-list:hover')) claim.hidden = !gift()
        if (!claim.hidden) clearInterval(look)
      }, 1000)
      claim.addEventListener('click', async () => {
        const play = gift()
        if (!play) return void (claim.hidden = true)
        const release = hush(el)
        claim.textContent = 'The ad is loading…'
        const got = await play().catch(() => 0)
        release()
        el.querySelector('.ti-gift')!.textContent = got ? `${got} ink for you. Come back tomorrow.` : 'The ad didn’t finish, so no gift yet.'
        if (got) claim.remove()
        else claim.innerHTML = offer
        refresh()
        el.querySelector<HTMLElement>('[data-first]')!.focus({ preventScroll: true })
      })
      const answer = went = await asked.finally(() => clearInterval(look))
      refreshTitle = () => {}
      return answer === 'next' ? { battle: next!, hard: false } : (answer as Exclude<Choice, object>)
    },
    lobby(friend, code, invited) {
      const done = new AbortController()
      const asked = ask('lobby', 'Duel a friend', waiting(`
        <div class="wa-code"><p>${invited ? 'Joining duel' : 'Send your friend this code, or the link'}</p><b class="rc-code">${esc(code)}</b>
          <p>${invited ? 'When you reach them' : 'When they open the link'}, you both get ready</p>
          ${invited ? '' : '<input class="rc-link" readonly aria-label="Link to this duel"><p class="rc-local" hidden>This link only works on this computer. To let others on your Wi-Fi in, start the game with <b>npm run play</b>.</p>'}</div>
        ${status('')}
        <div class="rc-list">${invited ? '' : button('data-copy data-first', 'Copy the link', 'main')}${button('data-choice="back" data-first', 'Back', 'quiet')}</div>
        ${invited ? '' : `
        <details><summary>I have a code</summary>
          <form><input name="code" aria-label="Your friend’s code" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go"><button class="ui-button">Join</button><p class="rc-wrong" role="alert"></p></form></details>`}`), done.signal)
      const el = one('.rc-lobby')
      const link = el.querySelector<HTMLInputElement>('.rc-link')
      let asleep: boolean | null = null
      let seconds = 0
      friend.changed = () => {
        if (friend.theirs || friend.over.aborted) return done.abort('')
        if (asleep !== (asleep = friend.status === null)) {
          seconds = 0
          el.classList.toggle('rc-asleep', asleep)
          ;[...el.querySelectorAll<HTMLElement>('[data-first]')].find((b) => b.offsetParent)?.focus({ preventScroll: true })
        }
        if (!asleep) el.querySelector('.rc-status')!.textContent = friend.status
        if (!link) return
        const own = portal.invite(code)
        link.value = own ?? `${friend.home ?? location.origin}${location.pathname}#duel=${code}`
        el.querySelector<HTMLElement>('.rc-local')!.hidden = own !== null || friend.home !== null
      }
      friend.changed()

      const tick = () => {
        if (asleep) waking(el, seconds)
        else el.querySelector('time')!.textContent = clockText(seconds)
        seconds++
      }
      tick()
      const timer = setInterval(tick, 1000)

      const copy = el.querySelector<HTMLButtonElement>('[data-copy]')
      copy?.addEventListener('click', async () => {
        // Phones share it straight into a chat. Browsers offer neither this nor the clipboard on a plain Wi-Fi address.
        if (navigator.share && matchMedia('(pointer: coarse)').matches) return navigator.share({ title: 'Runeclash', text: 'Duel me!', url: link!.value }).catch(() => {})
        link!.select()
        const copied = await (navigator.clipboard?.writeText(link!.value).then(() => true, () => false) ?? document.execCommand('copy'))
        copy.textContent = copied ? 'Copied' : 'Copy the marked link above'
      })
      el.querySelector('form')?.addEventListener('submit', (event) => {
        event.preventDefault()
        const other = codeIn(el.querySelector<HTMLInputElement>('[name="code"]')!.value)
        if (other && other !== code) done.abort(other)
        else el.querySelector('.rc-wrong')!.textContent = other ? 'That is your own code.' : 'A code has five letters or digits. It never has I, O, 0 or 1.'
      })
      return asked.finally(() => clearInterval(timer))
    },
    meet(friend, progress) {
      me = progress
      const done = new AbortController()
      const side = '<div class="me-side"><h2></h2><p role="status"></p><ul></ul></div>'
      const asked = ask('meet', 'Your friend is here', `${side}${side}
        <div class="rc-list"><p>The duel starts when you are both ready</p>${button('data-ready data-first', 'Ready', 'main')}${button('data-choice="book"', 'Change spells', 'quiet')}${progress.won || progress.xp ? '' : button('data-open="help"', 'How to play', 'quiet')}${button('data-choice="back"', 'Leave', 'quiet')}</div>`, done.signal, () => refresh())
      const el = one('.rc-meet')
      const ready = el.querySelector<HTMLButtonElement>('[data-ready]')!
      const mine = { name: validName(portal.name) ?? progress.name, level: levelOf(progress.xp), rating: progress.rating, power: powerOf(progress) }
      const show = (i: number, { name, level }: { name: string; level: number }, isReady: boolean, book: string[]) => {
        const side = el.querySelectorAll('.me-side')[i]
        side.classList.toggle('me-ready', isReady)
        side.querySelector('h2')!.textContent = name
        side.querySelector('p')!.textContent = `Level ${level}${isReady ? ', ready' : ''}`
        side.querySelector('ul')!.innerHTML = book.map(spellOf)
          .map(({ name, type }) => `<li>${icon(TYPE_ICON[type])} ${name}<span class="sr-only">, ${KIND[type]}</span></li>`)
          .join('')
      }
      const refresh = () => {
        show(0, mine, ready.disabled, progress.equipped)
        show(1, friend.theirs!, friend.theirs!.ready, friend.theirs!.book)
      }
      friend.changed = () => {
        if (friend.over.aborted || friend.duel) return done.abort('')
        refresh()
      }
      friend.changed()
      ready.addEventListener('click', () => {
        ready.textContent = 'Waiting for your friend…'
        ready.disabled = el.querySelector<HTMLButtonElement>('[data-choice="book"]')!.disabled = true
        friend.show({ ...mine, book: progress.equipped, power: powerOf(progress), ready: true })
        refresh()
      })
      if (!progress.won && !progress.xp) helpOnce()
      return asked
    },
    async search(progress, seconds, found, awake) {
      me = progress
      const asked = ask('lobby rc-asleep', 'Looking for an opponent',
        waiting(`${status('')}<p class="wa-stake">Win and your rank goes up. Lose and it goes down. If nobody comes, a bot stands in.</p><div class="rc-list">${button('data-choice="back" data-first', 'Cancel', 'quiet')}</div>`), found)
      const el = one('.rc-lobby')
      let passed = 0
      let asleep = true
      const tick = () => {
        if (asleep) return waking(el, passed++)
        el.querySelector('time')!.textContent = clockText(passed)
        el.querySelector<HTMLElement>('.ui-bar')!.style.setProperty('--done', String(Math.min(1, passed / seconds)))
        passed++
      }
      tick()
      let timer = setInterval(tick, 1000)
      let over = false
      awake.then(() => {
        if (over) return
        asleep = false
        passed = 0
        el.querySelector('.rc-status')!.textContent = 'Looking for an opponent'
        clearInterval(timer) // or the first second would be a short one
        tick()
        timer = setInterval(tick, 1000)
      }, () => {}) // whoever called aborts found then
      return asked.finally(() => {
        over = true
        clearInterval(timer)
      })
    },
    async matched(you, them) {
      const side = ({ name, level, rating }: Opponent, bot = false) => `<div><h2 class="mo-name">${esc(name)}</h2><p>${rankName(rating)}, level ${level}${bot ? '. A bot, standing in.' : ''}</p></div>`
      await ask('pair', `${you.name} against ${them.name}${them.bot ? ', a bot' : ''}`,
        `${painting(them.mage)}<div class="mo-pair" tabindex="-1" data-first>${side(you)}<hr>${side(them, them.bot)}<p class="mo-stake">Win and your rank goes up. Lose and it goes down.</p></div>`, AbortSignal.timeout(3000))
    },
    async notice(text) {
      await ask('notice', text, `<div class="mo-words"><p class="mo-line" role="alert">${esc(text)}</p><div class="rc-list">${button('data-choice="ok" data-first', 'Back to the title', 'main')}</div></div>`)
    },
    async arriving({ name, mage, echo }, coming) {
      const here = new AbortController()
      const quick = new Promise<boolean>((resolve) => setTimeout(resolve, 300, false))
      if (await Promise.race([coming.then(() => true), quick])) return
      const asked = ask('foe', name, `${painting(mage, echo)}
        <div class="mo-words"><h1 class="mo-name">${esc(name)}</h1><p role="status" tabindex="-1" data-first>Loading</p></div>`, here.signal)
      await coming.finally(() => here.abort(''))
      await asked
    },
    async versus(battle, hard, lending) {
      battleNow = battle
      const [foe, second] = battle.foes
      const level = (f: Foe) => `level ${f.level + (hard ? HARD : 0)}`
      const offer = `${AD}Try a new spell: watch an ad`
      const asked = ask('foe', `Your opponent: ${battle.foes.map((f) => f.name).join(', then ')}`, `
        ${painting(foe.mage, foe.echo)}
        <div class="mo-words">
          <h1 class="mo-name">${esc(foe.name)}</h1>
          <p>${level(foe).replace('l', 'L')}${second ? `, then ${esc(second.name)}, ${level(second)}` : ''}${me ? `. You are level ${levelOf(me.xp)}.` : ''}</p>
          ${battle.twist ? `<p class="mo-line">${TWISTS[battle.twist]}</p>` : ''}
          <div class="mo-facts"></div>
          <div class="rc-list">${button('data-choice="duel" data-first', 'Fight', 'main')}${button('data-choice="book"', 'Change spells', 'quiet')}${button('data-watch', offer)}${button('data-choice="back"', 'Back', 'quiet')}</div>
          <p class="mo-note" role="status"></p>
        </div>`, undefined, () => refresh())
      const el = one('.rc-foe')
      const watch = el.querySelector<HTMLButtonElement>('[data-watch]')!
      const refresh = () => {
        const out = me?.equipped.find((id) => !lending.six.includes(id))
        const lent = lending.spell && `${spellOf(lending.spell).name} is yours for this battle${out ? `, in place of ${spellOf(out).name}` : ''}`
        el.querySelector('.mo-facts')!.innerHTML = [winLine(battle, hard, me?.known ?? []), usesLine(battle), weakness(lending.six), lent]
          .map((text) => (text ? `<p${text === lent ? ' class="mo-new"' : ''}>${text}</p>` : ''))
          .join('')
        watch.hidden = !lending.watch
      }
      refresh()
      watch.addEventListener('click', async () => {
        const play = lending.watch
        const note = el.querySelector('.mo-note')!
        if (!play) {
          note.textContent = 'There is no ad right now. You can still fight.'
          return refresh()
        }
        // Nothing may start or leave the battle while the ad plays.
        const release = hush(el)
        note.textContent = ''
        watch.textContent = 'The ad is loading…'
        const watched = await play().catch(() => false)
        if (watched) {
          el.hidden = true
          await lending.choose().catch(() => {})
          el.hidden = false
        } else note.textContent = 'The ad didn’t finish. You can still fight.'
        release()
        watch.innerHTML = offer
        refresh()
        el.querySelector<HTMLElement>('[data-first]')!.focus({ preventScroll: true })
      })
      const answer = await asked
      return answer === 'back' ? answer : ''
    },
    async fallen(name, price, ad, failed = false) {
      if (price === null && !ad && !failed) return 'no'
      // No button has the focus at first: a key still meant for the duel must not choose, least of all an ad.
      return (await ask('fell', `${name} has you down`, `
        <div class="mo-words">
          <h1 class="mo-name">You fell</h1>
          <p class="mo-line">${failed ? `The ad didn’t finish.${price === null && !ad ? '' : ' You can still get up.'}` : 'Get up with half your health? Only once.'}</p>
          <div class="rc-list" role="group" aria-label="Get up?" tabindex="-1" data-first>
            ${price === null ? '' : button('data-choice="ink"', `Get up: pay ${price}${me ? ` of your ${me.ink}` : ''} ink`)}
            ${ad ? button('data-choice="ad"', `${AD}Get up: watch an ad`) : ''}
            ${button('data-choice="no"', 'Give up')}
          </div>
        </div>`)) as 'ink' | 'ad' | 'no'
    },
    async result({ outcome, name, facts, mode, earned, xp, rating, note, double }) {
      const won = outcome === 'win'
      const before = levelOf(xp.before)
      const after = levelOf(xp.after)
      /** The next useful thing to do in the spell book. Empty: nothing. */
      const nextStep = () => {
        const points = me ? toPlace(me) : after - before
        if (points) return `Spend ${points} ${points === 1 ? 'point' : 'points'}`
        return me && growthWaiting(me) ? 'Improve a spell' : ''
      }
      const [main, other]: [Next, string][] = mode === 'story' && won ? [['ladder', 'Continue'], ['again', 'Fight again']]
        : mode === 'story' ? [['again', 'Try again'], ['ladder', 'Back to the title']]
          : [['again', mode === 'ranked' ? 'Next duel' : 'Duel again'], ['ladder', 'Back to the title']]
      const change = rating ? rating.after - rating.before : 0
      const promoted = rating && change > 0 && rankName(rating.after) !== rankName(rating.before)
      const torn = won && mode === 'story' && battleNow && me ? battleNow.pages.filter((id) => !me!.known.includes(id)).map((id) => spellOf(id).name) : []
      const offer = `${AD}Double the ink: watch an ad`
      const tip = advice(outcome, facts)
      const asked = ask(`end rc-${outcome}`, `${WORDS[outcome]} against ${name}`, `
        <div class="mo-words">
          <h1 class="mo-name">${WORDS[outcome]}</h1>
          ${tip ? `<p class="mo-line">${tip}</p>` : ''}
          <div class="mo-gains">
            <p><span class="mo-level" role="status">Level ${before}</span><span>+${earned.xp} experience</span></p>
            <div class="ui-bar" role="progressbar" aria-label="Experience"></div>
            <p><span>Ink${earned.firstWin ? ', doubled for today’s first win' : ''}</span><b class="mo-ink">+${earned.ink}</b></p>
            ${rating ? `<p><span class="${promoted ? 'mo-new' : ''}">Rank: ${rankName(rating.after)}</span><b>${change < 0 ? '−' : '+'}${Math.abs(change)}</b></p>` : ''}
            ${note ? `<p class="mo-why">${esc(note)}</p>` : ''}
            ${torn.length ? `<p><span>${torn.length > 1 ? 'Choose a new spell' : 'New spell'}</span><span class="mo-new">${torn.join(', ')}</span></p>` : ''}
          </div>
          <div class="rc-list">
            ${button(`data-choice="${main[0]}" data-first`, main[1], typeof double === 'function' ? '' : 'main')}
            ${double === null ? '' : button('data-double', offer)}
            ${button('data-choice="book" data-step', '')}
            ${button(`data-choice="${other[0]}"`, other[1], 'quiet')}
          </div>
          <p class="mo-note" role="status"></p>
        </div>`, undefined, () => step())
      const el = one('.rc-end')
      const first = el.querySelector<HTMLElement>('[data-first]')!
      const step = () => {
        const next = el.querySelector<HTMLElement>('[data-step]')!
        next.textContent = nextStep()
        next.hidden = !next.textContent
        if (next.hidden && document.activeElement === document.body) first.focus({ preventScroll: true })
      }
      step()

      const bar = el.querySelector<HTMLElement>('.ui-bar')!
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
      const grow = async (from: number, to: number) => {
        bar.style.setProperty('--done', String(to))
        if (!calm) await bar.animate([{ transform: `scaleX(${from})` }, { transform: `scaleX(${to})` }], { duration: 700, easing: 'ease-out', pseudoElement: '::after' }).finished.catch(() => {})
      }
      void (async () => {
        let from = share(xp.before, before)
        for (let level = before; level < after; level++, from = 0) {
          await grow(from, 1)
          const line = el.querySelector('.mo-level')!
          line.textContent = `Level ${level + 1} reached`
          line.classList.add('mo-new')
        }
        await grow(from, share(xp.after, after))
      })()

      const twice = el.querySelector<HTMLButtonElement>('[data-double]')
      let timer: ReturnType<typeof setInterval> | undefined
      if (twice && typeof double === 'number') {
        let left = double
        const tick = () => {
          twice.innerHTML = `${offer} (${clockText(left)})`
          if (left-- <= 0) twice.remove() // the next result brings the next offer
        }
        twice.disabled = true
        tick()
        timer = setInterval(tick, 1000)
      } else if (twice && typeof double === 'function') twice.addEventListener('click', async () => {
        const release = hush(el)
        twice.textContent = 'The ad is loading…'
        const watched = await double().catch(() => false)
        release()
        el.querySelector('.mo-note')!.textContent = watched ? 'Doubled. Well earned.' : 'The ad didn’t finish, so no extra ink this time.'
        if (watched) {
          el.querySelector('.mo-ink')!.textContent = `+${2 * earned.ink}`
          twice.remove()
          first.classList.add('main') // the two need no longer look alike
          step()
        } else twice.innerHTML = offer
        first.focus({ preventScroll: true })
      })
      return (await asked.finally(() => clearInterval(timer))) as Next
    },
    async interlude(over) {
      const el = document.createElement('section')
      el.className = 'rc-screen rc-interlude'
      el.setAttribute('role', 'status')
      el.tabIndex = -1
      root.append(el)
      el.focus({ preventScroll: true })
      el.innerHTML = '<p>A short ad, then your next duel.</p>' // after it is on the page, so screen readers say it
      await over.catch(() => {})
      el.remove()
    },
    inDuel(on, leaving, shared = false, ranked = false) {
      leave.querySelector('p')!.textContent = ranked ? 'Leaving counts as a loss.' : 'You give up this duel. Nothing you have earned is lost.'
      closeAll()
      together = shared
      pause.querySelector('h2')!.textContent = shared ? 'The duel goes on' : 'Paused'
      pauseButton.hidden = !on
      onLeave = leaving
    },
  }
}
