// Offline checks: renders the bank, then plays ten seconds of combat from it. Temporary.
import { createSound, renderBank, soundOn, type Bank } from '../src/audio.ts'
import { SPELLS, spellOf } from '../src/rules/spells.ts'

const RATE = 32000
type S = ReturnType<typeof soundOn>
type Event = [at: number, play: (s: S) => void]

// When each played source sounds, in audio time, to count how many overlap.
let spans: [number, number][] = []
const start = AudioBufferSourceNode.prototype.start
const stop = AudioBufferSourceNode.prototype.stop
const spanOf = new WeakMap<AudioBufferSourceNode, [number, number]>()
function count() {
  AudioBufferSourceNode.prototype.start = function (...args) {
    const from = this.context.currentTime
    const span: [number, number] = [from, this.loop ? 1e9 : from + this.buffer!.duration / this.playbackRate.value]
    spanOf.set(this, span)
    spans.push(span)
    start.apply(this, args)
  }
  AudioBufferSourceNode.prototype.stop = function (when = 0) {
    const span = spanOf.get(this)
    if (span) span[1] = Math.min(span[1], Math.max(when, span[0]))
    stop.call(this, when)
  }
}
const overlap = () => Math.max(...spans.map(([t]) => spans.filter(([a, b]) => a <= t && b > t).length))

async function render(bank: Bank, events: Event[], seconds: number, silent = false) {
  const ctx = new OfflineAudioContext(2, RATE * seconds, RATE)
  const s = silent ? null : soundOn(ctx, bank)
  let voices = 0
  const at = new Map<number, Event[1][]>()
  for (const [t, play] of events) {
    const key = Math.round((t + 0.25) * 100) / 100
    at.set(key, [...(at.get(key) ?? []), play])
  }
  for (const [t, plays] of at)
    ctx.suspend(t).then(() => {
      if (s) {
        for (const play of plays) play(s)
        voices = Math.max(voices, s.voices())
      }
      ctx.resume()
    })
  const from = performance.now()
  const buffer = await ctx.startRendering()
  return { data: [buffer.getChannelData(0), buffer.getChannelData(1)], ms: performance.now() - from, voices }
}

function peakOf(data: Float32Array[]) {
  let peak = 0, nan = 0
  for (const d of data)
    for (const v of d) {
      if (!Number.isFinite(v)) nan++
      peak = Math.max(peak, Math.abs(v))
    }
  return { peak: +peak.toFixed(3), nan }
}

/** Both sides casting on top of each other, far denser than a real fight. */
function combat(): Event[] {
  const events: Event[] = [
    [0, (s) => s.music('tense')],
    [8, (s) => { s.impact(spellOf('meteor'), 'perfect'); s.impact(spellOf('thunderhead'), 'perfect'); s.blocked(true); s.parry(4); s.warn(spellOf('maelstrom')) }],
    [9.9, (s) => s.charge(0)],
  ]
  for (let i = 0; i < 24; i++) {
    const t = 0.2 + i * 0.4, a = SPELLS[i % SPELLS.length], b = SPELLS[(i * 7 + 3) % SPELLS.length]
    events.push(
      [t, (s) => { s.warn(a); s.launch(a, 'perfect'); s.launch(b, 'perfect'); s.charge(0.8); s.guard(i % 2 === 0) }],
      [t + 0.2, (s) => { s.impact(a, 'perfect'); s.parry(i % 6); s.hurt(12); s.clash(); s.cue('burn'); s.press() }],
    )
  }
  return events
}

const out: Record<string, unknown> = {}
Object.assign(window, { out })
const bank: Bank = new Map()
let from = performance.now()
const ready: Record<string, number> = {}
await renderBank(bank, () => {
  for (const key of bank.keys()) ready[key] ??= Math.round(performance.now() - from)
})
let bytes = 0, music = 0, worst = 0, nan = 0
for (const [key, buffer] of bank) {
  const size = buffer.length * 4
  bytes += size
  if (key.startsWith('music')) music += size
  const m = peakOf([buffer.getChannelData(0)])
  worst = Math.max(worst, m.peak)
  nan += m.nan
}
out.bank = { buffers: bank.size, MB: +(bytes / 1e6).toFixed(1), musicMB: +(music / 1e6).toFixed(1), worstPeak: worst, nan, titleMs: ready['music:title'], effectsMs: ready['learned#0'], allMs: Math.round(performance.now() - from) }
out.loops = ['title', 'duel', 'tense'].map((mood) => {
  const d = bank.get('music:' + mood)!.getChannelData(0)
  let step = 0
  for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]))
  return { mood, s: +(d.length / RATE).toFixed(1), ...peakOf([d]), seamStep: +Math.abs(d[0] - d[d.length - 1]).toFixed(4), maxStep: +step.toFixed(4) }
})

count()
const events = combat()
const base: number[] = [], full: number[] = []
let result
for (let i = 0; i < 3; i++) {
  base.push((await render(bank, events, 10.5, true)).ms)
  spans = []
  result = await render(bank, events, 10.5)
  full.push(result.ms)
}
const best = (list: number[]) => Math.round(Math.min(...list))
out.combat = { ...peakOf(result!.data), renderMs: best(full), emptyMs: best(base), realtime: +(best(full) / 10500).toFixed(3), net: +((best(full) - best(base)) / 10500).toFixed(3), voices: result!.voices, maxSources: overlap(), liveNodes: 5 + 2 * overlap() }

// The real-context wrapper: silent before unlock, no throws after.
const sound = createSound()
const all = () => {
  sound.volume(0.5, 0.5); sound.music('duel'); sound.charge(0.5); sound.verdict('steady'); sound.slip(); sound.warn(SPELLS[0])
  sound.launch(SPELLS[0], 'steady'); sound.impact(SPELLS[0], 'steady'); sound.clash(); sound.guard(true); sound.blocked(true); sound.parry(1)
  sound.hurt(9); sound.cue('focus'); sound.press(); sound.count(2); sound.outcome('draw'); sound.learned(); sound.charge(0); sound.music(null)
}
all(); sound.unlock(); sound.unlock(); all()
document.body.style.cssText = 'margin:8px;background:#0c0820;color:#f2e6cf;font:12px monospace;white-space:pre-wrap'
document.body.textContent = JSON.stringify(out, null, 1)
Object.assign(window, { done: true })
