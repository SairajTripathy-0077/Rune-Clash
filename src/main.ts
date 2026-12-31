import '@fontsource/alegreya-sans/latin-500.css'
import '@fontsource/alegreya-sans/latin-700.css'
import '@fontsource/alegreya-sans/latin-800.css'
import './ui/theme.css' // before the screens, which build on it
import { Timer } from 'three/webgpu'
import { createAccount } from './account.ts'
import { createSound } from './audio.ts'
import { botDuel } from './bot.ts'
import { callFriend, codeIn, findOpponent, newCode, wakeRelay, type Friend } from './friend.ts'
import { portal } from './portal.ts'
import { nextSpells, withLoan } from './progress.ts'
import { newFight, revive, step, type Fight, type FightEvent, type Input } from './rules/fight.ts'
import { earn, firstWin, GIFT, levelOf, powerAt, powerOf, revivePrice } from './rules/growth.ts'
import { BATTLES, HARD, type Battle, type Foe } from './rules/ladder.ts'
import { createRecorder, openBotDuel } from './rules/replay.ts'
import { createRival, type Style } from './rules/rival.ts'
import { RATE, spellOf } from './rules/spells.ts'
import { loadProgress, saveProgress } from './save.ts'
import { clock, tick, wait } from './scene/clock.ts'
import { createDirector } from './scene/director.ts'
import { createMage } from './scene/mage.ts'
import { createStage } from './scene/stage.ts'
import { createVfx } from './scene/vfx.ts'
import { STORY } from './story.ts'
import { PLAYER_X, RIVAL_X, type Facts, type Lending, type Line, type Loan, type Mage, type Mode, type Next, type Report, type Settings } from './types.ts'
import { createAccountScreens } from './ui/account.ts'
import { createGrimoire } from './ui/grimoire.ts'
import { createHands } from './ui/hands.ts'
import { createHud, ready, showFatal } from './ui/hud.ts'
import { createScreens } from './ui/screens.ts'
import { createStory } from './ui/story.ts'

const LOW_HEALTH = 0.3
/** Seconds without word from the friend before the player is told. */
const STALLED = 0.5
/** Seconds to look for a ranked opponent before a bot steps in, and for the one found to turn up. */
const SEARCH = 20
/** Seconds a sleeping server gets to wake up first, and seconds to wait for its verdict after a duel. */
const WAKING = 90
const PATIENCE = 8
const TURN_UP = 8
/** Seconds a ranked opponent may be silent before the duel is called off, and the player may be away before it is lost. */
const SILENT = 20
const AWAY = 12
/** Seconds between two offers of double ink. */
const OFFER_GAP = 180

type Outcome = Report['outcome']
/** percent: of the health that is left. */
type Played = { outcome: Outcome; facts: Facts; health: number; percent: number }
type Advance = (read: () => Input, show: (fight: Fight, events: FightEvent[]) => void) => Fight

declare global {
  /** The visitor counter from index.html. Missing when it is blocked, still loading, or on a portal. */
  interface Window { goatcounter?: { count?(what: { path: string; event: true }): void } }
}
/** Tells the counter that something happened. It counts people, not how often they did it. */
const count = (...events: string[]) => { for (const path of events) window.goatcounter?.count?.({ path, event: true }) }
/** Plays a rewarded ad, and counts which offers players take. */
const watch = async (offer: string) => (await portal.reward()) && (count(`ad-${offer}`), true)
const today = () => new Date().toLocaleDateString('sv') // 2026-12-31, in local time

/** How far the loading screen's bar has come, 0-1. index.html draws it. */
const loaded = (part: number) => document.querySelector<HTMLElement>('#boot')?.style.setProperty('--done', String(part))

