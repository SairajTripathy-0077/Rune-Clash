// Background music: each mood is rendered once into a seamless loop, then played by a single looping source.
type Mood = 'title' | 'duel' | 'tense'

const BPM: Record<Mood, number> = { title: 72, duel: 124, tense: 124 }
const MOODS: Mood[] = ['title', 'duel', 'tense']

// level in title, duel, tense; reverb send
const LAYERS = {
  drone: [0.8, 0.6, 0.6, 0.2],
  bass: [0, 1, 1, 0.05],
  pad: [0.8, 0.7, 0.8, 0.6],
  bell: [1, 0.8, 0.65, 0.7],
  harp: [1, 0.85, 0.7, 0.55],
  ost: [0, 1, 0.8, 0.25],
  drum: [0, 1, 0.85, 0.12],
  heart: [0, 0, 1, 0.1],
  trem: [0, 0, 1, 0.6],
}
type Layer = keyof typeof LAYERS

// drone root, then three upper voices (MIDI)
const CHORDS: Record<string, number[]> = {
  Dm: [38, 57, 62, 65], G: [43, 59, 62, 67], C: [48, 55, 60, 64], F: [41, 57, 60, 65], Am: [45, 57, 60, 64],
  Bb: [46, 58, 62, 65], Gm: [43, 58, 62, 67], Asus: [45, 57, 62, 64], A: [45, 57, 61, 64], Edim: [40, 58, 62, 67],
}

// D minor, Dorian in A, harmonic minor at the end of B. Tunes are [MIDI, beats] pairs per bar; 0 rests.
const SONG = {
  A: {
    calm: 'Dm G Dm C F G Am Dm'.split(' '),
    dark: 'Dm Gm Dm Bb F Gm A Dm'.split(' '),
    tune: [
      [69, 1.5, 74, 0.5, 76, 1, 77, 1], [76, 1.5, 74, 0.5, 71, 2], [69, 1.5, 74, 0.5, 77, 1, 81, 1], [79, 3, 0, 1],
      [81, 1.5, 79, 0.5, 77, 1, 72, 1], [74, 1.5, 76, 0.5, 71, 2], [72, 1, 76, 1, 74, 1, 72, 1], [74, 3, 0, 1],
    ],
  },
  B: {
    calm: 'Bb C Am Dm Gm Bb Asus A'.split(' '),
    dark: 'Bb Edim Dm Dm Gm Bb A A'.split(' '),
    tune: [
      [77, 2, 74, 1, 69, 1], [76, 2, 79, 2], [76, 1.5, 72, 0.5, 69, 2], [74, 1.5, 76, 0.5, 77, 2],
      [79, 2, 82, 1, 81, 1], [77, 2, 74, 2], [76, 1.5, 74, 0.5, 69, 2], [73, 3, 0, 1],
    ],
  },
}

// Eight bars each: which tune, and who plays it. Short loops keep the decoded audio small.
type Part = ['A' | 'B', 'bell' | 'harp']
const FORM: Record<Mood, Part[]> = { title: [['A', 'bell']], duel: [['A', 'harp'], ['B', 'bell']], tense: [['A', 'harp']] }

const OSTINATI = [[0, 1, 2, 3, 2, 1, 2, 1], [0, 2, 1, 3, 0, 2, 1, 4], [0, 1, 3, 2, 4, 2, 3, 1]]

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

const RATE = 32000
const plucks = new Map<number, AudioBuffer>()

