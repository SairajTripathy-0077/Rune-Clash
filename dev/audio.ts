// Renders every sound offline, measures it and draws waveform + spectrogram. Temporary.
import { createSound, soundOn } from '../src/audio.ts'
import { ELEMENTS, SPELLS, type Element, type Spell } from '../src/rules/spells.ts'

const RATE = 32000
const SECONDS = 4
type Play = (s: ReturnType<typeof soundOn>) => void

let left = 0
async function render(play: Play, later: [number, Play][] = []) {
  const ctx = new OfflineAudioContext(2, RATE * SECONDS, RATE)
  const s = soundOn(ctx)
  for (const [at, f] of later) ctx.suspend(at).then(() => { f(s); ctx.resume() })
  play(s)
  const buffer = await ctx.startRendering()
  await new Promise((r) => setTimeout(r, 30))
  left = Math.max(left, s.voices())
  return [buffer.getChannelData(0), buffer.getChannelData(1)]
}

function fft(re: Float32Array, im: Float32Array) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) [re[i], re[j]] = [re[j], re[i]]
  }
  for (let len = 2; len <= n; len <<= 1)
    for (let i = 0; i < n; i += len)
      for (let k = 0; k < len / 2; k++) {
        const a = (-2 * Math.PI * k) / len
        const c = Math.cos(a), s = Math.sin(a), j = i + k + len / 2
        const x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c
        re[j] = re[i + k] - x; im[j] = im[i + k] - y
        re[i + k] += x; im[i + k] += y
      }
}

const N = 1024
function frames(data: Float32Array) {
  const out: Float32Array[] = []
  for (let at = 0; at + N <= data.length; at += N / 2) {
    const re = new Float32Array(N), im = new Float32Array(N)
    for (let i = 0; i < N; i++) re[i] = data[at + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N))
    fft(re, im)
    out.push(Float32Array.from({ length: N / 2 }, (_, i) => Math.hypot(re[i], im[i])))
  }
  return out
}

function measure([l, r]: Float32Array[]) {
  let peak = 0, sum = 0, nan = 0, last = 0, tail = 0, jump = 0
  for (const d of [l, r])
    for (let i = 0; i < d.length; i++) {
      const v = d[i], a = Math.abs(v)
      if (!Number.isFinite(v)) nan++
      peak = Math.max(peak, a)
      sum += v * v
      if (a > 0.002) last = Math.max(last, i)
      if (i > d.length - RATE * 0.2) tail = Math.max(tail, a)
      if (i) jump = Math.max(jump, Math.abs(v - d[i - 1]))
    }
  let weighted = 0, total = 0
  for (const f of frames(l)) f.forEach((m, i) => { weighted += m * m * ((i * RATE) / N); total += m * m })
  return {
    peak: +peak.toFixed(3), rms: +Math.sqrt(sum / (2 * l.length)).toFixed(4), seconds: +(last / RATE).toFixed(2),
    centroid: Math.round(weighted / (total || 1)), tail: +tail.toFixed(5), maxStep: +jump.toFixed(3), nan,
  }
}

const TIERS = ['fizzle', 'steady', 'perfect'] as const
type S = ReturnType<typeof soundOn>
const spell = (id: string) => SPELLS.find((x) => x.id === id)!
const pure = (e: Element): Spell => ({ ...spell('fireball'), id: e, weave: [e, e] })
const at = (t: number, f: (s: S) => void) => [t, f] as [number, Play]
const cases: [string, Play, [number, Play][]?][] = [
  ['charge 0.33-0.66-1-0', (s) => s.charge(0.33), [at(1, (s) => s.charge(0.66)), at(2, (s) => s.charge(1)), at(3, (s) => s.charge(0))]],
  ['stroke acc 20', (s) => s.stroke(0, 20)],
  ['stroke acc 100', (s) => s.stroke(0, 100)],
  ...TIERS.map((t) => ['verdict ' + t, (s) => s.verdict(t)] as [string, Play]),
  ...ELEMENTS.map((e) => ['launch ' + e, (s) => s.launch(pure(e), 'perfect')] as [string, Play]),
  ...ELEMENTS.map((e) => ['impact ' + e, (s) => s.impact(pure(e), 'perfect')] as [string, Play]),
  ...SPELLS.map((x) => [x.id + ' launch', (s) => s.launch(x, 'perfect')] as [string, Play]),
  ...SPELLS.map((x) => [x.id + ' impact', (s) => s.impact(x, 'perfect')] as [string, Play]),
  ...TIERS.map((t) => ['launch ' + t, (s) => s.launch(spell('firestorm'), t)] as [string, Play]),
  ...TIERS.map((t) => ['impact ' + t, (s) => s.impact(spell('firestorm'), t)] as [string, Play]),
  ['blocked held', (s) => s.blocked(false)],
  ['blocked broken', (s) => s.blocked(true)],
  ['hurt 5', (s) => s.hurt(5)],
  ['hurt 34', (s) => s.hurt(34)],
  ...(['heal', 'burn', 'jinx', 'drain', 'crumble'] as const).map((k) => ['cue ' + k, (s) => s.cue(k)] as [string, Play]),
  ...[0, 1, 2, 3, -1].map((i) => ['pick ' + i, (s) => s.pick(i)] as [string, Play]),
  ...[5, 1].map((n) => ['tick ' + n, (s) => s.tick(n)] as [string, Play]),
  ['press', (s) => s.press()],
  ...(['win', 'lose', 'draw'] as const).map((r) => ['outcome ' + r, (s) => s.outcome(r)] as [string, Play]),
  ['two grand + blocked', (s) => { s.charge(1); s.launch(spell('meteor'), 'perfect'); s.launch(spell('thunderhead'), 'perfect'); s.impact(spell('meteor'), 'perfect'); s.impact(spell('thunderhead'), 'perfect'); s.blocked(true); s.outcome('win') }, [at(1, (s) => s.charge(0))]],
  ['spam', () => {}, Array.from({ length: 40 }, (_, i) => at(0.01 + i * 0.03, (s) => { s.pick(i % 4); s.press(); s.impact(spell('meteor'), 'perfect'); s.launch(spell('ice-lance'), 'perfect'); s.charge(i < 39 ? i % 2 : 0) }))],
  ['music only', (s) => { s.volume(0, 1); s.music('duel') }],
  ['music ducked', (s) => { s.volume(0, 1); s.music('duel') }, [at(1, (s) => s.impact(spell('meteor'), 'perfect'))]],
  ['all at full', (s) => { s.music('tense'); s.impact(spell('meteor'), 'perfect'); s.impact(spell('thunderhead'), 'perfect'); s.blocked(true) }],
  ['volume 0', (s) => s.volume(0, 0), [at(0.5, (s) => s.impact(spell('meteor'), 'perfect'))]],
]

