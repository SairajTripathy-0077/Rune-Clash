// Where the game is published: its own site, with ads once there is a number for them, or CrazyGames when built with `npm run build:crazygames`.
import type { Portal } from './types.ts'

/** Milliseconds the SDK gets to start. It takes 7000 on domains where it is disabled. */
const PATIENCE = 4000
/** Milliseconds for an ad to start, and then to end, before it is given up. */
const AD_START = 30000
const AD_END = 180000
/** The same start for an ad nobody asked for: a friend is waiting. */
const PAUSE_START = 10000
/** Milliseconds without ads before one comes that nobody asked for. */
const QUIET = 180000

// Reached only when asked, so that a browser without storage throws on use, as the interface says.
const browser: Portal['store'] = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
}

/** Plays ads, whoever they come from: one at a time, the game silent under them, and none of them waited for forever. */
function adPlayer(changed: () => void) {
  let running = false
  let last = 0 // performance.now() counts from when the page was opened
  let request: Promise<boolean> | null = null
  let turn = 0
  let giveUp = () => {}
  let limit: ReturnType<typeof setTimeout> | undefined

  /** The game goes on if nothing else is heard by then. */
  const wait = (ms: number) => {
    clearTimeout(limit)
    limit = setTimeout(() => {
      screen(false)
      giveUp()
    }, ms)
  }
  /** An ad covers the game, or is gone again. It counts even when it comes after it was given up. */
  const screen = (on: boolean) => {
    if (on === running) return
    running = on
    if (on) wait(AD_END)
    else last = performance.now()
    changed()
  }

  return {
    get running() { return running },
    get due() { return !request && !running && performance.now() - last >= QUIET },
    wait,
    screen,
    /** Asks for an ad, which has that many milliseconds to start. done: it is over, and whether a reward was earned. Never rejects. */
    play(patience: number, show: (done: (watched: boolean) => void) => void): Promise<boolean> {
      // A second tap shares the answer of the first.
      if (request) return request
      if (running) return Promise.resolve(false)
      const mine = ++turn
      // Cleared by finally, which runs later: the ad can fail before `request` is even assigned.
      return request = new Promise<boolean>((done) => {
        giveUp = () => done(false)
        wait(patience)
        try {
          show((watched) => {
            if (mine === turn) screen(false) // the answer of one given up long ago says nothing about the ad there now
            done(watched)
          })
        } catch {
          done(false)
        }
      }).finally(() => { request = null })
    },
  }
}

function ownSite(): Portal {
  return {
    open: async () => {},
    store: browser,
    name: null,
    passwords: true,
    token: async () => null,
    invited: null,
    invite: () => null,
    ads: false,
    reward: async () => false,
    pauseDue: false,
    pause: async () => {},
    playing: () => {},
    muted: false,
    changed: () => {},
  }
}

type Monetize = { rewardedReady(): boolean; showRewarded(): Promise<{ rewarded: boolean }>; showBanner(): void }
declare global {
  interface Window {
    sdk?: Partial<Monetize>
    SDK_OPTIONS?: { gameId: string; autoAd: boolean; onEvent(event: { name: string }): void }
  }
}

/** Where ads need consent first: the EU, EEA, UK and Switzerland with their islands overseas, and every time zone that doesn't say where it is. */
export const inEurope = (zone = '') => !zone.includes('/') || /^(Europe|Arctic|Etc)\/|\/(Canary|Madeira|Azores|Reykjavik|Fae?roe|Jan_Mayen|Ceuta|Nicosia|Famagusta|Nuuk|Godthab|Danmarkshavn|Scoresbysund|Thule|Guadeloupe|Martinique|Cayenne|Marigot|St_Barthelemy|Miquelon|Reunion|Mayotte|Curacao|Aruba|Kralendijk|Lower_Princes)$/.test(zone)

/** The phones GameMonetize knows. As soon as its script loads there, it covers the game with an ad for 5 to 31 seconds, `autoAd: false` or not. */
const PHONE = /Android|BlackBerry|iPhone|iPad|iPod|Opera Mini|IEMobile/i

/** Our own site, with the ads of GameMonetize. */
function gameMonetize(gameId: string): Portal {
  const ads = adPlayer(() => portal.changed())
  let asked = false
  let rewarding = false

  /** On the first question about ads: the title is there by then, and the start of the game never waits for this. Blocked, there is no `sdk` and so no ads. */
  const load = () => {
    if (asked) return
    asked = true
    if (inEurope(Intl.DateTimeFormat().resolvedOptions().timeZone) || PHONE.test(navigator.userAgent)) return
    window.SDK_OPTIONS = {
      gameId,
      autoAd: false, // or the player's first tap brings an ad
      onEvent({ name }) {
        if (name === 'SDK_GAME_PAUSE') ads.screen(true)
        if (name !== 'SDK_GAME_START') return
        // After one that failed they may try another at once, so the game waits a second longer.
        // With a reward at stake the answer comes apart from this, right after the ad.
        if (!rewarding) ads.wait(1000)
        else if (ads.running) ads.wait(5000)
        ads.screen(false)
      },
    }
    const script = document.createElement('script')
    script.id = 'gamemonetize-sdk'
    script.src = 'https://api.gamemonetize.com/sdk.js'
    document.head.append(script)
  }

  const portal: Portal = {
    ...ownSite(),
    get ads() {
      load()
      try {
        return !ads.running && !!window.sdk?.rewardedReady?.()
      } catch {
        return false
      }
    },
    reward: () => ads.play(AD_START, (done) => {
      rewarding = true
      window.sdk!.showRewarded!().then((result) => done(result.rewarded === true)).catch(() => done(false))
    }),
    get pauseDue() {
      load()
      return ads.due && typeof window.sdk?.showBanner === 'function'
    },
    async pause() {
      if (portal.pauseDue) await ads.play(PAUSE_START, () => {
        rewarding = false
        window.sdk!.showBanner!()
      })
    },
    get muted() { return ads.running },
  }
  return portal
}

