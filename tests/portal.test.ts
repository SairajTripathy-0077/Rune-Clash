// Both kinds of portal, against fake SDKs: every way an ad can end, and an SDK that is missing or slow.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Callbacks = { adStarted(): void; adFinished(): void; adError(error: { code: string }): void }

function fakeSdk(over: Record<string, unknown> = {}) {
  const kept = new Map<string, string>()
  return {
    init: vi.fn(async () => {}),
    environment: 'crazygames',
    ad: { requestAd: vi.fn((_type: string, _on: Callbacks) => {}), hasAdblock: vi.fn(async () => false) },
    data: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) },
    game: {
      gameplayStart: vi.fn(),
      gameplayStop: vi.fn(),
      settings: { muteAudio: false },
      addSettingsChangeListener: vi.fn((_fn: (s: { muteAudio: boolean }) => void) => {}),
      inviteLink: (p: { code: string }) => `https://crazygames.example/?code=${p.code}`,
      getInviteParam: (_name: string): string | null => 'ABCDE',
    },
    user: { isUserAccountAvailable: true, getUser: async () => ({ username: 'Quill' }), getUserToken: vi.fn(async (_key: object) => 'a.token') },
    ...over,
  }
}

const local = new Map<string, string>()

async function load(sdk?: ReturnType<typeof fakeSdk>, flag = 'crazygames') {
  vi.resetModules()
  vi.stubEnv('VITE_PORTAL', flag)
  vi.stubGlobal('window', sdk ? { CrazyGames: { SDK: sdk } } : {})
  return (await import('../src/portal.ts')).portal
}

async function open(sdk = fakeSdk()) {
  const portal = await load(sdk)
  await portal.open()
  return { portal, sdk }
}

beforeEach(() => {
  local.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => void local.set(k, v) })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('own site', () => {
  it('keeps things in the browser and offers nothing', async () => {
    const sdk = fakeSdk()
    const portal = await load(sdk, '')
    await portal.open()
    portal.store.setItem('a', '1')
    portal.playing(true)
    expect(local.get('a')).toBe('1')
    expect([portal.ads, portal.name, portal.invited, portal.invite('ABCDE'), await portal.reward()]).toEqual([false, null, null, null, false])
    expect([portal.passwords, await portal.token()]).toEqual([true, null])
    expect([portal.pauseDue, await portal.pause()]).toEqual([false, undefined])
    expect(sdk.init).not.toHaveBeenCalled()
    expect(sdk.game.gameplayStart).not.toHaveBeenCalled()
  })
})

