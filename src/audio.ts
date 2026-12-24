import type { Cue, Sound } from './types.ts'
import type { Tier } from './rules/rune.ts'
import type { Element, Spell, SpellType } from './rules/spells.ts'
import { createMusic } from './music.ts'

const POWER: Record<Tier, number> = { fizzle: 0.4, steady: 0.7, perfect: 1 }
const PENTATONIC = [0, 2, 4, 7, 9]

/**
 * One ingredient of a sound: a tone when `osc` is set (f is start and end pitch), otherwise noise through a filter
 * (f is the sweep). g level, at/a/r start, attack and release in seconds, n random copies scattered over `over` seconds.
 */
type Layer = {
  g: number; a?: number; r: number; at?: number; f: number[]
  osc?: OscillatorType; type?: BiquadFilterType; q?: number; crackle?: boolean
  wob?: [rate: number, cents: number]; n?: number; over?: number
}

const LAUNCH: Record<Element, Layer[]> = {
  fire: [
    { type: 'lowpass', f: [400, 1500, 300], g: 1.3, a: 0.08, r: 0.7 },
    { type: 'bandpass', f: [800, 2400, 600], q: 0.8, g: 0.6, a: 0.1, r: 0.6 },
    { crackle: true, type: 'highpass', f: [1700], g: 1.3, a: 0.05, r: 0.9 },
  ],
  water: [
    { type: 'bandpass', f: [450, 1900, 600], q: 1.6, g: 1.5, a: 0.15, r: 0.6 },
    { osc: 'sine', f: [320, 950], g: 0.16, r: 0.07, n: 12, over: 0.65 },
  ],
  earth: [
    { type: 'lowpass', f: [240, 80], g: 2.2, a: 0.05, r: 0.8 },
    { crackle: true, type: 'lowpass', f: [800, 350], g: 1.8, a: 0.1, r: 0.8 },
    { osc: 'triangle', f: [170, 65], g: 0.35, r: 0.11, n: 6, over: 0.55 },
  ],
  air: [
    { type: 'bandpass', f: [700, 4500, 900], q: 3, g: 1.8, a: 0.22, r: 0.55 },
    { type: 'highpass', f: [4500], g: 0.25, a: 0.2, r: 0.5 },
    { osc: 'sine', f: [1100, 2100], g: 0.07, a: 0.25, r: 0.4, wob: [9, 45] },
  ],
}

const IMPACT: Record<Element, Layer[]> = {
  fire: [
    { type: 'lowpass', f: [5000, 300], g: 0.9, r: 0.6 },
    { type: 'lowpass', f: [900, 110], g: 0.9, a: 0.08, r: 1.1 },
    { crackle: true, type: 'bandpass', f: [2600, 900], q: 0.6, g: 1.4, a: 0.06, r: 1.3 },
  ],
  water: [
    { type: 'bandpass', f: [2600, 600], q: 0.8, g: 1.6, r: 0.55 },
    { type: 'highpass', f: [3500], g: 0.35, r: 0.4 },
    { osc: 'sine', f: [450, 1300], g: 0.14, r: 0.06, at: 0.06, n: 16, over: 0.8 },
  ],
  earth: [
    { type: 'lowpass', f: [420, 55], g: 2.2, r: 1.1 },
    { crackle: true, type: 'lowpass', f: [1300, 300], g: 1.6, a: 0.03, r: 1 },
    { osc: 'triangle', f: [240, 60], g: 0.4, r: 0.13, n: 10, over: 0.8 },
  ],
  air: [
    { type: 'bandpass', f: [5000, 450], q: 2, g: 1.6, a: 0.03, r: 0.65 },
    { osc: 'sine', f: [2300, 520], g: 0.09, a: 0.02, r: 0.55, wob: [12, 60] },
  ],
}

