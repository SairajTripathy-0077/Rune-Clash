// Listen with the buttons, or check offline: await run('duel'), await run('change'), await run('throttle').
import { createMusic } from '../src/music.ts'

const RATE = 48000
const BANDS = [0, 200, 1000, 4000, 24000]
type Note = { layer: string; time: number; midi: number; made: number }
type Mood = 'title' | 'duel' | 'tense' | null

const SCRIPTS: Record<string, [number, Mood][]> = {
  title: [[0, 'title']],
  duel: [[0, 'duel']],
  tense: [[0, 'tense']],
  change: [[0, 'title'], [8, 'duel'], [18.7, 'tense'], [29, 'duel'], [36, null]],
  throttle: [[0, 'duel']],
}

// Every source's [start, stop], to count how many are alive at once. Patched once for all renders.
let spans: [number, number][] = []
for (const proto of [OscillatorNode.prototype, AudioBufferSourceNode.prototype, ConstantSourceNode.prototype]) {
  const { start, stop } = proto
  proto.start = function (this: any, t = 0, ...rest: any[]) {
    spans.push((this.span = [t, Infinity]))
    return (start as any).call(this, t, ...rest)
  }
  proto.stop = function (this: any, t = 0) {
    this.span[1] = t
    return stop.call(this, t)
  }
}

async function render(name: string, seconds: number) {
  const ctx = new OfflineAudioContext(2, RATE * seconds, RATE)
  const notes: Note[] = []
  // Only the explicit ticks below drive the scheduler.
  const realInterval = window.setInterval
  window.setInterval = (() => 0) as never
  spans = []
  const music = createMusic(ctx, ctx.destination, (layer, time, midi) => notes.push({ layer, time, midi, made: ctx.currentTime }))
  const script = [...SCRIPTS[name]]
  const act = () => {
    while (script.length && script[0][0] <= ctx.currentTime + 0.001) music.play(script.shift()![1])
  }
  act()
  // throttle: the scheduler wakes once a second, and not at all from 10 s to 25 s.
  const every = name === 'throttle' ? 1 : 0.1
  if (name === 'throttle') Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
  for (let t = every; t < seconds - 0.01; t += every) {
    if (name === 'throttle' && t > 10 && t < 25) continue
    ctx.suspend(t).then(() => {
      act()
      music.tick()
      ctx.resume()
    })
  }
  const buffer = await ctx.startRendering()
  window.setInterval = realInterval
  delete (document as any).hidden
  return { buffer, notes, spans }
}

/** BS.1770 integrated loudness at 48 kHz. */
function loudness(channels: Float32Array[]) {
  const biquad = (x: Float32Array, b0: number, b1: number, b2: number, a1: number, a2: number) => {
    const y = new Float32Array(x.length)
    for (let i = 0; i < x.length; i++)
      y[i] = b0 * x[i] + b1 * (x[i - 1] || 0) + b2 * (x[i - 2] || 0) - a1 * (y[i - 1] || 0) - a2 * (y[i - 2] || 0)
    return y
  }
  const weighted = channels.map((c) =>
    biquad(biquad(c, 1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585), 1, -2, 1, -1.99004745483398, 0.99007225036621))
  const blocks: number[] = []
  for (let s = 0; s + 0.4 * RATE <= weighted[0].length; s += 0.1 * RATE) {
    let sum = 0
    for (const c of weighted) for (let i = s; i < s + 0.4 * RATE; i++) sum += c[i] * c[i]
    blocks.push(sum / (0.4 * RATE))
  }
  const lufs = (p: number) => -0.691 + 10 * Math.log10(p)
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length
  const gated = blocks.filter((p) => lufs(p) > -70)
  return lufs(mean(gated.filter((p) => lufs(p) > lufs(mean(gated)) - 10)))
}

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) [re[i], re[j], im[i], im[j]] = [re[j], re[i], im[j], im[i]]
  }
  for (let size = 2; size <= n; size *= 2)
    for (let i = 0; i < n; i += size)
      for (let k = 0; k < size / 2; k++) {
        const a = (-2 * Math.PI * k) / size
        const c = Math.cos(a)
        const s = Math.sin(a)
        const p = i + k
        const q = p + size / 2
        const x = re[q] * c - im[q] * s
        const y = re[q] * s + im[q] * c
        re[q] = re[p] - x
        im[q] = im[p] - y
        re[p] += x
        im[p] += y
      }
}

const W = 1240
const LAYER_COLOR: Record<string, string> = { drone: '#7d6a58', pad: '#b9a8ff', bell: '#f2e6cf', harp: '#e8b04a', ost: '#3aa8ff', trem: '#ff7a26' }

function canvas(title: string, h: number) {
  const c = document.createElement('canvas')
  c.width = W
  c.height = h
  const g = c.getContext('2d')!
  document.body.append(c)
  g.fillStyle = '#000'
  g.fillRect(0, 0, W, h)
  return { g, label: () => ((g.fillStyle = '#fff'), g.fillText(title, 4, 11)) }
}