export async function renderMusic(mood: Mood) {
  const bars = FORM[mood].length * 8
  const loop = Math.round((bars * 240 * RATE) / BPM[mood])
  // Room past the end for notes and reverb, folded back onto the start to make the seam.
  const ctx = new OfflineAudioContext(1, loop + RATE * 3, RATE)
  const reverb = new ConvolverNode(ctx, { buffer: impulse(ctx) })
  reverb.connect(ctx.destination)
  const bus = {} as Record<Layer, GainNode>
  for (const [name, [title, duel, tense, send]] of Object.entries(LAYERS)) {
    const input = (bus[name as Layer] = new GainNode(ctx, { gain: [title, duel, tense][MOODS.indexOf(mood)] }))
    input.connect(ctx.destination)
    input.connect(new GainNode(ctx, { gain: send })).connect(reverb)
  }
  let ostinato = OSTINATI[0]
  const noise = new AudioBuffer({ length: RATE / 2, sampleRate: RATE })
  noise.getChannelData(0).forEach((_, i, d) => (d[i] = Math.random() * 2 - 1))
  const wave = (...partials: number[]) => ctx.createPeriodicWave(new Float32Array(partials.length + 1), new Float32Array([0, ...partials]))
  const bowed = wave(1, 0.5, 0.33, 0.2, 0.15, 0.1, 0.07, 0.05)
  const choir = wave(1, 0.4, 0.28, 0.1, 0.04)
  const strings = wave(1, 0.4, 0.2, 0.09, 0.04)

  /** Start and stop a source. */
  function run(source: AudioScheduledSourceNode, start: number, stop: number) {
    source.start(start)
    source.stop(stop)
  }

  function envelope(layer: Layer, t: number, peak: number, attack: number, release: number) {
    const g = new GainNode(ctx, { gain: 0 })
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(peak, t + attack)
    g.gain.exponentialRampToValueAtTime(peak * 0.001, t + attack + release)
    g.gain.linearRampToValueAtTime(0, t + attack + release + 0.02)
    g.connect(bus[layer])
    return g
  }

  /** A short decaying tone, optionally gliding down: bell partials and drum skins. */
  function ping(layer: Layer, t: number, freq: number, peak: number, attack: number, release: number, glide?: number) {
    if (t < ctx.currentTime) return
    const osc = new OscillatorNode(ctx, { frequency: freq })
    if (glide) {
      osc.frequency.setValueAtTime(freq, t)
      osc.frequency.exponentialRampToValueAtTime(glide, t + attack + release * 0.5)
    }
    const g = envelope(layer, t, peak, attack, release)
    osc.connect(g)
    run(osc, t, t + attack + release + 0.03)
  }

  function skin(t: number, peak: number, release: number, frequency: number) {
    if (t < ctx.currentTime) return
    const src = new AudioBufferSourceNode(ctx, { buffer: noise })
    const filter = new BiquadFilterNode(ctx, { type: 'bandpass', frequency, Q: 1.1 })
    const g = envelope('drum', t, peak, 0.003, release)
    src.connect(filter).connect(g)
    run(src, t, t + release + 0.03)
  }

  /** A held, bowed or sung note that swells in and out, overlapping its neighbours. */
  function hold(layer: Layer, t: number, midi: number, length: number, peak: number, timbre: PeriodicWave, attack: number, detune: number, tremolo = 0) {
    const end = t + length
    t = Math.max(t, ctx.currentTime)
    if (end - t < attack) return
    const g = new GainNode(ctx, { gain: 0 })
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(peak, t + attack)
    g.gain.setValueAtTime(peak, end)
    g.gain.linearRampToValueAtTime(0, end + attack)
    g.connect(bus[layer])
    // Only the choir pad needs a detuned pair; the others are not worth a second oscillator on a phone.
    for (const cents of layer === 'pad' ? [-detune, detune] : [detune]) {
      const osc = new OscillatorNode(ctx, { frequency: hz(midi), detune: cents })
      osc.setPeriodicWave(timbre)
      osc.frequency.automationRate = osc.detune.automationRate = 'k-rate'
      if (tremolo) {
        const am = new GainNode(ctx, { gain: 0.55 })
        const depth = new GainNode(ctx, { gain: 0.45 })
        const lfo = new OscillatorNode(ctx, { frequency: tremolo * (1 + cents / 300) })
        lfo.connect(depth).connect(am.gain)
        osc.connect(am).connect(g)
        run(lfo, t, end + attack)
        run(osc, t, end + attack)
      } else {
        osc.connect(g)
        run(osc, t, end + attack)
      }
    }
  }

  /** Plucked string (Karplus-Strong), rendered once per pitch. */
  function pluck(layer: Layer, t: number, midi: number, peak: number) {
    t += Math.random() * 0.012 - 0.004
    if (t < ctx.currentTime) return
    const rate = ctx.sampleRate
    const period = Math.floor(rate / hz(midi) - 0.5)
    let buffer = plucks.get(midi)
    if (!buffer) {
      buffer = ctx.createBuffer(1, Math.round(rate * 2.2), rate)
      const d = buffer.getChannelData(0)
      let low = 0
      let mean = 0
      for (let i = 0; i < period; i++) mean += d[i] = low += (Math.random() * 2 - 1 - low) * 0.22
      let top = 0
      for (let i = 0; i < period; i++) top = Math.max(top, Math.abs((d[i] -= mean / period)))
      for (let i = 0; i < period; i++) d[i] /= top
      const loss = 0.001 ** (period / (rate * 2.2))
      for (let i = period; i < d.length; i++) d[i] = loss * 0.5 * (d[i - period] + d[i - period - 1 < 0 ? 0 : i - period - 1])
      for (let i = 0; i < rate * 0.2; i++) d[d.length - 1 - i] *= i / (rate * 0.2)
      plucks.set(midi, buffer)
    }
    // The loop is period + 0.5 samples long; the playback rate corrects the rounding.
    const src = new AudioBufferSourceNode(ctx, { buffer, playbackRate: (hz(midi) * (period + 0.5)) / rate })
    const g = new GainNode(ctx, { gain: 0 })
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(peak * (0.85 + 0.3 * Math.random()), t + 0.004)
    src.connect(g).connect(bus[layer])
    run(src, t, t + buffer.duration / src.playbackRate.value)
  }

  /** A short bass pluck with plenty of overtones: the line stays audible on a phone speaker. */
  function thump(t: number, midi: number, peak: number) {
    if (t < ctx.currentTime) return
    const osc = new OscillatorNode(ctx, { frequency: hz(midi) })
    osc.setPeriodicWave(bowed)
    const g = envelope('bass', t, peak, 0.005, 0.2)
    osc.connect(g)
    run(osc, t, t + 0.24)
  }

  function bell(t: number, midi: number, peak: number) {
    t += Math.random() * 0.012 - 0.004
    if (t < ctx.currentTime) return
    const f = hz(midi)
    const v = peak * (0.85 + 0.3 * Math.random())
    ping('bell', t, f, v, 0.008, 2.4)
    ping('bell', t, f * 2.003, v * 0.12, 0.006, 1.2)
    ping('bell', t, f * 2.76, v * 0.06, 0.004, 0.4)
  }

  function playBar(at: number, bar: number) {
    const beat = 60 / BPM[mood]
    const length = beat * 4
    const [name, lead] = FORM[mood][Math.floor(bar / 8)]
    const inBar = bar % 8
    const chord = CHORDS[SONG[name][mood === 'tense' ? 'dark' : 'calm'][inBar]]
    const [root, ...voices] = chord
    const on = (layer: Layer) => LAYERS[layer][MOODS.indexOf(mood)] > 0

    hold('drone', at, root, length, 0.085, bowed, 0.6, 5)
    hold('drone', at, root + (chord === CHORDS.Edim ? 6 : 7), length, 0.04, bowed, 0.9, 7)
    for (const v of voices) hold('pad', at, v, length, 0.024, choir, 0.7, 9)
    if (on('trem')) for (const v of voices.slice(1)) hold('trem', at, v + 12, length, 0.022, strings, 0.35, 6, (BPM[mood] / 60) * 4)

    if (on('ost')) {
      if (inBar % 4 === 0) ostinato = OSTINATI[Math.floor(Math.random() * OSTINATI.length)]
      const pool = [voices[2] - 12, ...voices, voices[0] + 12]
      ostinato.forEach((i, n) => {
        // Now and then a note is left out, never the downbeat.
        if (n && Math.random() < (0.1)) return
        pluck('ost', at + (n * beat) / 2, pool[i], n % 4 === 0 ? 0.15 : n % 2 ? 0.075 : 0.105)
      })
    }

    // Driving eighths, an octave above the drone, leaping a second octave on the off-beats that push.
    if (on('bass'))
      for (let n = 0; n < 8; n++) thump(at + (n * beat) / 2, root + (n === 3 || n === 7 ? 24 : 12), n % 2 ? 0.06 : 0.1)

    if (mood === 'title') {
      ;[voices[2] - 12, ...voices].forEach((v, i) => pluck('harp', at + i * 0.11, v, 0.12))
      if (inBar % 2) voices.slice(1).forEach((v, i) => pluck('harp', at + (2.5 + i) * beat, v + 12, 0.055))
    } else if (inBar === 0 || inBar === 4) {
      ;[...voices, voices[0] + 12].forEach((v, i) => pluck('harp', at + i * 0.06, v, 0.07))
    }

    {
      const tune = SONG[name].tune[inBar]
      const flat = mood === 'tense' || chord.some((n) => n % 12 === 10)
      // Bend a melody note to the chord under it: B flattens beside Bb, C sharpens over A.
      const fit = (m: number) => (m % 12 === 11 && flat ? m - 1 : m % 12 === 0 && chord === CHORDS.A ? m + 1 : m)
      let t = at
      for (let i = 0; i < tune.length; i += 2) {
        const beats = tune[i + 1]
        if (tune[i]) {
          const midi = fit(tune[i])
          // A grace note from the string above, on some long notes.
          const grace = mood !== 'title' && beats >= 1.5 && Math.random() < 0.2
          if (grace) pluck('harp', t - 0.09, fit(midi + ([1, 4, 11].includes(midi % 12) ? 1 : 2)), 0.06)
          if (lead === 'bell') bell(t, midi, 0.1)
          else pluck('harp', t, midi, 0.17)
        }
        t += beats * beat
      }
    }

    if (on('drum')) {
      const dum = (b: number, v: number) => {
        ping('drum', at + b * beat, 135, 0.15 * v, 0.004, 0.35, 72)
        skin(at + b * beat, 0.1 * v, 0.12, 320)
      }
      const tek = (b: number, v: number) => skin(at + b * beat, v * (0.8 + 0.4 * Math.random()), 0.08, 750)
      dum(0, 1)
      dum(1, 0.6)
      dum(2, 0.85)
      dum(3, 0.6)
      tek(1, 0.11)
      tek(3, 0.13)
      for (const b of [0.5, 1.5, 2.5, 3.5]) skin(at + b * beat, 0.03, 0.04, 6500)
      if (Math.random() < 0.4) dum(2.5, 0.45)
      if (inBar === 7) for (const b of [3.25, 3.5, 3.75]) tek(b, b / 40)
    }

    if (on('heart'))
      for (const b of [0, 2]) {
        ping('heart', at + b * beat, 220, 0.2, 0.006, 0.2, 70)
        ping('heart', at + (b + 0.45) * beat, 190, 0.13, 0.006, 0.18, 60)
      }
  }

  // Each bar is written only when the render reaches it: nodes waiting for their turn cost almost as much as sounding ones.
  // Bars start a little late, so that humanised notes are never early.
  const bar = 240 / BPM[mood]
  for (let i = 1; i < bars; i++)
    ctx.suspend(i * bar).then(() => {
      playBar(0.02 + i * bar, i)
      ctx.resume()
    })
  playBar(0.02, 0)
  const data = (await ctx.startRendering()).getChannelData(0)
  for (let i = loop; i < data.length; i++) data[i - loop] += data[i]
  const buffer = new AudioBuffer({ length: loop, sampleRate: RATE })
  buffer.copyToChannel(data.subarray(0, loop), 0)
  return buffer
}