const g = (document.getElementById('c') as HTMLCanvasElement).getContext('2d')!
const report: Record<string, ReturnType<typeof measure>> = {}
Object.assign(window, { report })
// The whole set takes longer than one browser run allows: ?part=0..15 does a sixteenth.
const part = Number(new URLSearchParams(location.search).get('part') ?? 0)
const size = Math.ceil(cases.length / 16)
const mine = cases.slice(part * size, (part + 1) * size)
for (let n = 0; n < mine.length; n++) {
  const [name, play, later] = mine[n]
  const data = await render(play, later)
  const m = (report[name] = measure(data))
  // Loudness 1.25-2.5 s: shows the music dipping under an impact.
  if (name.startsWith('music')) Object.assign(m, { rms: +Math.hypot(...data[0].subarray(1.5 * RATE, 2.25 * RATE).map((v) => v / Math.sqrt(0.75 * RATE))).toFixed(4) })
  if (name.startsWith('charge')) Object.assign(window, { chargeRms: [0, 1, 2].map((i) => +Math.hypot(...data[0].subarray((i + 0.5) * RATE, (i + 1.2) * RATE).map((v) => v / Math.sqrt(0.7 * RATE))).toFixed(4)) })
  const x = (n % 6) * 213 + 4, y = Math.floor(n / 6) * 66, w = 205
  g.fillStyle = '#dfe'
  g.font = '11px monospace'
  g.fillText(`${name} ${m.peak} ${m.centroid}Hz`, x, y + 9)
  g.fillStyle = '#6cf'
  const per = data[0].length / w
  for (let i = 0; i < w; i++) {
    let lo = 0, hi = 0
    for (let j = Math.floor(i * per); j < (i + 1) * per; j++) { lo = Math.min(lo, data[0][j]); hi = Math.max(hi, data[0][j]) }
    g.fillRect(x + i, y + 22 - hi * 11, 1, Math.max(0.5, (hi - lo) * 11))
  }
  const spec = frames(data[0])
  for (let i = 0; i < w; i++) {
    const f = spec[Math.floor((i / w) * spec.length)]
    for (let row = 0; row < 30; row++) {
      // Log frequency, 40 Hz at the bottom to 16 kHz at the top.
      const bin = (40 * 400 ** (row / 30) * N) / RATE
      const b = Math.floor(bin), db = 20 * Math.log10(f[b] + (f[b + 1] - f[b]) * (bin - b) + 1e-9)
      const v = Math.max(0, Math.min(1, (db + 40) / 80))
      g.fillStyle = `rgb(${255 * v * v},${255 * v ** 3},${40 + 180 * v - 100 * v ** 4})`
      g.fillRect(x + i, y + 63 - row, 1, 1)
    }
  }
}

// The real-context wrapper: silent before unlock, no throws after.
const sound = createSound()
const all = () => { sound.music('duel'); sound.blocked(true); sound.hurt(9); sound.cue('heal'); sound.pick(1); sound.tick(2); sound.press(); sound.outcome('draw'); sound.music(null); sound.charge(0.5); sound.stroke(0, 50); sound.verdict('steady'); sound.launch(SPELLS[0], 'steady'); sound.impact(SPELLS[0], 'steady'); sound.volume(0.5, 0.5); sound.charge(0) }
all(); sound.unlock(); sound.unlock(); all()
Object.assign(window, { left: () => left })

Object.assign(window, { done: true })