/** What the spell's type adds on top of its elements. */
const CAST: Record<SpellType, Layer[]> = {
  strike: [
    { osc: 'sine', f: [180, 42], g: 0.75, r: 0.35 },
    { type: 'highpass', f: [2500], g: 0.45, r: 0.06 },
  ],
  // Rises, settles into a hum and ends by itself.
  ward: [
    { type: 'bandpass', f: [180, 1500], q: 5, g: 0.9, a: 0.45, r: 0.2 },
    { osc: 'sine', f: [55, 110], g: 0.3, a: 0.4, r: 1.4 },
    { osc: 'triangle', f: [110, 165], g: 0.15, a: 0.45, r: 1.3 },
    { osc: 'sine', f: [220, 220], g: 0.1, a: 0.5, r: 1.2, wob: [4, 6] },
  ],
  hex: [
    { osc: 'sine', f: [311, 220], g: 0.12, a: 0.4, r: 0.9, wob: [6, 70] },
    { osc: 'sine', f: [330, 236], g: 0.12, a: 0.5, r: 0.9, wob: [4.3, 90] },
    { osc: 'sawtooth', f: [82, 55], g: 0.07, a: 0.5, r: 0.8, wob: [7, 40] },
  ],
}

const LAND: Record<SpellType, Layer[]> = {
  strike: [
    { type: 'highpass', f: [1800], g: 0.7, r: 0.07 },
    { osc: 'sine', f: [115, 30], g: 0.85, r: 1 },
  ],
  ward: [{ osc: 'sine', f: [90, 70], g: 0.5, r: 0.8 }],
  // No sharp edge: it takes hold.
  hex: [
    { osc: 'sine', f: [70, 45], g: 0.6, a: 0.2, r: 0.9 },
    { osc: 'sine', f: [466, 370], g: 0.11, a: 0.15, r: 1, wob: [7, 110] },
    { osc: 'sine', f: [494, 349], g: 0.11, a: 0.25, r: 1, wob: [5, 130] },
  ],
}

const SIGNATURE: Record<string, { launch?: Layer[]; impact?: Layer[] }> = {
  'ice-lance': {
    launch: [{ osc: 'sine', f: [3400, 3100], g: 0.06, r: 0.14, n: 9, over: 0.35 }],
    impact: [
      { type: 'highpass', f: [3800], g: 1, r: 0.025, n: 8, over: 0.3 },
      { osc: 'sine', f: [4300, 3900], g: 0.09, r: 0.3, n: 18, over: 0.45 },
    ],
  },
  meteor: {
    // The long fall: a descending scream over a roar that keeps coming closer.
    launch: [
      { osc: 'sine', f: [1700, 170], g: 0.13, a: 0.9, r: 0.25, wob: [11, 35] },
      { type: 'lowpass', f: [120, 2000], g: 2.4, a: 1.05, r: 0.2 },
      { crackle: true, type: 'bandpass', f: [700, 2500], g: 1.5, a: 1, r: 0.2 },
    ],
    impact: [
      { osc: 'sine', f: [62, 22], g: 0.9, r: 1.7 },
      { type: 'lowpass', f: [320, 40], g: 2, a: 0.02, r: 2 },
    ],
  },
  thunderhead: {
    launch: [{ type: 'lowpass', f: [100, 320, 80], g: 2.2, a: 0.4, r: 0.7 }],
    impact: [
      { type: 'highpass', f: [900], g: 1.6, r: 0.045 },
      { type: 'highpass', f: [1200], g: 1.2, r: 0.04, at: 0.05 },
      { type: 'bandpass', f: [2200, 180], q: 0.6, g: 2.2, r: 0.5, at: 0.1 },
      { crackle: true, type: 'lowpass', f: [600, 90], g: 2.6, a: 0.15, r: 1.8, at: 0.2 },
      { type: 'lowpass', f: [150, 60], g: 2.4, a: 0.3, r: 1.6, at: 0.2 },
    ],
  },
}

