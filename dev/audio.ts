// Renders every sound offline, measures it and draws waveform + spectrogram. Temporary.
import { createSound, soundOn } from '../src/audio.ts'

const RATE = 44100
const SECONDS = 5
type Play = (s: ReturnType<typeof soundOn>) => void

async function render(play: Play, later: [number, Play][] = []) {
  const ctx = new OfflineAudioContext(2, RATE * SECONDS, RATE)
  const s = soundOn(ctx)
  for (const [at, f] of later) ctx.suspend(at).then(() => { f(s); ctx.resume() })
  play(s)
  const buffer = await ctx.startRendering()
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
const cases: [string, Play, [number, Play][]?][] = [
  ['charge 0.33-0.66-1-0', (s) => s.charge(0.33), [[1, (s) => s.charge(0.66)], [2, (s) => s.charge(1)], [3, (s) => s.charge(0)]]],
  ['stroke 0 acc 20', (s) => s.stroke(0, 20)],
  ['stroke 0 acc 100', (s) => s.stroke(0, 100)],
  ['strokes 0-4', (s) => s.stroke(0, 90), [1, 2, 3, 4].map((i) => [i * 0.4, (s: ReturnType<typeof soundOn>) => s.stroke(i, 90)] as [number, Play])],
  ...TIERS.map((t) => ['verdict ' + t, (s) => s.verdict(t)] as [string, Play]),
  ...TIERS.map((t) => ['launch ' + t, (s) => s.launch(t)] as [string, Play]),
  ...TIERS.map((t) => ['impact ' + t, (s) => s.impact(t)] as [string, Play]),
  ['worst case stack', (s) => { s.charge(1); for (let i = 0; i < 30; i++) { s.stroke(i, 100); s.verdict('perfect'); s.launch('perfect'); s.impact('perfect') } }, [[1, (s) => s.charge(0)]]],
  ['spam 60x in 1.5s', () => {}, Array.from({ length: 60 }, (_, i) => [0.01 + i * 0.025, (s: ReturnType<typeof soundOn>) => { s.stroke(i % 8, 80); s.impact('perfect'); s.charge(i % 2) }] as [number, Play])],
  ['volume 0', (s) => { s.volume(0); setTimeout(() => {}); }, [[0.5, (s) => s.impact('perfect')]]],
]

const g = (document.getElementById('c') as HTMLCanvasElement).getContext('2d')!
const report: Record<string, ReturnType<typeof measure>> = {}
Object.assign(window, { report })
for (let n = 0; n < cases.length; n++) {
  const [name, play, later] = cases[n]
  const data = await render(play, later)
  const m = (report[name] = measure(data))
  const x = (n % 3) * 426 + 4, y = Math.floor(n / 3) * 120, w = 418
  g.fillStyle = '#dfe'
  g.font = '11px monospace'
  g.fillText(`${name}  pk ${m.peak} rms ${m.rms} ${m.seconds}s ${m.centroid}Hz`, x, y + 11)
  g.fillStyle = '#6cf'
  const per = data[0].length / w
  for (let i = 0; i < w; i++) {
    let lo = 0, hi = 0
    for (let j = Math.floor(i * per); j < (i + 1) * per; j++) { lo = Math.min(lo, data[0][j]); hi = Math.max(hi, data[0][j]) }
    g.fillRect(x + i, y + 35 - hi * 20, 1, Math.max(0.5, (hi - lo) * 20))
  }
  const spec = frames(data[0])
  for (let i = 0; i < w; i++) {
    const f = spec[Math.floor((i / w) * spec.length)]
    for (let row = 0; row < 60; row++) {
      // Log frequency, 40 Hz at the bottom to 16 kHz at the top.
      const bin = (40 * 400 ** (row / 60) * N) / RATE
      const b = Math.floor(bin), db = 20 * Math.log10(f[b] + (f[b + 1] - f[b]) * (bin - b) + 1e-9)
      const v = Math.max(0, Math.min(1, (db + 40) / 80))
      g.fillStyle = `rgb(${255 * v * v},${255 * v ** 3},${40 + 180 * v - 100 * v ** 4})`
      g.fillRect(x + i, y + 118 - row, 1, 1)
    }
  }
}

// The real-context wrapper: silent before unlock, no throws after.
const sound = createSound()
const all = () => { sound.charge(0.5); sound.stroke(0, 50); sound.verdict('steady'); sound.launch('steady'); sound.impact('steady'); sound.volume(0.5); sound.charge(0) }
all(); sound.unlock(); sound.unlock(); all()

Object.assign(window, { done: true })
