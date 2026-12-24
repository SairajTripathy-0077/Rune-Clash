// ?mine=fire,water&theirs=air&jinxed&seconds=5
import { newDuel } from '../src/rules/duel.ts'
import type { Element } from '../src/rules/spells.ts'
import type { Countdown } from '../src/types.ts'
import { createHud } from '../src/ui/hud.ts'
import { chooseWeave } from '../src/ui/weave.ts'

document.body.style.cssText = 'margin:0;height:100vh;background:linear-gradient(#1a1050,#5a1a86 45%,#2b2f86 70%,#3d3a94) center/auto 100%'
const query = new URLSearchParams(location.search)
const spent = (key: string) => (query.get(key)?.split(',') ?? []) as Element[]
const state = newDuel()
state.mages[0].spent = spent('mine')
state.mages[1].spent = spent('theirs')
state.mages[0].jinxed = query.has('jinxed')
const total = Number(query.get('seconds') ?? 25)
const time: Countdown = { left: total, total }
const root = document.querySelector<HTMLElement>('#hud')!
const hud = createHud(root)
hud.show(state)
const log: unknown[] = []
Object.assign(window, { log, time })
const start = performance.now()
if (query.has('seconds')) setInterval(() => { time.left = Math.max(0, total - (performance.now() - start) / 1000) }, 30)
chooseWeave(root, state, time, (weave) => log.push(weave.join('+'))).then((spell) => log.push(spell && spell.name))