/** Builds the whole graph on any context, so tests can render it offline. */
export function soundOn(ctx: BaseAudioContext): Omit<Sound, 'unlock'> & { voices(): number } {
  const gain = (value: number, to?: AudioNode) => {
    const node = new GainNode(ctx, { gain: value })
    if (to) node.connect(to)
    return node
  }
  const filter = (type: BiquadFilterType, frequency: number, Q: number, to: AudioNode) => {
    const node = new BiquadFilterNode(ctx, { type, frequency, Q })
    node.connect(to)
    return node
  }

  // effects -> compressor -> effects volume -> soft ceiling <- music volume <- duck <- music
  const ceiling = new WaveShaperNode(ctx, { curve: softClip(), oversample: '2x' })
  ceiling.connect(ctx.destination)
  const effectsOut = gain(1, ceiling)
  const compressor = new DynamicsCompressorNode(ctx, { threshold: -14, knee: 12, ratio: 4, attack: 0.004, release: 0.25 })
  compressor.connect(effectsOut)
  const bus = gain(0.7, compressor)
  const reverb = new ConvolverNode(ctx, { buffer: impulse(ctx) })
  reverb.connect(bus)
  const musicOut = gain(1, ceiling)
  const duckGain = gain(1, musicOut)
  const score = createMusic(ctx, gain(1, duckGain))

  function duck(depth: number, hold: number) {
    const t = ctx.currentTime
    duckGain.gain.cancelScheduledValues(t)
    duckGain.gain.setTargetAtTime(1 - depth, t, 0.03)
    duckGain.gain.setTargetAtTime(1, t + hold, 0.4)
  }

  const white = fill(ctx, 2, () => Math.random() * 2 - 1)
  let spark = 0
  let decay = 0
  const crackle = fill(ctx, 3, () => {
    if (Math.random() < 14 / ctx.sampleRate) {
      spark = 0.3 + 0.7 * Math.random() ** 2
      decay = 0.93 + 0.065 * Math.random()
    }
    spark *= decay
    return spark * (Math.random() * 2 - 1)
  })

  // One-shots. Each kind has a voice limit: the oldest is faded out, so spamming never builds up.
  type Voice = { out: GainNode; sources: AudioScheduledSourceNode[] }
  const playing: Record<string, Voice[]> = {}

  function voice(kind: string, max: number, send: number) {
    const list = (playing[kind] ??= [])
    while (list.length >= max) {
      const old = list.shift()!
      old.out.gain.setTargetAtTime(0, ctx.currentTime, 0.012)
      for (const s of old.sources) s.stop(ctx.currentTime + 0.1)
    }
    const out = gain(1, bus)
    const wet = gain(send, reverb)
    out.connect(wet)
    const v: Voice = { out, sources: [] }
    list.push(v)
    let live = 0

    function run(source: AudioScheduledSourceNode, start: number, stop: number, offset?: number) {
      v.sources.push(source)
      live++
      source.onended = () => {
        if (--live) return
        out.disconnect()
        wet.disconnect()
        const at = list.indexOf(v)
        if (at >= 0) list.splice(at, 1)
      }
      if (source instanceof AudioBufferSourceNode) source.start(start, offset)
      else source.start(start)
      source.stop(stop)
    }

    function envelope(t: number, peak: number, attack: number, release: number, to: AudioNode) {
      const g = gain(0, to)
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(peak, t + attack)
      g.gain.exponentialRampToValueAtTime(peak * 0.001, t + attack + release)
      g.gain.linearRampToValueAtTime(0, t + attack + release + 0.02)
      return g
    }

    const self = {
      out,
      tone(t: number, freq: number, peak: number, attack: number, release: number, o: { type?: OscillatorType; glide?: number; detune?: number; to?: AudioNode; wob?: [number, number] } = {}) {
        const osc = new OscillatorNode(ctx, { type: o.type ?? 'sine', frequency: freq, detune: o.detune ?? 0 })
        if (o.glide) {
          osc.frequency.setValueAtTime(freq, t)
          osc.frequency.exponentialRampToValueAtTime(o.glide, t + attack + release * 0.6)
        }
        osc.connect(envelope(t, peak, attack, release, o.to ?? out))
        if (o.wob) {
          const lfo = new OscillatorNode(ctx, { frequency: o.wob[0] })
          const depth = gain(o.wob[1])
          depth.connect(osc.detune)
          lfo.connect(depth)
          run(lfo, t, t + attack + release + 0.03)
        }
        run(osc, t, t + attack + release + 0.03)
      },
      /** Filtered noise; the filter sweeps through `sweep` over the life of the sound. */
      noise(t: number, peak: number, attack: number, release: number, type: BiquadFilterType, sweep: number[], Q: number, buffer = white, detune = 0) {
        const f = filter(type, sweep[0], Q, envelope(t, peak, attack, release, out))
        f.detune.value = detune
        f.frequency.setValueAtTime(sweep[0], t)
        sweep.slice(1).forEach((hz, i) => f.frequency.exponentialRampToValueAtTime(hz, t + ((attack + release) * (i + 1)) / (sweep.length - 1)))
        const src = new AudioBufferSourceNode(ctx, { buffer, loop: true })
        src.connect(f)
        run(src, t, t + attack + release + 0.03, Math.random() * buffer.duration)
      },
      /** Play data layers. d stretches them in time, detune (cents) shifts them. */
      layers(list: Layer[], level: number, d = 1, detune = 0, delay = 0) {
        for (const l of list) {
          const n = l.n ?? 1
          for (let i = 0; i < n; i++) {
            const t = ctx.currentTime + delay + ((l.at ?? 0) + (n > 1 ? ((i + Math.random()) / n) * l.over! : 0)) * d
            const pitch = n > 1 ? 0.7 + 0.6 * Math.random() : 1
            const [a, r] = [(l.a ?? 0.004) * d, l.r * d]
            if (l.osc) self.tone(t, l.f[0] * pitch, l.g * level, a, r, { type: l.osc, glide: l.f[1] * pitch, detune, wob: l.wob })
            else self.noise(t, l.g * level, a, r, l.type!, l.f, l.q ?? 0.8, l.crackle ? crackle : white, detune)
          }
        }
      },
    }
    return self
  }

  // The charge: one continuous voice, built on the first non-zero amount.
  let charging: { set(a: number): void; stop(): void } | null = null

  function startCharge() {
    const t = ctx.currentTime
    const out = gain(0, bus)
    const wet = gain(0.35, reverb)
    out.connect(wet)
    const sources: AudioScheduledSourceNode[] = []
    const osc = (type: OscillatorType, frequency: number, to: AudioNode) => {
      const node = new OscillatorNode(ctx, { type, frequency })
      node.connect(to)
      node.start(t)
      sources.push(node)
      return node
    }
    const loop = (buffer: AudioBuffer, to: AudioNode) => {
      const node = new AudioBufferSourceNode(ctx, { buffer, loop: true })
      node.connect(to)
      node.start(t)
      sources.push(node)
    }

    const droneFilter = filter('lowpass', 160, 1.5, out)
    const drone = gain(0.16, droneFilter)
    const drones = [55, 55.45, 110.3].map((hz, i) => osc(i < 2 ? 'sawtooth' : 'triangle', hz, drone))

    const fire = gain(0, out)
    loop(crackle, filter('bandpass', 1900, 0.7, fire))
    const roar = gain(0, out)
    loop(white, filter('lowpass', 420, 0.9, roar))

    // Shimmer: a high open fifth, breathing slowly.
    const shimmer = gain(0, out)
    const breath = gain(0.5, shimmer)
    osc('sine', 880, breath)
    osc('sine', 1318.5, breath)
    const depth = gain(0.4)
    depth.connect(breath.gain)
    osc('sine', 3.1, depth)

    return {
      set(a: number) {
        const now = ctx.currentTime
        const glide = (p: AudioParam, v: number) => p.setTargetAtTime(v, now, 0.18)
        glide(out.gain, 0.3 + 0.55 * a)
        glide(droneFilter.frequency, 160 + 900 * a * a)
        drones.forEach((d) => glide(d.detune, 300 * a))
        glide(fire.gain, 0.08 + 0.55 * a)
        glide(roar.gain, 0.05 + 0.3 * a * a)
        glide(shimmer.gain, 0.05 * a * a)
      },
      stop() {
        const now = ctx.currentTime
        out.gain.setTargetAtTime(0, now, 0.09)
        for (const s of sources) s.stop(now + 0.8)
        sources[0].onended = () => {
          out.disconnect()
          wet.disconnect()
        }
      },
    }
  }

  return {
    charge(amount) {
      const a = Math.min(1, amount || 0)
      if (a > 0) (charging ??= startCharge()).set(a)
      else {
        charging?.stop()
        charging = null
      }
    },

    stroke(index, accuracy) {
      const q = Math.min(1, Math.max(0, accuracy / 100))
      const step = Math.max(0, index)
      const hz = 523.25 * 2 ** ((PENTATONIC[step % 5] + 12 * Math.min(2, Math.floor(step / 5))) / 12)
      const t = ctx.currentTime
      const v = voice('stroke', 4, 0.45)
      const detune = (1 - q) * -35
      const tail = 0.5 + 0.9 * q
      const tone = filter('lowpass', 1400 + 11000 * q * q, 0.5, v.out)
      v.tone(t, hz, 0.26, 0.004, tail, { detune, to: tone })
      v.tone(t, hz * 1.003, 0.1, 0.004, tail * 0.8, { detune: detune + (1 - q) * 45, to: tone })
      v.tone(t, hz * 2.76, 0.04 + 0.11 * q, 0.003, tail * 0.55, { detune, to: tone })
      v.tone(t, hz * 5.4, 0.08 * q, 0.002, tail * 0.3, { detune, to: tone })
      v.tone(t, hz * 8.93, 0.045 * q * q, 0.002, tail * 0.15, { to: tone })
      v.noise(t, 0.05 + 0.07 * q, 0.001, 0.04, 'bandpass', [2500 + 5000 * q], 1)
    },

    verdict(tier) {
      const t = ctx.currentTime
      const v = voice('verdict', 2, tier === 'fizzle' ? 0.2 : 0.55)
      if (tier === 'perfect') {
        ;[1046.5, 1318.5, 1568, 2093, 2637, 3136].forEach((hz, i) => {
          const at = t + i * 0.055
          v.tone(at, hz, 0.17, 0.004, 0.9)
          v.tone(at, hz * 2.01, 0.055, 0.003, 0.4)
          v.tone(at, hz * 3.02, 0.025, 0.003, 0.2)
        })
        for (let i = 0; i < 16; i++) v.tone(t + 0.25 + i * 0.045 + Math.random() * 0.03, 3500 + Math.random() * 5000, 0.035, 0.002, 0.18)
        v.noise(t, 0.07, 0.35, 0.8, 'highpass', [3000, 9000], 0.7)
      } else if (tier === 'steady') {
        ;[392, 587.33].forEach((hz, i) => {
          const at = t + i * 0.13
          v.tone(at, hz, 0.2, 0.015, 0.8)
          v.tone(at, hz, 0.07, 0.015, 0.6, { type: 'triangle', detune: 7 })
          v.tone(at, hz * 2, 0.04, 0.01, 0.35)
        })
      } else {
        const tone = filter('lowpass', 1100, 3, v.out)
        // Uneven bursts, each lower and weaker than the last.
        ;[0, 0.11, 0.19, 0.31, 0.4, 0.55].forEach((at, i) => {
          const hz = 260 * 0.82 ** i
          v.tone(t + at, hz, 0.17 - i * 0.018, 0.008, i === 5 ? 0.35 : 0.08, { type: 'sawtooth', glide: hz * 0.7, to: tone })
          v.noise(t + at, 0.12 - i * 0.015, 0.003, 0.06, 'bandpass', [1800 - i * 220, 500], 1.5, crackle)
        })
      }
    },

    launch(spell, tier) {
      const { level, d, parts, share } = weigh(spell, tier)
      const v = voice('launch', 3, spell.type === 'hex' ? 0.6 : 0.3)
      const detune = spell.type === 'hex' ? -600 : 0
      const stretch = spell.type === 'hex' ? d * 1.35 : d
      for (const e of parts) v.layers(LAUNCH[e], 0.8 * level * share, stretch, detune)
      v.layers(CAST[spell.type], level, stretch)
      // The meteor's approach is timed to its 1.15 s flight, whatever the tier.
      v.layers(SIGNATURE[spell.id]?.launch ?? [], level, spell.id === 'meteor' ? 1 : d)
      if (spell.weave.length === 3) duck(0.35, 1.2)
    },

    impact(spell, tier) {
      const { level, d, parts, share } = weigh(spell, tier)
      const grand = spell.weave.length === 3
      const v = voice('impact', 3, 0.5)
      for (const e of parts) v.layers(IMPACT[e], 0.75 * level * share, d, spell.type === 'hex' ? -500 : 0)
      v.layers(LAND[spell.type], level, d)
      v.layers(SIGNATURE[spell.id]?.impact ?? [], level, grand ? 1.2 : 1)
      duck(grand ? 0.7 : 0.45, grand ? 1.2 : 0.4)
    },

    blocked(broken) {
      const v = voice('blocked', 2, 0.55)
      // A struck stone gong: low, inharmonic, long.
      ;[[65, 0.6, 1.6], [98, 0.3, 1.3], [179, 0.18, 0.9], [271, 0.1, 0.6], [433, 0.05, 0.4]].forEach(([f, g, r]) =>
        v.layers([{ osc: 'sine', f: [f, f * 0.97], g, r }], broken ? 0.7 : 1))
      v.layers([{ type: 'lowpass', f: [1500, 150], g: 1.3, r: 0.25 }], 1)
      if (broken)
        v.layers([
          { type: 'highpass', f: [2500], g: 1.1, r: 0.35 },
          { osc: 'sine', f: [3300, 2900], g: 0.12, r: 0.35, n: 24, over: 0.55 },
          { osc: 'triangle', f: [700, 300], g: 0.2, r: 0.09, at: 0.05, n: 9, over: 0.5 },
        ], 1)
      duck(0.45, 0.4)
    },

    hurt(amount) {
      const a = Math.min(1.3, 0.25 + Math.max(0, amount) / 34)
      voice('hurt', 2, 0.2).layers([
        { osc: 'sine', f: [150, 42], g: 0.8, r: 0.28 },
        { type: 'lowpass', f: [900, 150], g: 1.4, r: 0.16 },
        { osc: 'sawtooth', f: [230, 110], g: 0.08, a: 0.02, r: 0.18 },
      ], a)
    },

    cue(kind) {
      voice(kind, 2, kind === 'burn' || kind === 'crumble' ? 0.25 : 0.55).layers(CUES[kind], 1)
    },

    pick(index) {
      const v = voice('pick', 4, 0.3)
      if (index < 0) return v.layers([{ osc: 'sine', f: [620, 330], g: 0.16, r: 0.14 }], 1)
      const hz = 392 * 2 ** (PENTATONIC[index % 5] / 12)
      v.layers([
        { osc: 'sine', f: [hz, hz], g: 0.38, r: 0.45 },
        { osc: 'sine', f: [hz * 2.76, hz * 2.76], g: 0.1, r: 0.2 },
      ], 1)
      // A breath of the element itself.
      const element = (['fire', 'water', 'earth', 'air'] as const)[index]
      if (element) v.layers(LAUNCH[element], 0.14, 0.4)
    },

    tick(secondsLeft) {
      const urgency = Math.min(1, Math.max(0, (5 - secondsLeft) / 4))
      const hz = 700 * 2 ** (urgency * 0.75)
      const knock: Layer[] = [
        { osc: 'sine', f: [hz, hz * 0.8], g: 0.4, r: 0.09 },
        { type: 'bandpass', f: [hz * 3], q: 4, g: 0.5, r: 0.03 },
      ]
      const v = voice('tick', 2, 0.2)
      v.layers(knock, 0.6 + 0.6 * urgency)
      if (secondsLeft <= 2) v.layers(knock, 0.5 + 0.4 * urgency, 1, 0, 0.14)
    },

    press() {
      voice('press', 3, 0.15).layers([
        { osc: 'triangle', f: [330, 180], g: 0.33, r: 0.07 },
        { type: 'bandpass', f: [2600], q: 2, g: 0.35, r: 0.025 },
      ], 1)
    },

    outcome(result) {
      const v = voice('outcome', 1, 0.6)
      const horn = filter('lowpass', 2600, 0.7, v.out)
      // [start, release, ...notes]
      const phrase = {
        win: [[0, 0.3, 392], [0.15, 0.3, 523.25], [0.3, 0.3, 659.25], [0.48, 1.7, 523.25, 659.25, 783.99, 1046.5]],
        lose: [[0, 0.6, 392, 466.16], [0.42, 0.6, 349.23, 415.3], [0.84, 1.8, 196, 233.08, 293.66]],
        draw: [[0, 0.6, 293.66, 440], [0.4, 1.5, 329.63, 440, 493.88]],
      }[result]
      for (const [at, r, ...notes] of phrase)
        for (const hz of notes)
          for (const detune of [-6, 6])
            v.tone(ctx.currentTime + at, hz, 0.22 / notes.length ** 0.6, 0.03, r, { type: result === 'win' ? 'sawtooth' : 'triangle', detune, to: horn })
      v.layers([{ osc: 'sine', f: [98, 49], g: 0.6, r: 0.9 }], 1, 1, 0, result === 'win' ? 0.48 : 0)
      if (result === 'win') v.layers([{ osc: 'sine', f: [4200, 4200], g: 0.035, r: 0.25, at: 0.5, n: 18, over: 1 }], 1)
      duck(0.8, 2)
    },

    music: (mood) => score.play(mood),

    volume(effects, music) {
      const set = (node: GainNode, level: number) =>
        node.gain.setTargetAtTime(Math.min(1, Math.max(0, level || 0)) ** 2, ctx.currentTime, 0.03)
      set(effectsOut, effects)
      set(musicOut, music)
    },

    voices: () => Object.values(playing).reduce((sum, list) => sum + list.length, 0),
  }
}