describe('crazygames', () => {
  it('takes storage, name, invitation and link from the SDK', async () => {
    const { portal, sdk } = await open()
    portal.store.setItem('a', '1')
    expect(sdk.data.getItem('a')).toBe('1')
    expect(local.size).toBe(0)
    expect([portal.ads, portal.name, portal.invited]).toEqual([true, 'Quill', 'ABCDE'])
    expect(portal.invite('FGHJK')).toContain('code=FGHJK')
  })

  it('asks for a fresh token every time, and knows nobody from a portal that can\u2019t say', async () => {
    const { portal, sdk } = await open()
    expect(portal.passwords).toBe(false)
    expect([await portal.token(), await portal.token()]).toEqual(['a.token', 'a.token'])
    expect(sdk.user.getUserToken).toHaveBeenLastCalledWith({ signingKeyType: 'IN_GAME_AUTH' })
    sdk.user.getUserToken.mockRejectedValueOnce({ code: 'userNotAuthenticated' })
    expect(await portal.token()).toBe(null)
    sdk.user.getUserToken.mockRejectedValueOnce({ code: 'unexpectedError' })
    await expect(portal.token()).rejects.toBeTruthy()
    vi.useFakeTimers()
    sdk.user.getUserToken.mockReturnValueOnce(new Promise(() => {}))
    const hanging = expect(portal.token()).rejects.toThrow('in time')
    await vi.advanceTimersByTimeAsync(4000)
    await hanging
    await expect((await load(undefined)).token()).rejects.toThrow()
  })

  it('rewards only a finished ad, and is silent while it runs', async () => {
    const { portal, sdk } = await open()
    const changed = vi.fn()
    portal.changed = changed
    const first = portal.reward()
    const second = portal.reward()
    expect(sdk.ad.requestAd).toHaveBeenCalledTimes(1)
    const on = sdk.ad.requestAd.mock.calls[0][1]
    expect(portal.muted).toBe(false)
    on.adStarted()
    expect(portal.muted).toBe(true)
    on.adFinished()
    expect([await first, await second, portal.muted, portal.ads]).toEqual([true, true, false, true])
    expect(changed).toHaveBeenCalledTimes(2)
  })

  it.each([['unfilled', true], ['adCooldown', true], ['other', true], ['adsDisabled', false], ['adblock', false]])(
    'no reward after %s, offers stay: %s',
    async (code, stays) => {
      const { portal, sdk } = await open()
      const watched = portal.reward()
      sdk.ad.requestAd.mock.calls[0][1].adError({ code })
      expect([await watched, portal.ads, portal.muted]).toEqual([false, stays, false])
    },
  )

  it('settles when the ad request throws or never answers, and can ask again', async () => {
    const { portal, sdk } = await open()
    sdk.ad.requestAd.mockImplementationOnce(() => { throw new Error('no') })
    expect(await portal.reward()).toBe(false)
    vi.useFakeTimers()
    const silent = portal.reward()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await silent).toBe(false)
    expect(sdk.ad.requestAd).toHaveBeenCalledTimes(2)
  })

  it('plays an ad nobody asked for only after three minutes without any', async () => {
    vi.useFakeTimers()
    const { portal, sdk } = await open()
    const asked = sdk.ad.requestAd
    await vi.advanceTimersByTimeAsync(179_999)
    expect(portal.pauseDue).toBe(false)
    await portal.pause()
    expect(asked).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(portal.pauseDue).toBe(true)
    // One that failed may be tried again.
    const failed = portal.pause()
    expect(asked.mock.calls[0][0]).toBe('midgame')
    asked.mock.calls[0][1].adError({ code: 'adCooldown' })
    await failed
    expect([portal.pauseDue, portal.ads]).toEqual([true, true])
    // The game waits for one that runs, and a reward isn't had for it.
    let on = false
    const paused = portal.pause().then(() => { on = true })
    const reward = portal.reward()
    expect(asked).toHaveBeenCalledTimes(2)
    asked.mock.calls[1][1].adStarted()
    await vi.advanceTimersByTimeAsync(60_000)
    expect([on, portal.muted]).toEqual([false, true])
    asked.mock.calls[1][1].adFinished()
    await paused
    expect([await reward, portal.muted, portal.pauseDue]).toEqual([false, false, false])
    await vi.advanceTimersByTimeAsync(180_000)
    expect(portal.pauseDue).toBe(true)
    // An ad for a reward counts as well.
    const watched = portal.reward()
    asked.mock.calls[2][1].adStarted()
    asked.mock.calls[2][1].adFinished()
    expect([await watched, portal.pauseDue]).toEqual([true, false])
  })

  it('is silent under an ad that comes after it was given up, and asks for no other meanwhile', async () => {
    vi.useFakeTimers()
    const { portal, sdk } = await open()
    const given = portal.reward()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await given).toBe(false)
    const on = sdk.ad.requestAd.mock.calls[0][1]
    on.adStarted()
    expect([portal.muted, await portal.reward()]).toEqual([true, false])
    expect(sdk.ad.requestAd).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(180_000) // and nobody says that it ended
    expect(portal.muted).toBe(false)
  })

  it('stays silent under an ad when one given up long ago answers', async () => {
    vi.useFakeTimers()
    const { portal, sdk } = await open()
    const asked = sdk.ad.requestAd
    void portal.reward()
    await vi.advanceTimersByTimeAsync(20_000)
    const second = portal.reward()
    asked.mock.calls[1][1].adStarted()
    asked.mock.calls[0][1].adError({ code: 'unfilled' })
    expect(portal.muted).toBe(true)
    asked.mock.calls[1][1].adFinished()
    expect([await second, portal.muted]).toEqual([true, false])
  })

  it('keeps a friend waiting no longer than ten seconds for an ad to start', async () => {
    vi.useFakeTimers()
    const { portal } = await open()
    await vi.advanceTimersByTimeAsync(180_000)
    let over = false
    void portal.pause().then(() => { over = true })
    await vi.advanceTimersByTimeAsync(9_999)
    expect(over).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(over).toBe(true)
  })

  it('offers nothing during the trial', async () => {
    vi.stubEnv('VITE_TRIAL', '1')
    vi.useFakeTimers()
    const { portal, sdk } = await open()
    await vi.advanceTimersByTimeAsync(200_000)
    expect([portal.name, portal.ads, portal.pauseDue, await portal.reward(), await portal.pause()]).toEqual(['Quill', false, false, false, undefined])
    expect(sdk.ad.requestAd).not.toHaveBeenCalled()
  })

  it('offers no ads to a blocker', async () => {
    const sdk = fakeSdk()
    sdk.ad.hasAdblock.mockResolvedValue(true)
    expect((await open(sdk)).portal.ads).toBe(false)
  })

  it('reports gameplay only when it changes', async () => {
    const { portal, sdk } = await open()
    for (const on of [false, true, true, false, false, true]) portal.playing(on)
    expect(sdk.game.gameplayStart).toHaveBeenCalledTimes(2)
    expect(sdk.game.gameplayStop).toHaveBeenCalledTimes(1)
  })

  it('follows the mute setting of the site', async () => {
    const { portal, sdk } = await open()
    const changed = vi.fn()
    portal.changed = changed
    sdk.game.addSettingsChangeListener.mock.calls[0][0]({ muteAudio: true })
    expect(portal.muted).toBe(true)
    expect(changed).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['blocked', undefined],
    ['disabled here', fakeSdk({ environment: 'disabled' })],
    ['failing', fakeSdk({ init: async () => { throw new Error('no') } })],
    ['without the data module', fakeSdk({ data: { getItem: () => { throw new Error('dataModuleDisabled') } } })],
  ])('plays like the own site when the SDK is %s', async (_what, sdk) => {
    const portal = await load(sdk as ReturnType<typeof fakeSdk> | undefined)
    await portal.open()
    portal.store.setItem('a', '1')
    portal.playing(true)
    expect(local.get('a')).toBe('1')
    expect([portal.ads, portal.invite('ABCDE'), await portal.reward()]).toEqual([false, null, false])
  })

  it('does not wait for a hanging init, and does not switch storage when it ends late', async () => {
    let finish = () => {}
    const sdk = fakeSdk({ init: () => new Promise<void>((done) => { finish = done }) })
    const portal = await load(sdk)
    vi.useFakeTimers()
    const opened = portal.open()
    await vi.advanceTimersByTimeAsync(4000)
    await opened
    finish()
    await vi.advanceTimersByTimeAsync(0)
    portal.store.setItem('a', '1')
    expect(local.get('a')).toBe('1')
    expect(portal.ads).toBe(false)
  })
})