async function start(): Promise<void> {
  wakeRelay()
  const root = document.querySelector<HTMLElement>('#hud')!
  await portal.open()
  const progress = loadProgress()
  saveProgress(progress) // or a new player would get another name on every visit
  const account = createAccount()
  account.open(progress)
  const [first] = (BATTLES.at(progress.won) ?? BATTLES[0]).foes
  let parts = 0
  const part = <T>(work: Promise<T>) => work.finally(() => loaded(++parts * 0.18))
  // The rival is not in the title's picture, so nobody waits for theirs: until it is here, they wear the player's.
  const [stage, player, rival] = await Promise.all([
    part(createStage(document.querySelector<HTMLCanvasElement>('#view')!)), part(createMage('player')), part(createMage('player')),
  ])
  const mages: [Mage, Mage] = [player, rival]
  player.root.position.x = PLAYER_X
  player.root.rotation.y = Math.PI / 2
  rival.root.position.x = RIVAL_X
  rival.root.rotation.y = -Math.PI / 2
  stage.scene.add(player.root, rival.root)

  /** At the other end of the line, while there is one. */
  let friend: Friend | null = null
  /** What to do when a ranked opponent has been silent for too long. A friend is waited for. */
  let silent: (() => void) | null = null
  const vfx = createVfx(stage)
  const hud = createHud(root)
  const sound = createSound()
  const hands = createHands(root)
  const book = createGrimoire(root, sound)
  const story = createStory(root)
  const people = createAccountScreens(root, account, progress)
  const director = createDirector({ stage, vfx, hud, sound, mages })
  const hand = () => ({
    book: progress.equipped, name: progress.name, level: levelOf(progress.xp), rating: progress.rating, power: powerOf(progress),
  })
  const browse = async () => {
    stage.shot('book')
    await book.browse(progress, freeUpgrade())
    stage.shot(friend ? 'fight' : 'title')
    friend?.show({ ...hand(), ready: false })
  }
  const apply = (s: Settings) => {
    sound.volume(portal.muted ? 0 : s.volume, portal.muted ? 0 : s.music)
    stage.quality(s.quality)
    root.classList.toggle('lefty', s.lefty)
  }
  const screens = createScreens(root, apply, browse)
  apply(screens.settings)
  account.changed = () => { screens.refresh(); people.refresh() }
  portal.changed = () => apply(screens.settings)

  for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, () => sound.unlock(), true)
  addEventListener('click', (e) => { if (e.target instanceof Element && e.target.closest('button')) sound.press() }, true)

  /** Runs once per frame while a duel is on. */
  let running: (() => void) | null = null
  const timer = new Timer()
  timer.connect(document)
  function frame(): void {
    timer.update()
    tick(screens.paused ? 0 : timer.getDelta() * (running && !friend ? screens.settings.pace : 1))
    running?.()
    portal.playing(running !== null && !screens.paused)
    player.update()
    rival.update()
    vfx.update()
    stage.render()
  }

  // ---- story ----

  /** One battle after the other, until the player has had enough. */
  async function campaign(battle: Battle, hard: boolean): Promise<void> {
    for (let told = false, lending = lend(); ;) {
      const next = await fightStory(battle, hard, told, lending)
      if (next === 'left') return
      told = next === 'again'
      if (told) continue
      const after = BATTLES[BATTLES.indexOf(battle) + 1]
      if (!after || hard) return
      battle = after
      lending = lend()
    }
  }

  /** The six for a battle, one of which can be borrowed for an ad. Nothing of it is saved. */
  function lend(): Lending {
    let loan: Loan | null = null
    const offered = () => nextSpells(progress).map(spellOf)
    return {
      get six() { return withLoan(progress.equipped, loan) },
      get spell() { return loan?.spell ?? null },
      get watch() { return !loan && portal.ads && offered().length ? () => watch('borrow') : null },
      async choose() {
        stage.shot('book')
        loan = await book.borrow(progress, offered())
        stage.shot('fight')
      },
      end: () => { loan = null },
    }
  }

  const summon = (foe: Pick<Foe, 'name' | 'mage' | 'echo'>) => screens.arriving(foe, rival.wear(foe.mage, foe.echo))

  /** told: the player has just heard what comes before. lending: for as long as they try this battle. 'ladder' only after a win: on to the next one. */
  async function fightStory(battle: Battle, hard: boolean, told: boolean, lending: Lending): Promise<Next | 'left'> {
    const fresh = BATTLES.indexOf(battle) === progress.won
    const { before, after } = STORY[battle.id]
    if (!told && !hard) await talk(before, battle.foes[0])
    await summon(battle.foes[0])
    pose('fight')
    if (battle.kind !== 'lesson') { // where a new player learns by playing, at once
      if ((await screens.versus(battle, hard, lending)) === 'back') return 'left'
      pose('fight') // the pages can be changed there, and the book moves the camera
    }
    count('duel', `duel-${battle.id}`)
    const began = performance.now()
    const played = await meetAll(battle, hard, lending.six)
    note('story', played, began, battle, hard, lending.six)
    if (!played) return 'left'
    const { outcome } = played
    if (outcome === 'win') lending.end()
    const level = Math.max(...battle.foes.map((f) => f.level)) + (hard ? HARD : 0)
    if (outcome === 'win') {
      count(`beat-${battle.id}`)
      if (fresh) progress.won++
      if (hard && !progress.hard.includes(battle.id)) progress.hard.push(battle.id)
    }
    const next = await report(played, battle.foes.at(-1)!.name, 'story', level, hard)
    if (outcome !== 'win') return next === 'again' ? next : 'left'
    if (fresh) await talk(after, battle.foes.at(-1)!)
    const offered = battle.pages.filter((id) => !progress.known.includes(id)).map(spellOf)
    if (offered.length) {
      stage.shot('book')
      await book.learn(progress, offered)
    }
    return next
  }

  async function talk(lines: Line[], foe: Foe): Promise<void> {
    if (!lines.length) return
    // On a slow line, nobody should turn up after their own words.
    for (const who of new Set(lines.map((l) => l.who))) if (!['', 'you', 'echo', 'page'].includes(who)) fetch(`${import.meta.env.BASE_URL}models/${who}.glb`).catch(() => {})
    await summon(foe)
    pose('talk')
    // Whoever speaks steps in front of the camera, alive: only an echo looks like one. Until its own duel the page borrows Vesper.
    await story.talk(lines, (who) => {
      if (who === 'echo') void rival.wear(foe.mage, foe.echo)
      else if (who === 'page') void rival.wear(foe.mage === 'page' ? 'page' : 'vesper')
      else if (who && who !== 'you') void rival.wear(who)
    })
  }

  /** Every opponent of a battle in turn. The player keeps their health, and can get back up once. */
  async function meetAll({ id, kind, foes, twist }: Battle, hard: boolean, six: string[]): Promise<Played | null> {
    const facts: Facts = { seconds: 0, parries: 0, perfects: 0 }
    let played: Played | null = null
    let canRise = kind !== 'lesson'
    for (const foe of foes) {
      if (played) {
        await summon(foe)
        pose('fight')
      }
      const level = foe.level + (hard ? HARD : 0)
      const pages: string[] = foe.book ?? progress.equipped
      const style: Style = hard ? { ...foe.style, react: Math.round(foe.style.react * 0.8), fizzle: foe.style.fizzle / 2 } : foe.style
      const fight = newFight([six, pages], { powers: [powerOf(progress), powerAt(level, pages)], twist, start: played?.health })
      const lesson = kind === 'lesson' ? story.lesson() : null
      const advance = local(fight, createRival(style, Math.floor(Math.random() * 2 ** 31)), lesson?.see)
      for (;;) {
        played = await play(foe.name, advance, facts, { veiled: twist === 'veiled', rival: foe, six })
        if (played?.outcome !== 'lose' || !canRise) break
        canRise = false
        const price = revivePrice(level)
        const affordable = progress.ink >= price ? price : null
        let how = await screens.fallen(foe.name, affordable, portal.ads)
        // No ad came: the other ways are still open.
        if (how === 'ad' && !(await watch('rise'))) how = await screens.fallen(foe.name, affordable, false)
        if (how === 'no') break
        if (how === 'ink') {
          progress.ink -= price
          saveProgress(progress)
        }
        count(`rise-${id}`)
        revive(fight, 0)
        pose('fight')
      }
      lesson?.end()
      if (played?.outcome !== 'win') return played
    }
    return played
  }

  /** The computer plays the other side. A fixed step keeps every computer's fight identical, whatever its frame rate. */
  function local(fight: Fight, think: ReturnType<typeof createRival>, see?: (fight: Fight, events: FightEvent[]) => void, note = (input: Input) => input): Advance {
    let owed = 0
    return (read, show) => {
      owed += clock.dt * RATE
      for (; owed >= 1 && fight.outcome === null; owed--) {
        const events = step(fight, [note(read()), think(fight, 1)])
        show(fight, events)
        see?.(fight, events)
      }
      return fight
    }
  }

  // ---- ranked ----

  async function ranked(): Promise<void> {
    while ((await duelRanked()) === 'again');
  }

  async function duelRanked(): Promise<Next | 'left'> {
    const over = new AbortController()
    const found = new AbortController()
    let refused = ''
    const awake = account.reach(WAKING)
    const looking = awake.then(async (there) => {
      if (!there) return null
      setTimeout(() => over.abort(), SEARCH * 1000)
      const room = await findOpponent(account.ticket, over.signal)
      return room && turnUp(room)
    }).catch((error: Error) => {
      refused = error.message // banned, or this page is older than the server's rules
      return null
    }).finally(() => found.abort(''))
    const answer = await screens.search(progress, SEARCH, found.signal, awake)
    over.abort()
    if (answer === 'back') {
      void looking.then((line) => line?.hangUp())
      return 'left'
    }
    const line = friend = await looking
    if (refused) {
      await screens.notice(refused)
      return 'left'
    }
    return line ? duelStranger(line) : duelBot()
  }

  /** Nobody came. The server makes the bot and runs the duel again from the player's moves, to see how it ended. */
  async function duelBot(): Promise<Next | 'left'> {
    const me = { ...hand() }
    const terms = await account.bot() ?? { id: null, ...botDuel(me) }
    const { id, bot } = terms
    await summon({ name: bot.name, mage: bot.mage, echo: null })
    pose('fight')
    await screens.matched(me, { ...bot, bot: true })
    count('duel', 'duel-ranked', 'duel-bot')
    const { fight, think } = openBotDuel(terms)
    const recorder = createRecorder()
    const played = await play(bot.name, local(fight, think, undefined, recorder.add), { seconds: 0, parries: 0, perfects: 0 }, { ranked: true, rival: { mage: bot.mage, echo: null } })
    if (!played) {
      if (id !== null) void account.finish(id, [])
      return 'left'
    }
    const rated = id === null ? null : await soonOr(account.finish(id, recorder.moves))
    return report(played, bot.name, 'ranked', bot.level, false, rated,
      rated ? undefined : id === null ? 'The arena can’t be reached, so this duel doesn’t count for your rank.' : 'Your rank follows as soon as the arena answers.')
  }

  /** The server watches the duel and decides. Whoever leaves in the middle has lost. */
  async function duelStranger(line: Friend): Promise<Next | 'left'> {
    const them = { ...line.theirs! }
    const rival = { mage: 'friend', echo: null }
    await summon({ name: them.name, ...rival })
    pose('fight')
    await screens.matched({ ...hand() }, { ...them, bot: false, mage: rival.mage })
    count('duel', 'duel-ranked', 'duel-stranger')
    clock.shared = true
    let news = ''
    const callOff = (why: string) => { news = why; line.hangUp(true) }
    // Behind another tab the game stands still, and the opponent would wait for nothing.
    let away: ReturnType<typeof setTimeout>
    const hidden = () => {
      clearTimeout(away)
      if (document.hidden) away = setTimeout(() => { gone = true; line.hangUp() }, AWAY * 1000)
    }
    let gone = false
    document.addEventListener('visibilitychange', hidden)
    hidden() // they may have been away since before the match was found
    const slow = setTimeout(callOff, SILENT * 1000, 'Your opponent didn’t get ready, so this duel doesn’t count.')
    line.show({ ...hand(), ready: true })
    await until(line, () => line.duel !== null)
    clearTimeout(slow)
    const begun = line.duel !== null
    silent = () => callOff('Your opponent stopped answering, so this duel doesn’t count.')
    const facts: Facts = { seconds: 0, parries: 0, perfects: 0 }
    let played = begun ? await play(them.name, (read, show) => line.advance(clock.realDt * RATE, read, show), facts, { ranked: true, rival }) : null
    silent = null
    document.removeEventListener('visibilitychange', hidden)
    clearTimeout(away!)
    if (!played && begun && line.left) played = { outcome: 'win', facts, health: 0, percent: 0 }
    const broke = !played && !gone && (news || (line.over.aborted && line.over.reason))
    const rated = played && await line.rated
    line.hangUp()
    friend = null
    clock.shared = false
    if (rated) account.rated(rated)
    else account.refresh()
    if (played) return report(played, them.name, 'ranked', them.level, false, rated, rated ? undefined : 'This duel doesn’t count for your rank.')
    if (gone || broke) {
      stage.shot('title')
      await screens.notice(broke || 'You were away for too long, so this duel counts as lost.')
    }
    return 'left'
  }

  /** The answer, or null when it takes so long that the player would wonder. */
  const soonOr = <T>(work: Promise<T>) => Promise.race([work, new Promise<null>((done) => setTimeout(done, PATIENCE * 1000, null))])

  /** Calls a room the server named. null when the other one doesn't come. */
  async function turnUp({ code, key }: { code: string; key: string }): Promise<Friend | null> {
    const line = callFriend(code, { ...hand(), ready: false }, 'Your opponent', key)
    const patience = setTimeout(() => line.hangUp(), TURN_UP * 1000)
    await until(line, () => line.theirs !== null)
    clearTimeout(patience)
    return line.over.aborted ? null : line
  }

  /** Resolves when it is true, or the line is over. */
  const until = (line: Friend, there: () => boolean) => new Promise<void>((done) => {
    line.changed = () => { if (there() || line.over.aborted) done() }
    line.changed()
  })

  // ---- a friend ----

  /** Until one of the two has had enough. */
  async function duelFriend(invited: string | null): Promise<void> {
    for (let code = invited ?? newCode(); ;) {
      friend = callFriend(code, { ...hand(), ready: false })
      const answer = await screens.lobby(friend, code, invited !== null, progress.equipped)
      if (!answer) break // they are here, or the line is over
      friend.hangUp()
      if (answer === 'back') break
      code = invited = answer
    }
    const { over } = friend
    if (!over.aborted) await rival.wear('friend')
    clock.shared = true
    while (!over.aborted) {
      pose('fight')
      friend.show({ ...hand(), ready: false })
      if (await screens.meet(friend, progress)) break
      if (!friend.duel) continue
      const { advance } = friend
      count('duel', 'duel-friend')
      const { name, level } = friend.theirs!
      const began = performance.now()
      const played = await play(name, (read, show) => advance(clock.realDt * RATE, read, show), { seconds: 0, parries: 0, perfects: 0 })
      note('friend', played, began)
      if (!played || (await report(played, name, 'friend', level, false)) === 'ladder') break
      if (portal.pauseDue && !over.aborted) await screens.interlude(portal.pause())
    }
    const news: string = over.reason ?? ''
    friend.hangUp()
    friend = null
    clock.shared = false
    history.replaceState(null, '', location.pathname + location.search) // or a reload would call them again
    stage.shot('title')
    if (news) await screens.notice(news)
  }

  // ---- any duel ----

  function pose(shot: 'fight' | 'talk' | 'title'): void {
    for (const mage of mages) mage.pose('idle')
    stage.shot(shot)
  }

  /** From the countdown to the last blow. advance runs the ticks that are due. facts are added to. null: someone left. */
  async function play(name: string, advance: Advance, facts: Facts, { veiled = false, ranked = false, six = progress.equipped, rival = { mage: 'friend', echo: null } as { mage: string; echo: number | null } } = {}): Promise<Played | null> {
    let left = false
    let cast: Input['cast'] = null

    hud.open(['You', name], veiled, rival)
    screens.inDuel(true, () => { left = true }, friend !== null, ranked)
    sound.music('duel')
    for (const [i, word] of ['3', '2', '1'].entries()) {
      hud.shout(word)
      sound.count(3 - i)
      await wait(0.7)
    }
    hud.shout('Duel!')
    sound.count(0)

    hands.open(six.map(spellOf), {
      rune(page, tier) {
        cast = { page, tier }
        if (tier === 'perfect') facts.perfects++
        sound.verdict(tier)
      },
      slip: () => sound.slip(),
    })
    const read = (): Input => {
      const mine = { guard: hands.guard, drawing: hands.drawing > 0, cast }
      cast = null
      return mine
    }
    const show = (fight: Fight, events: FightEvent[]) => {
      for (const e of events) if (e.type === 'parry' && e.side === 0) facts.parries++
      director.show(fight, events)
    }
    let from: number | null = null
    const fight = await new Promise<Fight>((over) => {
      let tense = false
      let silence = 0
      running = () => {
        const fight = advance(read, show)
        from ??= fight.tick
        director.update(fight, hands.drawing, friend?.duel?.delay)
        silence = friend?.duel?.waiting ? silence + clock.realDt : 0
        hud.stalled(silence > STALLED)
        if (silence > SILENT) silent?.()
        if (!tense && fight.fighters.some((f) => f.health < f.fullHealth * LOW_HEALTH)) {
          tense = true
          sound.music('tense')
        }
        if (friend?.over.aborted) left = true
        if (fight.outcome !== null || left) over(fight)
      }
    })
    running = null
    hands.close()
    screens.inDuel(false, () => {})
    if (left && fight.outcome === null) {
      hud.close()
      director.clear()
      return null
    }

    sound.music(null)
    await director.finish(fight)
    hud.close()
    const outcome = fight.outcome === 'draw' ? 'draw' : fight.outcome === 0 ? 'win' : 'lose'
    sound.outcome(outcome)
    if (outcome !== 'draw') stage.shot(outcome === 'win' ? 'victory' : 'defeat')
    await wait(0.9)
    facts.seconds += Math.round((fight.tick - from!) / RATE)
    const { health, fullHealth } = fight.fighters[0]
    return { outcome, facts, health, percent: Math.round((100 * health) / fullHealth) }
  }

  /** For the statistics on the admin page. played: null when they left in the middle. */
  function note(mode: 'story' | 'friend', played: Played | null, began: number, battle: Battle | null = null, hard = false, six = progress.equipped): void {
    const { seconds, parries, perfects } = played?.facts ?? { seconds: Math.round((performance.now() - began) / 1000), parries: 0, perfects: 0 }
    account.report({
      mode, battle: battle?.id ?? null, hard, outcome: played?.outcome ?? null, seconds, parries, perfects,
      level: levelOf(progress.xp), book: six, health: played?.percent ?? 0,
    })
  }

  let offered = -Infinity
  /** Pays for the duel, saves, and shows it all. level: the opponent's. */
  async function report({ outcome, facts }: Played, name: string, mode: Mode, level: number, hard: boolean, rating: Report['rating'] = null, why?: string): Promise<Next> {
    const earned = { ...earn({ mode, outcome, level, hard }), firstWin: outcome === 'win' && firstWin(progress, today()) }
    if (earned.firstWin) {
      earned.ink *= 2
      progress.winDay = today()
    }
    const xp = { before: progress.xp, after: progress.xp + earned.xp }
    progress.xp = xp.after
    progress.ink += earned.ink
    saveProgress(progress)
    const gap = OFFER_GAP - (performance.now() - offered) / 1000
    const double = !portal.ads || !earned.ink ? null : gap > 0 ? Math.ceil(gap) : async () => {
      if (!(await watch('double'))) return false
      offered = performance.now()
      progress.ink += earned.ink
      saveProgress(progress)
      return true
    }
    return screens.result({ outcome, name, facts, mode, earned, xp, rating, note: why, double })
  }

  /** Once a day, for an ad. */
  const gift = () => (portal.ads && progress.giftDay !== today() ? async () => {
    if (!(await watch('gift'))) return 0
    progress.giftDay = today()
    progress.ink += GIFT
    saveProgress(progress)
    return GIFT
  } : null)

  /** Once a day, for an ad, a spell gets a level for free. The book does that. */
  const freeUpgrade = () => (portal.ads && progress.upgradeDay !== today() ? async () => {
    if (!(await watch('upgrade'))) return false
    progress.upgradeDay = today()
    return true
  } : null)

  loaded(0.95) // the bar glides there while the graphics chip gets ready
  await stage.warm()
  loaded(1)
  await stage.renderer.setAnimationLoop(frame)
  if (new URLSearchParams(location.search).has('stats')) showStats(stage.stats)
  ready()
  rival.wear(first.mage).catch(() => {}) // it is asked for again when they meet

  addEventListener('hashchange', () => { if (codeIn(location.hash.slice(1))) location.reload() })
  let invited = codeIn(location.hash.slice(1)) ?? portal.invited
  let told: string | null = null
  for (;;) {
    pose('title')
    sound.music('title')
    const news = account.me?.notice ?? null
    if (news && news !== told) await screens.notice(news)
    told = news
    let choice = invited ? 'friend' as const : await screens.menu(progress, gift, account)
    if (choice === 'map') {
      const chosen = await story.map(progress)
      if (!chosen) continue
      choice = chosen
    }
    if (choice === 'board' || choice === 'account') await people[choice]()
    else if (choice === 'friend') {
      await duelFriend(invited)
      invited = null
    } else if (choice === 'ranked') await ranked()
    else await campaign(choice.battle, choice.hard)
  }
}

function showStats(read: () => object): void {
  const box = document.body.appendChild(document.createElement('pre'))
  box.style.cssText = 'position:fixed;top:0;left:0;margin:0;padding:8px;background:#000c;color:#fff;font:14px monospace;pointer-events:none;z-index:99'
  let frames = 0
  let worst = 0
  let since = performance.now()
  let last = since
  const count = () => {
    frames++
    const now = performance.now()
    worst = Math.max(worst, now - last)
    last = now
    if (now - since >= 1000) {
      box.textContent = JSON.stringify({ fps: Math.round((frames * 1000) / (now - since)), worstMs: Math.round(worst), ...read() }, null, 1)
      frames = worst = 0
      since = now
    }
    requestAnimationFrame(count)
  }
  count()
}

start().catch((error: unknown) => {
  console.error(error)
  showFatal('The 3D scene could not start. Try updating your browser or graphics driver, then reload.')
})