/** Loops the rendered track for the wanted mood, crossfading; until it exists the old one plays on. */
export function createMusic(ctx: BaseAudioContext, out: AudioNode, bank: Map<string, AudioBuffer>) {
  let wanted: Mood | null = null
  let now: { mood: Mood; source: AudioBufferSourceNode; gain: GainNode } | null = null

  function refresh() {
    if (wanted === (now?.mood ?? null)) return
    const buffer = wanted && bank.get('music:' + wanted)
    if (wanted && !buffer) return
    const t = ctx.currentTime
    if (now) {
      const { source, gain } = now
      gain.gain.setTargetAtTime(0, t, 0.3)
      source.stop(t + 1.5)
      source.onended = () => gain.disconnect()
      now = null
    }
    if (!wanted || !buffer) return
    const source = new AudioBufferSourceNode(ctx, { buffer, loop: true })
    const gain = new GainNode(ctx, { gain: 0 })
    gain.gain.setTargetAtTime(1, t, 0.3)
    source.connect(gain).connect(out)
    source.start(t)
    now = { mood: wanted, source, gain }
  }

  return {
    play(mood: Mood | null) {
      wanted = mood
      refresh()
    },
    refresh,
  }
}

/** 1.8 s of decaying, darkening noise: open night air off stone. */
function impulse(ctx: BaseAudioContext) {
  const buffer = ctx.createBuffer(1, Math.round(1.8 * ctx.sampleRate), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  let low = 0
  for (let i = 0; i < data.length; i++) {
    const x = i / data.length
    low += (Math.random() * 2 - 1 - low) * (0.4 - 0.32 * x)
    data[i] = low * (1 - x) ** 3 * Math.min(1, i / (0.02 * ctx.sampleRate))
  }
  return buffer
}