type AdCallbacks = { adStarted(): void; adFinished(): void; adError(error: { code?: string }): void }
type SDK = {
  init(): Promise<void>
  environment: 'local' | 'crazygames' | 'disabled'
  ad: { requestAd(type: 'rewarded' | 'midgame', callbacks: AdCallbacks): void; hasAdblock(): Promise<boolean> }
  data: Portal['store']
  game: {
    gameplayStart(): void
    gameplayStop(): void
    settings?: { muteAudio?: boolean }
    addSettingsChangeListener(fn: (settings: { muteAudio?: boolean }) => void): void
    inviteLink(params: { code: string }): string
    getInviteParam(name: string): string | null
  }
  user: {
    isUserAccountAvailable: boolean
    getUser(): Promise<{ username: string } | null>
    getUserToken(options: { signingKeyType: 'IN_GAME_AUTH' }): Promise<string>
  }
}
declare global { interface Window { CrazyGames?: { SDK: SDK } } }

function crazyGames(): Portal {
  let sdk: SDK | null = null
  let name: string | null = null
  let invited: string | null = null
  let offered = false
  let playing = false
  let silenced = false
  const ads = adPlayer(() => portal.changed())

  /** The SDK throws where it is disabled or half there. Nothing it does is worth stopping the game for. */
  const attempt = <T>(call: (sdk: SDK) => T): T | null => {
    try {
      return sdk ? call(sdk) : null
    } catch {
      return null
    }
  }

  const show = (type: 'rewarded' | 'midgame') => ads.play(type === 'rewarded' ? AD_START : PAUSE_START, (done) => {
    sdk!.ad.requestAd(type, {
      adStarted: () => ads.screen(true),
      adFinished: () => done(type === 'rewarded'),
      adError: (error) => {
        // Basic Launch has no ads, and a blocker won't go away: stop offering.
        if (error?.code === 'adsDisabled' || error?.code === 'adblock') offered = false
        done(false)
      },
    })
  })

  const portal: Portal = {
    async open() {
      const found = window.CrazyGames?.SDK
      if (!found) return // blocked
      let late = false
      let timer: ReturnType<typeof setTimeout> | undefined
      const limit = new Promise<void>((done) => {
        timer = setTimeout(() => {
          late = true
          done()
        }, PATIENCE)
      })
      const start = async () => {
        await found.init()
        // Too late: the game has started, and must not change where it keeps things halfway.
        if (late || found.environment === 'disabled') return
        found.data.getItem('') // throws when the Data module isn't usable: better to know before anything is kept
        sdk = found
        silenced = !!attempt((s) => s.game.settings?.muteAudio)
        attempt((s) => s.game.addSettingsChangeListener((settings) => {
          silenced = !!settings.muteAudio
          portal.changed()
        }))
        invited = attempt((s) => s.game.getInviteParam('code')) || null
        // Their trial has no ads, and buttons that do nothing get a game rejected.
        offered = !import.meta.env.VITE_TRIAL && !(await found.ad.hasAdblock().catch(() => false))
        name = (await Promise.resolve(attempt((s) => s.user.isUserAccountAvailable ? s.user.getUser() : null)).catch(() => null))?.username ?? null
      }
      // Whatever has not answered by the limit is done without.
      await Promise.race([start(), limit]).catch(() => {})
      clearTimeout(timer)
    },
    store: {
      getItem: (key) => (sdk?.data ?? browser).getItem(key),
      setItem: (key, value) => (sdk?.data ?? browser).setItem(key, value),
    },
    get name() { return name },
    passwords: false,
    async token() {
      if (!sdk) throw new Error('No SDK')
      if (!sdk.user.isUserAccountAvailable) return null
      let timer: ReturnType<typeof setTimeout> | undefined
      const limit = new Promise<never>((_, no) => { timer = setTimeout(no, PATIENCE, new Error('No token in time')) })
      try {
        return await Promise.race([sdk.user.getUserToken({ signingKeyType: 'IN_GAME_AUTH' }), limit])
      } catch (error) {
        if ((error as { code?: string } | null)?.code === 'userNotAuthenticated') return null
        throw error
      } finally {
        clearTimeout(timer)
      }
    },
    get invited() { return invited },
    invite: (code) => attempt((s) => s.game.inviteLink({ code })),
    get ads() { return offered },
    reward: async () => offered && show('rewarded'),
    get pauseDue() { return offered && ads.due },
    async pause() { if (portal.pauseDue) await show('midgame') },
    playing(on) {
      if (on === playing) return
      playing = on
      attempt((s) => on ? s.game.gameplayStart() : s.game.gameplayStop())
    },
    get muted() { return ads.running || silenced },
    changed: () => {},
  }
  return portal
}

// Vite puts the flag in at build time, so the other build's half is dropped from the bundle.
export const portal: Portal = import.meta.env.VITE_PORTAL === 'crazygames' ? crazyGames()
  : import.meta.env.VITE_GAMEMONETIZE ? gameMonetize(import.meta.env.VITE_GAMEMONETIZE)
  : ownSite()