describe('own site with ads', () => {
  type Answer = { rewarded: boolean; reason: string }
  let answer: (result: Answer) => void
  let refuse: () => void

  async function visit(zone = 'Asia/Kolkata', userAgent = 'Windows') {
    vi.useFakeTimers()
    vi.stubEnv('VITE_GAMEMONETIZE', 'game-id')
    const scripts: { id: string; src: string }[] = []
    vi.stubGlobal('document', { createElement: () => ({}), head: { append: (script: { id: string; src: string }) => scripts.push(script) } })
    vi.stubGlobal('navigator', { userAgent })
    vi.stubGlobal('Intl', { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: zone }) }) })
    const portal = await load(undefined, '')
    await portal.open()
    return { portal, scripts }
  }
  async function ready() {
    const { portal, scripts } = await visit()
    const changed = vi.fn()
    portal.changed = changed
    expect([portal.ads, scripts.length]).toEqual([false, 1])
    const sdk = {
      rewardedReady: vi.fn(() => true),
      showRewarded: vi.fn(() => new Promise<Answer>((yes, no) => { answer = yes; refuse = no })),
      showBanner: vi.fn(),
    }
    window.sdk = sdk
    const say = (name: string) => window.SDK_OPTIONS!.onEvent({ name })
    return { portal, sdk, changed, starts: () => say('SDK_GAME_PAUSE'), ends: () => say('SDK_GAME_START') }
  }
  const later = (ms: number) => vi.advanceTimersByTimeAsync(ms)

  it('loads the script at the first question about ads, once, and plays on when it is blocked', async () => {
    const { portal, scripts } = await visit()
    expect(scripts).toEqual([])
    expect([portal.ads, portal.ads, portal.pauseDue]).toEqual([false, false, false])
    expect(scripts).toEqual([{ id: 'gamemonetize-sdk', src: 'https://api.gamemonetize.com/sdk.js' }])
    expect(window.SDK_OPTIONS).toMatchObject({ gameId: 'game-id', autoAd: false })
    await later(200_000)
    expect([portal.pauseDue, await portal.reward(), await portal.pause(), portal.muted]).toEqual([false, false, undefined, false])
  })

  it.each([['Europe/Berlin', 'Windows'], ['Asia/Kolkata', 'Mozilla/5.0 (Linux; Android 16)'], ['Asia/Kolkata', 'Mozilla/5.0 (iPhone)']])('never loads it in %s on %s', async (zone, agent) => {
    const { portal, scripts } = await visit(zone, agent)
    await later(200_000)
    expect([portal.ads, portal.pauseDue, scripts.length]).toEqual([false, false, 0])
  })

  it('offers a reward only while one is ready', async () => {
    const { portal, sdk } = await ready()
    expect(portal.ads).toBe(true)
    sdk.rewardedReady.mockReturnValueOnce(false)
    expect(portal.ads).toBe(false)
    sdk.rewardedReady.mockImplementationOnce(() => { throw new Error('no') })
    expect(portal.ads).toBe(false)
  })

  it('rewards what was watched to the end, for two taps at once', async () => {
    const { portal, sdk, starts, ends, changed } = await ready()
    const taps = [portal.reward(), portal.reward()]
    expect(sdk.showRewarded).toHaveBeenCalledTimes(1)
    expect(portal.muted).toBe(false)
    starts()
    expect([portal.muted, portal.ads]).toEqual([true, false])
    await later(40_000)
    ends()
    expect(portal.muted).toBe(false)
    answer({ rewarded: true, reason: 'completed' })
    expect(await Promise.all(taps)).toEqual([true, true])
    expect(changed).toHaveBeenCalledTimes(2)
  })

  it('takes the answer for the end when no other comes, and gives nothing for a skipped or failed ad', async () => {
    const { portal, sdk, starts, ends } = await ready()
    const skipped = portal.reward()
    starts()
    answer({ rewarded: false, reason: 'skipped' })
    expect([await skipped, portal.muted]).toEqual([false, false])
    const failed = portal.reward()
    refuse()
    expect(await failed).toBe(false)
    sdk.showRewarded.mockImplementationOnce(() => { throw new Error('no') })
    expect(await portal.reward()).toBe(false)
    const silent = portal.reward()
    ends() // says nothing about the ad that is still to come
    await later(19_999)
    starts()
    ends()
    await later(5000)
    expect(await silent).toBe(false)
  })

  it('goes on after an ad nobody asked for, and waits three minutes for the next', async () => {
    const { portal, sdk, starts, ends } = await ready()
    await portal.pause()
    expect(sdk.showBanner).not.toHaveBeenCalled()
    await later(180_000)
    let on = false
    void portal.pause().then(() => { on = true })
    expect(sdk.showBanner).toHaveBeenCalledTimes(1)
    await later(9000)
    starts()
    await later(60_000)
    expect([on, portal.muted]).toEqual([false, true])
    ends()
    await later(1000)
    expect([on, portal.muted, portal.pauseDue]).toEqual([true, false, false])
    await later(179_000)
    expect(portal.pauseDue).toBe(true)
  })

  it('goes on when none came, or never says that it ended', async () => {
    const { portal, starts, ends } = await ready()
    await later(180_000)
    let times = 0
    const pause = () => void portal.pause().then(() => { times++ })
    pause()
    await later(9999)
    expect(times).toBe(0)
    await later(1)
    expect([times, portal.pauseDue]).toEqual([1, true])
    pause()
    ends()
    await later(1000)
    expect([times, portal.pauseDue]).toEqual([2, true])
    // One failed, and they put another in its place.
    pause()
    ends()
    starts()
    await later(179_999)
    expect([times, portal.muted]).toEqual([2, true])
    await later(1)
    expect([times, portal.muted, portal.pauseDue]).toEqual([3, false, false])
  })

  it('is silent under an ad that starts too late, which counts as the last one', async () => {
    const { portal, starts, ends } = await ready()
    await later(180_000)
    const paused = portal.pause()
    await later(10_000)
    await paused
    starts()
    expect([portal.muted, await portal.reward()]).toEqual([true, false])
    ends()
    expect([portal.muted, portal.pauseDue]).toEqual([false, false])
  })

  it('knows Europe by its time zones', async () => {
    const { inEurope } = await import('../src/portal.ts')
    for (const zone of ['Europe/London', 'Europe/Zurich', 'Arctic/Longyearbyen', 'Atlantic/Canary', 'Atlantic/Madeira', 'Atlantic/Azores', 'Atlantic/Reykjavik', 'Atlantic/Faroe', 'Atlantic/Faeroe', 'Africa/Ceuta', 'Asia/Nicosia', 'Asia/Famagusta', 'Indian/Reunion', 'America/Martinique', 'UTC', 'Etc/UTC', '', undefined]) expect([zone, inEurope(zone)]).toEqual([zone, true])
    for (const zone of ['Asia/Kolkata', 'America/New_York', 'America/Argentina/Buenos_Aires', 'Atlantic/Bermuda', 'Africa/Lagos', 'Australia/Sydney']) expect([zone, inEurope(zone)]).toEqual([zone, false])
  })
})