/** How big a cast is, and which element voices it layers. */
function weigh(spell: Spell, tier: Tier) {
  const grand = spell.weave.length === 3
  const parts = [...new Set(spell.weave)]
  return {
    level: POWER[tier] * (grand ? 1.3 : 1),
    d: (0.7 + 0.3 * POWER[tier]) * (grand ? 1.45 : 1),
    parts,
    share: parts.length === 1 ? 1.15 : 1 / Math.sqrt(parts.length - 0.5),
  }
}

const CUES: Record<Cue, Layer[]> = {
  heal: [261.63, 329.63, 392, 523.25, 659.25].map((hz, i): Layer => ({ osc: 'sine', f: [hz, hz * 1.01], g: 0.14, at: i * 0.11, a: 0.12, r: 0.8 })),
  burn: [
    { type: 'highpass', f: [6500, 3500], g: 0.6, a: 0.03, r: 0.7 },
    { crackle: true, type: 'highpass', f: [2200], g: 1.5, r: 0.9 },
  ],
  jinx: [
    { osc: 'sawtooth', f: [277, 247], g: 0.2, a: 0.05, r: 0.8, wob: [7, 140] },
    { osc: 'sawtooth', f: [294, 233], g: 0.2, a: 0.05, r: 0.8, wob: [5.2, 170] },
  ],
  drain: [
    { type: 'bandpass', f: [4500, 140], q: 4, g: 2, a: 0.55, r: 0.12 },
    { osc: 'sine', f: [720, 55], g: 0.2, a: 0.4, r: 0.35 },
  ],
  crumble: [
    { osc: 'triangle', f: [200, 55], g: 0.4, r: 0.12, n: 11, over: 0.9 },
    { crackle: true, type: 'lowpass', f: [900, 200], g: 1.8, a: 0.1, r: 1 },
    { type: 'lowpass', f: [200, 60], g: 1.4, a: 0.1, r: 1.1 },
  ],
}

