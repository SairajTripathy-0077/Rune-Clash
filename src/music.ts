// Background music, synthesised live. A whole bar is scheduled at a time, so a mood change lands on the next bar line.
type Mood = 'title' | 'duel' | 'tense'

const BPM: Record<Mood, number> = { title: 72, duel: 96, tense: 96 }
const MOODS: Mood[] = ['title', 'duel', 'tense']

// level in title, duel, tense; stereo position; reverb send
const LAYERS = {
  drone: [0.8, 1, 1, 0, 0.2],
  pad: [0.8, 0.7, 0.8, 0, 0.6],
  bell: [1, 0.8, 0.65, 0.25, 0.7],
  harp: [1, 0.85, 0.7, -0.2, 0.55],
  ost: [0, 1, 0.8, -0.35, 0.25],
  drum: [0, 1, 0.55, 0.1, 0.2],
  heart: [0, 0, 1, 0, 0.1],
  trem: [0, 0, 1, 0.3, 0.6],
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

// Eight bars each: which tune, and who plays it. null is a breath.
type Part = ['A' | 'B', 'bell' | 'harp' | 'low' | null]
const TITLE: Part[] = [['A', 'bell'], ['A', null], ['B', 'bell'], ['A', 'harp']]
const DUEL: Part[] = [['A', 'harp'], ['A', 'bell'], ['B', 'bell'], ['A', null], ['A', 'low'], ['B', 'harp'], ['A', 'bell'], ['B', null]]

const OSTINATI = [[0, 1, 2, 3, 2, 1, 2, 1], [0, 2, 1, 3, 0, 2, 1, 4], [0, 1, 3, 2, 4, 2, 3, 1]]

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

type Graph = { master: GainNode; bus: Record<Layer, GainNode>; live: Set<AudioScheduledSourceNode> }

/** log and tick exist so a test can drive and inspect the scheduler on an OfflineAudioContext. */
export function createMusic(ctx: BaseAudioContext, out: AudioNode, log?: (layer: Layer, time: number, midi: number) => void) {
  let graph: Graph | null = null
  let mood: Mood = 'title'
  let wanted: Mood = 'title'
  let next = 0
  let bar = 0
  let ostinato = OSTINATI[0]
  let timer: ReturnType<typeof setInterval> | undefined

  const plucks = new Map<number, AudioBuffer>()
  const noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate)
  noise.getChannelData(0).forEach((_, i, d) => (d[i] = Math.random() * 2 - 1))
  const wave = (...partials: number[]) => ctx.createPeriodicWave(new Float32Array(partials.length + 1), new Float32Array([0, ...partials]))
  const bowed = wave(1, 0.5, 0.33, 0.2, 0.15, 0.1, 0.07, 0.05)
  const choir = wave(1, 0.4, 0.28, 0.1, 0.04)
  const strings = wave(1, 0.4, 0.2, 0.09, 0.04)
  let hall: AudioBuffer | undefined

  function build(): Graph {
    const master = new GainNode(ctx, { gain: 0 })
    master.connect(out)
    const reverb = new ConvolverNode(ctx, { buffer: (hall ??= impulse(ctx)) })
    reverb.connect(master)
    const bus = {} as Record<Layer, GainNode>
    for (const [name, [title, , , pan, send]] of Object.entries(LAYERS)) {
      const input = (bus[name as Layer] = new GainNode(ctx, { gain: title }))
      const panner = new StereoPannerNode(ctx, { pan })
      input.connect(panner).connect(master)
      panner.connect(new GainNode(ctx, { gain: send })).connect(reverb)
    }
    return { master, bus, live: new Set() }
  }

  /** Start and stop a source, and drop its chain when it ends. */
  function run(source: AudioScheduledSourceNode, tail: AudioNode, start: number, stop: number) {
    const { live } = graph!
    live.add(source)
    source.onended = () => {
      live.delete(source)
      source.disconnect()
      tail.disconnect()
    }
    source.start(start)
    source.stop(stop)
  }

  function envelope(layer: Layer, t: number, peak: number, attack: number, release: number) {
    const g = new GainNode(ctx, { gain: 0 })
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(peak, t + attack)
    g.gain.exponentialRampToValueAtTime(peak * 0.001, t + attack + release)
    g.gain.linearRampToValueAtTime(0, t + attack + release + 0.02)
    g.connect(graph!.bus[layer])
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
    run(osc, g, t, t + attack + release + 0.03)
  }

  function skin(t: number, peak: number, release: number, frequency: number) {
    if (t < ctx.currentTime) return
    const src = new AudioBufferSourceNode(ctx, { buffer: noise })
    const filter = new BiquadFilterNode(ctx, { type: 'bandpass', frequency, Q: 1.1 })
    const g = envelope('drum', t, peak, 0.003, release)
    src.connect(filter).connect(g)
    run(src, g, t, t + release + 0.03)
  }

  /** A held, bowed or sung note that swells in and out, overlapping its neighbours. */
  function hold(layer: Layer, t: number, midi: number, length: number, peak: number, timbre: PeriodicWave, attack: number, detune: number, tremolo = 0) {
    const end = t + length
    t = Math.max(t, ctx.currentTime)
    if (end - t < attack) return
    log?.(layer, t, midi)
    const g = new GainNode(ctx, { gain: 0 })
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(peak, t + attack)
    g.gain.setValueAtTime(peak, end)
    g.gain.linearRampToValueAtTime(0, end + attack)
    g.connect(graph!.bus[layer])
    for (const cents of [-detune, detune]) {
      const osc = new OscillatorNode(ctx, { frequency: hz(midi), detune: cents })
      osc.setPeriodicWave(timbre)
      if (tremolo) {
        const am = new GainNode(ctx, { gain: 0.55 })
        const depth = new GainNode(ctx, { gain: 0.45 })
        const lfo = new OscillatorNode(ctx, { frequency: tremolo * (1 + cents / 300) })
        lfo.connect(depth).connect(am.gain)
        osc.connect(am).connect(g)
        run(lfo, depth, t, end + attack)
        run(osc, am, t, end + attack)
      } else {
        osc.connect(g)
        run(osc, g, t, end + attack)
      }
    }
  }

  /** Plucked string (Karplus-Strong), rendered once per pitch. */
  function pluck(layer: Layer, t: number, midi: number, peak: number) {
    t += Math.random() * 0.012 - 0.004
    if (t < ctx.currentTime) return
    log?.(layer, t, midi)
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
    src.connect(g).connect(graph!.bus[layer])
    run(src, g, t, t + buffer.duration / src.playbackRate.value)
  }

  function bell(t: number, midi: number, peak: number) {
    t += Math.random() * 0.012 - 0.004
    if (t < ctx.currentTime) return
    log?.('bell', t, midi)
    const f = hz(midi)
    const v = peak * (0.85 + 0.3 * Math.random())
    ping('bell', t, f, v, 0.008, 2.4)
    ping('bell', t, f * 2.003, v * 0.12, 0.006, 1.2)
    ping('bell', t, f * 2.76, v * 0.06, 0.004, 0.4)
  }

  function playBar(at: number, from: Mood) {
    const beat = 60 / BPM[mood]
    const length = beat * 4
    const form = mood === 'title' ? TITLE : DUEL
    const [name, lead] = form[Math.floor(bar / 8) % form.length]
    const inBar = bar % 8
    const chord = CHORDS[SONG[name][mood === 'tense' ? 'dark' : 'calm'][inBar]]
    const [root, ...voices] = chord
    // A layer on its way out keeps playing for the bar in which it fades.
    const on = (layer: Layer) => LAYERS[layer][MOODS.indexOf(mood)] > 0 || LAYERS[layer][MOODS.indexOf(from)] > 0

    hold('drone', at, root, length, 0.085, bowed, 0.6, 5)
    hold('drone', at, root + (chord === CHORDS.Edim ? 6 : 7), length, 0.04, bowed, 0.9, 7)
    for (const v of voices) hold('pad', at, v, length, lead === null ? 0.032 : 0.024, choir, 0.7, 9)
    if (on('trem')) for (const v of voices.slice(1)) hold('trem', at, v + 12, length, 0.022, strings, 0.35, 6, (BPM[mood] / 60) * 4)

    if (on('ost')) {
      if (inBar % 4 === 0) ostinato = OSTINATI[Math.floor(Math.random() * OSTINATI.length)]
      const pool = [voices[2] - 12, ...voices, voices[0] + 12]
      ostinato.forEach((i, n) => {
        // Now and then a note is left out, never the downbeat.
        if (n && Math.random() < (lead === null ? 0.03 : 0.1)) return
        pluck('ost', at + (n * beat) / 2, pool[i], n % 4 === 0 ? 0.15 : n % 2 ? 0.075 : 0.105)
      })
    }

    if (mood === 'title') {
      ;[voices[2] - 12, ...voices].forEach((v, i) => pluck('harp', at + i * 0.11, v, 0.12))
      if (inBar % 2) voices.slice(1).forEach((v, i) => pluck('harp', at + (2.5 + i) * beat, v + 12, 0.055))
    } else if (inBar === 0 || inBar === 4) {
      ;[...voices, voices[0] + 12].forEach((v, i) => pluck('harp', at + i * 0.06, v, 0.07))
    }

    if (lead === null) {
      // The breath: one distant chime, now and then.
      if (inBar % 2 === 1) bell(at + beat * (Math.random() < 0.5 ? 1 : 2), voices[2] + 12, 0.045)
    } else {
      const tune = SONG[name].tune[inBar]
      const flat = mood === 'tense' || chord.some((n) => n % 12 === 10)
      // Bend a melody note to the chord under it: B flattens beside Bb, C sharpens over A.
      const fit = (m: number) => (m % 12 === 11 && flat ? m - 1 : m % 12 === 0 && chord === CHORDS.A ? m + 1 : m)
      let t = at
      for (let i = 0; i < tune.length; i += 2) {
        const beats = tune[i + 1]
        if (tune[i]) {
          const midi = fit(tune[i]) - (lead === 'low' ? 12 : 0)
          // A grace note from the string above, on some long notes.
          const grace = mood !== 'title' && beats >= 1.5 && Math.random() < 0.2
          if (grace) pluck('harp', t - 0.09, fit(midi + ([1, 4, 11].includes(midi % 12) ? 1 : 2)), 0.06)
          if (lead === 'bell') bell(t, midi, 0.1)
          else pluck('harp', t, midi, lead === 'low' ? 0.2 : 0.17)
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
      tek(1.5, 0.09)
      dum(2.5, 0.55)
      tek(3, 0.11)
      if (Math.random() < 0.3) tek(3.5, 0.06)
      if (inBar === 7) for (const b of [3.25, 3.5, 3.75]) tek(b, b / 40)
    }

    if (on('heart'))
      for (const b of [0, 2]) {
        ping('heart', at + b * beat, 110, 0.24, 0.006, 0.25, 48)
        ping('heart', at + (b + 0.45) * beat, 95, 0.15, 0.006, 0.22, 45)
      }
  }

  function tick() {
    if (!graph) return
    const now = ctx.currentTime
    // A hidden tab only wakes about once a second.
    const ahead = globalThis.document?.hidden ? 1.5 : 0.3
    while (next < now + ahead) {
      const from = mood
      if (wanted !== mood) {
        mood = wanted
        if (from === 'title' || mood === 'title') bar = 0
        const at = Math.max(next, now)
        for (const [name, levels] of Object.entries(LAYERS)) {
          const gain = graph.bus[name as Layer].gain
          gain.setValueAtTime(levels[MOODS.indexOf(from)], at)
          gain.linearRampToValueAtTime(levels[MOODS.indexOf(mood)], at + 1.8)
        }
      }
      const length = 240 / BPM[mood]
      // Bars missed entirely are skipped; a late bar plays only what is still to come.
      if (next + length > now) playBar(next, from)
      next += length
      bar++
    }
  }

  function stop() {
    if (!graph) return
    clearInterval(timer)
    const { master, live } = graph
    const now = ctx.currentTime
    master.gain.cancelScheduledValues(now)
    master.gain.setValueAtTime(master.gain.value, now)
    master.gain.linearRampToValueAtTime(0, now + 1.5)
    for (const source of live) source.stop(now + 1.55)
    const end = new ConstantSourceNode(ctx, { offset: 0 })
    end.connect(master)
    end.onended = () => master.disconnect()
    end.start()
    end.stop(now + 1.6)
    graph = null
  }

  function play(to: Mood | null) {
    if (!to) return stop()
    wanted = to
    if (!graph) {
      graph = build()
      mood = to
      bar = 0
      next = ctx.currentTime + 0.05
      for (const [name, levels] of Object.entries(LAYERS)) graph.bus[name as Layer].gain.value = levels[MOODS.indexOf(to)]
      graph.master.gain.setValueAtTime(0, ctx.currentTime)
      graph.master.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.4)
      timer = setInterval(tick, 80)
    }
    tick()
  }

  return { play, tick }
}

/** 2.8 s of stereo noise, decaying and darkening: open night air off stone. */
function impulse(ctx: BaseAudioContext) {
  const buffer = ctx.createBuffer(2, Math.round(2.8 * ctx.sampleRate), ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    let low = 0
    for (let i = 0; i < data.length; i++) {
      const x = i / data.length
      low += (Math.random() * 2 - 1 - low) * (0.4 - 0.32 * x)
      data[i] = low * (1 - x) ** 3 * Math.min(1, i / (0.02 * ctx.sampleRate))
    }
  }
  return buffer
}