async function run(name: string, seconds = 40) {
  const began = performance.now()
  const { buffer, notes, spans } = await render(name, seconds)
  const renderedIn = Math.round(performance.now() - began)
  const channels = [0, 1].map((i) => buffer.getChannelData(i))
  let peak = 0
  let bad = 0
  let jump = 0
  for (const c of channels)
    for (let i = 0; i < c.length; i++) {
      if (!Number.isFinite(c[i])) bad++
      peak = Math.max(peak, Math.abs(c[i]))
      if (i) jump = Math.max(jump, Math.abs(c[i] - c[i - 1]))
    }
  const perSecond = Array.from({ length: seconds }, (_, s) => {
    let sum = 0
    for (let i = s * RATE; i < (s + 1) * RATE; i++) sum += channels[0][i] ** 2
    return Math.round(10 * Math.log10(sum / RATE + 1e-12))
  })

  // spectrogram (log frequency, 40 Hz to 12 kHz) and band energies
  const N = 4096
  const H = 220
  const spec = canvas(name + ' spectrogram 40 Hz - 12 kHz (white lines: 1 k, 4 k)', H)
  const energy = [0, 0, 0, 0]
  const re = new Float64Array(N)
  const im = new Float64Array(N)
  const length = channels[0].length
  for (let s = 0; s + N <= length; s += N / 2) {
    for (let i = 0; i < N; i++) {
      re[i] = ((channels[0][s + i] + channels[1][s + i]) / 2) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N))
      im[i] = 0
    }
    fft(re, im)
    const power = (k: number) => re[k] ** 2 + im[k] ** 2
    for (let k = 1; k < N / 2; k++) energy[BANDS.findIndex((b) => (k * RATE) / N < b) - 1] += power(k)
    for (let y = 0; y < H; y++) {
      const k = Math.round((40 * 300 ** (1 - y / H) * N) / RATE)
      const db = 10 * Math.log10(power(k) + 1e-12)
      const v = Math.max(0, Math.min(1, (db + 30) / 70))
      spec.g.fillStyle = `rgb(${255 * v},${180 * v * v},${90 * v})`
      spec.g.fillRect((s / length) * W, y, Math.ceil((N / 2 / length) * W), 1)
    }
  }
  for (const f of [1000, 4000]) {
    spec.g.fillStyle = '#fff6'
    spec.g.fillRect(0, H * (1 - Math.log(f / 40) / Math.log(300)), W, 1)
  }
  spec.label()

  const roll = canvas(name + ' piano roll (lines: bars at 96 BPM)', 230)
  for (const n of notes) {
    roll.g.fillStyle = LAYER_COLOR[n.layer]
    roll.g.fillRect((n.time / seconds) * W, 230 - (n.midi - 34) * 4, n.layer === 'drone' || n.layer === 'pad' || n.layer === 'trem' ? 40 : 7, 3)
  }
  roll.g.fillStyle = '#fff3'
  if (name === 'duel' || name === 'tense') for (let t = 0.05; t < seconds; t += 2.5) roll.g.fillRect((t / seconds) * W, 0, 1, 230)
  roll.label()

  // clicks: the loudest 5 ms of second difference (a crude high-pass), and when
  const sharp: [number, number][] = []
  for (let s = 2; s + 240 < length; s += 240) {
    let top = 0
    for (let i = s; i < s + 240; i++) top = Math.max(top, Math.abs(channels[0][i] - 2 * channels[0][i - 1] + channels[0][i - 2]))
    sharp.push([top, s / RATE])
  }
  sharp.sort((a, b) => b[0] - a[0])

  const total = energy.reduce((a, b) => a + b)
  const scale = new Set(name === 'tense' ? [2, 4, 5, 7, 9, 10, 0, 1] : [2, 4, 5, 7, 9, 11, 0, 10, 1])
  // timing: plucks against the 16th grid of their own tempo
  const beat = 60 / (name === 'title' ? 72 : 96)
  const off = name === 'title' || name === 'change' ? [] : notes.filter((n) => n.layer === 'ost').map((n) => {
    const x = (n.time - 0.05) / (beat / 4)
    return Math.abs(x - Math.round(x)) * (beat / 4)
  })
  const events = spans.flatMap(([a, b]) => [[a, 1], [b, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  let live = 0
  let most = 0
  for (const [, d] of events) most = Math.max(most, (live += d))
  return {
    name,
    renderedIn,
    totalMs: Math.round(performance.now() - began),
    peakDb: +(20 * Math.log10(peak)).toFixed(1),
    lufs: +loudness(channels).toFixed(1),
    nanOrInf: bad,
    maxSampleStep: +jump.toFixed(4),
    sharpest: sharp.slice(0, 4).map(([v, t]) => `${v.toFixed(4)}@${t.toFixed(2)}`).join(' '),
    medianSharp: +sharp[sharp.length >> 1][0].toFixed(4),
    bandsPercent: Object.fromEntries(['<200', '200-1k', '1k-4k', '>4k'].map((b, i) => [b, +((100 * energy[i]) / total).toFixed(2)])),
    notes: notes.length,
    offScale: notes.filter((n) => !scale.has(n.midi % 12)).length,
    scheduledLate: notes.filter((n) => n.time < n.made - 0.001).length,
    worstOffGridMs: off.length ? Math.round(Math.max(...off) * 1000) : null,
    maxLiveSources: most,
    rmsDbPerSecond: perSecond.join(' '),
    // change: when each layer is first and last scheduled, against bar lines
    layerSpans: Object.fromEntries(Object.keys(LAYER_COLOR).map((l) => {
      const at = notes.filter((n) => n.layer === l).map((n) => n.time)
      return [l, at.length ? [+Math.min(...at).toFixed(2), +Math.max(...at).toFixed(2)] : null]
    })),
  }
}

const ctx = new AudioContext()
const music = createMusic(ctx, ctx.destination)
for (const mood of ['title', 'duel', 'tense', null] as Mood[]) {
  const b = document.createElement('button')
  b.textContent = mood ?? 'stop'
  b.onclick = () => {
    ctx.resume()
    music.play(mood)
  }
  document.getElementById('bar')!.append(b)
}
Object.assign(window, {
  run: async (name: string, seconds?: number) => {
    const result = await run(name, seconds)
    document.getElementById('out')!.textContent += JSON.stringify(result) + '\n'
    return result
  },
})