export function createSound(): Sound {
  let ctx: AudioContext | undefined
  let engine: ReturnType<typeof soundOn> | undefined
  // Set before the first click, applied on unlock.
  let volume: [number, number] = [1, 1]
  let mood: Parameters<Sound['music']>[0] = null

  const live = () => {
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {})
    return engine
  }

  return {
    unlock() {
      if (!engine) {
        try {
          ctx = new AudioContext()
          engine = soundOn(ctx)
          engine.volume(...volume)
          engine.music(mood)
        } catch (error) {
          console.warn('Sound unavailable', error)
        }
      }
      live()
    },
    charge: (amount) => live()?.charge(amount),
    stroke: (index, accuracy) => live()?.stroke(index, accuracy),
    verdict: (tier) => live()?.verdict(tier),
    launch: (spell, tier) => live()?.launch(spell, tier),
    impact: (spell, tier) => live()?.impact(spell, tier),
    blocked: (broken) => live()?.blocked(broken),
    hurt: (amount) => live()?.hurt(amount),
    cue: (kind) => live()?.cue(kind),
    pick: (index) => live()?.pick(index),
    tick: (secondsLeft) => live()?.tick(secondsLeft),
    press: () => live()?.press(),
    outcome: (result) => live()?.outcome(result),
    music(value) {
      mood = value
      live()?.music(value)
    },
    volume(effects, music) {
      volume = [effects, music]
      engine?.volume(effects, music)
    },
  }
}

function fill(ctx: BaseAudioContext, seconds: number, sample: () => number) {
  const buffer = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = sample()
  return buffer
}

/** 2 s of stereo noise, decaying and losing its highs: a dark stone hall. */
function impulse(ctx: BaseAudioContext) {
  const buffer = ctx.createBuffer(2, 2 * ctx.sampleRate, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    let low = 0
    for (let i = 0; i < data.length; i++) {
      const x = i / data.length
      low += (Math.random() * 2 - 1 - low) * (0.55 - 0.45 * x)
      data[i] = low * (1 - x) ** 3
    }
  }
  return buffer
}

/** Straight up to 0.7, then bends so the output can never reach 1. */
function softClip() {
  return Float32Array.from({ length: 2049 }, (_, i) => {
    const x = i / 1024 - 1
    const a = Math.abs(x)
    return Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28))
  })
}
