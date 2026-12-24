import type { Cue, Sound } from './types.ts'
import type { Tier } from './rules/rune.ts'
import { RATE, SPELLS, type Element, type Spell, type SpellType } from './rules/spells.ts'
import { createMusic, renderMusic } from './music.ts'

const POWER: Record<Tier, number> = { fizzle: 0.4, steady: 0.7, perfect: 1 }
const PENTATONIC = [0, 2, 4, 7, 9]
// A real-time fight piles sounds up: element layers are authored long and played short.
const SHORT = 0.62
// Sounds are rendered into buffers once, then only played: each live voice is a source and a gain.
const MAX_VOICES = 4
const SAMPLE_RATE = 32000
// Only the perfect cast is rendered; a weaker one plays it quieter and a little lower.
const TIER_RATE: Record<Tier, number> = { fizzle: 0.93, steady: 0.97, perfect: 1 }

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
    { osc: 'sine', f: [320, 950], g: 0.16, r: 0.07, n: 6, over: 0.65 },
  ],
  earth: [
    { type: 'lowpass', f: [240, 80], g: 2.2, a: 0.05, r: 0.8 },
    { crackle: true, type: 'lowpass', f: [800, 350], g: 1.8, a: 0.1, r: 0.8 },
    { osc: 'triangle', f: [170, 65], g: 0.35, r: 0.11, n: 3, over: 0.55 },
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
    { osc: 'sine', f: [450, 1300], g: 0.14, r: 0.06, at: 0.06, n: 8, over: 0.8 },
  ],
  earth: [
    { type: 'lowpass', f: [420, 55], g: 2.2, r: 1.1 },
    { crackle: true, type: 'lowpass', f: [1300, 300], g: 1.6, a: 0.03, r: 1 },
    { osc: 'triangle', f: [240, 60], g: 0.4, r: 0.13, n: 5, over: 0.8 },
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
  ember: { launch: [{ osc: 'triangle', f: [900, 300], g: 0.2, r: 0.12 }] },
  'frost-shard': {
    launch: [{ osc: 'sine', f: [3100, 2900], g: 0.14, r: 0.18 }, { osc: 'sine', f: [4650, 4400], g: 0.07, r: 0.12 }],
    impact: [{ type: 'highpass', f: [4200], g: 1, r: 0.03, n: 4, over: 0.15 }],
  },
  'stone-shot': { launch: [{ osc: 'triangle', f: [260, 80], g: 0.6, r: 0.12 }, { type: 'bandpass', f: [900], q: 3, g: 1.2, r: 0.05 }] },
  'gust-blade': { launch: [{ type: 'bandpass', f: [1200, 7000, 2500], q: 5, g: 2.4, a: 0.08, r: 0.18 }] },
  'ember-volley': { launch: [{ osc: 'square', f: [520, 180], g: 0.08, r: 0.09 }] },
  'ice-lance': {
    launch: [{ osc: 'sine', f: [3400, 3100], g: 0.06, r: 0.14, n: 5, over: 0.3 }],
    impact: [
      { type: 'highpass', f: [3800], g: 1, r: 0.025, n: 4, over: 0.2 },
      { osc: 'sine', f: [4300, 3900], g: 0.09, r: 0.25, n: 9, over: 0.3 },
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
  // Hums and drifts for as long as it is in the air (written for 1 s, stretched to the flight).
  wisp: {
    launch: [
      { osc: 'sine', f: [392, 415], g: 0.2, a: 0.2, r: 0.8, wob: [3.1, 55] },
      { osc: 'sine', f: [588, 622], g: 0.1, a: 0.3, r: 0.7, wob: [4.7, 70] },
      { osc: 'triangle', f: [196, 208], g: 0.09, a: 0.2, r: 0.8 },
    ],
    impact: [{ osc: 'sine', f: [784, 1175], g: 0.14, a: 0.01, r: 0.5 }],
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

type Noise = { white: AudioBuffer; crackle: AudioBuffer }
export type Bank = Map<string, AudioBuffer>

/** The instruments, on a throwaway offline context: tones, filtered noise and data layers into `out`. */
function synth(ctx: OfflineAudioContext, { white, crackle }: Noise, out: GainNode) {
  const gain = (value: number, to: AudioNode) => {
    const node = new GainNode(ctx, { gain: value })
    node.connect(to)
    return node
  }
  const filter = (type: BiquadFilterType, frequency: number, Q: number, to: AudioNode) => {
    const node = new BiquadFilterNode(ctx, { type, frequency, Q })
    node.connect(to)
    return node
  }
  function envelope(t: number, peak: number, attack: number, release: number, to: AudioNode) {
    const g = gain(0, to)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(peak, t + attack)
    g.gain.exponentialRampToValueAtTime(peak * 0.001, t + attack + release)
    g.gain.linearRampToValueAtTime(0, t + attack + release + 0.02)
    return g
  }
  function run(source: AudioScheduledSourceNode, start: number, stop: number, offset?: number) {
    if (source instanceof AudioBufferSourceNode) source.start(start, offset)
    else source.start(start)
    source.stop(stop)
  }

  const self = {
    out,
    filter,
    tone(t: number, freq: number, peak: number, attack: number, release: number, o: { type?: OscillatorType; glide?: number; detune?: number; to?: AudioNode; wob?: [number, number] } = {}) {
      const osc = new OscillatorNode(ctx, { type: o.type ?? 'sine', frequency: freq, detune: o.detune ?? 0 })
      if (o.glide) {
        osc.frequency.setValueAtTime(freq, t)
        osc.frequency.exponentialRampToValueAtTime(o.glide, t + attack + release * 0.6)
      }
      osc.connect(envelope(t, peak, attack, release, o.to ?? out))
      if (o.wob) {
        const lfo = new OscillatorNode(ctx, { frequency: o.wob[0] })
        lfo.connect(new GainNode(ctx, { gain: o.wob[1] })).connect(osc.detune)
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
          const t = delay + ((l.at ?? 0) + (n > 1 ? ((i + Math.random()) / n) * l.over! : 0)) * d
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

type Voice = ReturnType<typeof synth>
/** send: echo tail. vital: warnings and parries skip the compressor. copies: variants for sounds that repeat. */
type Recipe = { make(v: Voice): void; send: number; vital?: boolean; copies?: number }

function recipes(): Record<string, Recipe> {
  const all: Record<string, Recipe> = {}
  all['verdict:perfect'] = {
    send: 0.15,
    make(v) {
      ;[1568, 2093, 2637, 3136].forEach((hz, i) => {
        v.tone(i * 0.035, hz, 0.13, 0.003, 0.25)
        v.tone(i * 0.035, hz * 2.01, 0.04, 0.002, 0.12)
      })
    },
  }
  all['verdict:steady'] = {
    send: 0.15,
    make(v) {
      v.tone(0, 587.33, 0.16, 0.005, 0.2)
      v.tone(0.06, 880, 0.13, 0.005, 0.22)
    },
  }
  all['verdict:fizzle'] = {
    send: 0.15,
    make: (v) => [0, 0.07, 0.14].forEach((at, i) => v.tone(at, 240 * 0.8 ** i, 0.12 - i * 0.025, 0.004, 0.08, { type: 'sawtooth', glide: 130 * 0.8 ** i })),
  }
  all.slip = {
    send: 0,
    make: (v) => v.layers([
      { osc: 'triangle', f: [300, 150], g: 0.2, r: 0.12 },
      { type: 'lowpass', f: [900, 250], g: 0.8, r: 0.11 },
    ], 1),
  }

  // Three registers, three rhythms: strike is a high double tick, ward a mid rising chord, hex a low wavering fall.
  for (const type of ['strike', 'ward', 'hex'] as const)
    for (const grand of [false, true])
      all[`warn:${type}:${grand}`] = {
        send: 0.12,
        vital: true,
        make(v) {
          // A grand spell: a war horn and drum first, then the type's call, twice.
          if (grand) v.layers(HORN, 1)
          for (const delay of grand ? [0.22, 0.46] : [0]) v.layers(WARN[type], (grand ? 0.9 : 1) * (type === 'ward' ? 1 : 2.2), 1, 0, delay)
        },
      }

  for (const spell of SPELLS) {
    const { level, d, parts, share } = weigh(spell)
    const hex = spell.type === 'hex'
    const wisp = spell.id === 'wisp'
    all['launch:' + spell.id] = {
      send: hex ? 0.25 : 0.1,
      make(v) {
        const stretch = hex ? d * 1.3 : d
        for (const e of parts) v.layers(LAUNCH[e], 0.8 * level * share * (wisp ? 0.3 : 1), stretch, hex ? -600 : 0)
        v.layers(CAST[spell.type], level * (wisp ? 0.4 : 1), stretch)
        // Wisp and Meteor last as long as their flight does.
        const flight = spell.flight / RATE
        v.layers(SIGNATURE[spell.id]?.launch ?? [], level, wisp ? flight : spell.id === 'meteor' ? flight / 1.15 : d)
      },
    }
    all['impact:' + spell.id] = {
      send: 0.18,
      make(v) {
        for (const e of parts) v.layers(IMPACT[e], 0.75 * level * share, d, hex ? -500 : 0)
        v.layers(LAND[spell.type], level, d)
        v.layers(SIGNATURE[spell.id]?.impact ?? [], level, spell.weight === 'grand' ? 0.9 : SHORT)
      },
    }
  }

  all.clash = {
    send: 0.2,
    copies: 2,
    make: (v) => v.layers([
      { type: 'highpass', f: [2000], g: 1.2, r: 0.07 },
      { type: 'bandpass', f: [3200, 500], q: 0.7, g: 1.6, r: 0.3 },
      { osc: 'sine', f: [140, 45], g: 0.7, r: 0.3 },
      { osc: 'square', f: [523, 494], g: 0.07, r: 0.2 },
      { osc: 'square', f: [740, 784], g: 0.06, r: 0.2 },
      { crackle: true, type: 'highpass', f: [2500], g: 1.2, a: 0.03, r: 0.4 },
    ], 1),
  }
  all['guard:up'] = {
    send: 0.08,
    make: (v) => v.layers([
      { osc: 'triangle', f: [196, 392], g: 0.3, a: 0.04, r: 0.16 },
      { type: 'bandpass', f: [600, 2600], q: 3, g: 1.1, a: 0.06, r: 0.12 },
    ], 1),
  }
  all['guard:down'] = { send: 0.08, make: (v) => v.layers([{ osc: 'triangle', f: [330, 165], g: 0.14, r: 0.12 }], 1) }

  for (const broken of [false, true])
    all['blocked:' + broken] = {
      send: 0.2,
      copies: 2,
      make(v) {
        // A struck stone gong, partials high enough to survive a phone speaker.
        ;[[98, 0.5, 0.7], [196, 0.3, 0.55], [271, 0.2, 0.4], [433, 0.12, 0.3], [690, 0.06, 0.2]].forEach(([f, g, r]) =>
          v.layers([{ osc: 'sine', f: [f, f * 0.97], g, r }], broken ? 0.7 : 1))
        v.layers([{ type: 'lowpass', f: [2000, 250], g: 1.3, r: 0.14 }], 1)
        if (broken)
          v.layers([
            { type: 'highpass', f: [2500], g: 1.1, r: 0.25 },
            { osc: 'sine', f: [3300, 2900], g: 0.12, r: 0.2, n: 10, over: 0.3 },
            { osc: 'triangle', f: [700, 300], g: 0.2, r: 0.08, at: 0.04, n: 4, over: 0.25 },
          ], 1)
      },
    }

  for (let step = 0; step < 10; step++)
    all['parry:' + step] = {
      send: 0.3,
      vital: true,
      make(v) {
        const hz = 880 * 2 ** ((PENTATONIC[step % 5] + 12 * Math.floor(step / 5)) / 12)
        // Blade on bell: inharmonic partials over a clean octave, so it reads as metal and as a note.
        for (const [ratio, g, r] of [[1, 0.42, 0.9], [2, 0.22, 0.7], [2.76, 0.2, 0.45], [5.4, 0.11, 0.25], [8.93, 0.05, 0.12]])
          if (hz * ratio < 15000) v.tone(0, hz * ratio, g, 0.001, r, { detune: ratio > 2 ? 6 : 0 })
        v.tone(0, hz * 1.006, 0.22, 0.001, 0.75)
        v.noise(0, 0.7, 0.001, 0.035, 'highpass', [5000], 0.7)
        // Each return adds a higher answering ping.
        for (let i = 1; i <= Math.min(3, step); i++) v.tone(i * 0.055, hz * [1, 1.5, 2, 3][i], 0.1, 0.002, 0.2)
      },
    }

  all.hurt = {
    send: 0.08,
    copies: 2,
    make: (v) => v.layers([
      { osc: 'sine', f: [170, 50], g: 0.8, r: 0.2 },
      { type: 'lowpass', f: [1400, 200], g: 1.4, r: 0.12 },
      { osc: 'sawtooth', f: [260, 120], g: 0.1, a: 0.02, r: 0.13 },
    ], 1.1),
  }
  for (const [kind, layers] of Object.entries(CUES)) all['cue:' + kind] = { send: 0.15, make: (v) => v.layers(layers, 0.6, 0.7) }
  all.press = {
    send: 0.05,
    make: (v) => v.layers([
      { osc: 'triangle', f: [330, 180], g: 0.33, r: 0.07 },
      { type: 'bandpass', f: [2600], q: 2, g: 0.35, r: 0.025 },
    ], 1),
  }
  all['count:3'] = {
    send: 0.2,
    vital: true,
    make: (v) => v.layers([
      { osc: 'sine', f: [440, 415], g: 0.35, r: 0.22 },
      { type: 'bandpass', f: [1400], q: 4, g: 0.8, r: 0.04 },
    ], 1),
  }
  // Duel!
  all['count:0'] = {
    send: 0.2,
    vital: true,
    make(v) {
      v.layers(HORN, 0.8)
      for (const f of [587.33, 880, 1174.66]) v.layers([{ osc: 'triangle', f: [f, f], g: 0.2, r: 0.6 }], 1)
      v.layers([{ type: 'highpass', f: [3000], g: 0.6, r: 0.25 }], 1)
    },
  }
  for (const result of ['win', 'lose', 'draw'] as const)
    all['outcome:' + result] = {
      send: 0.35,
      make(v) {
        const horn = v.filter('lowpass', 2600, 0.7, v.out)
        // [start, release, ...notes]
        const phrase = {
          win: [[0, 0.3, 392], [0.15, 0.3, 523.25], [0.3, 0.3, 659.25], [0.48, 1.7, 523.25, 659.25, 783.99, 1046.5]],
          lose: [[0, 0.6, 392, 466.16], [0.42, 0.6, 349.23, 415.3], [0.84, 1.8, 196, 233.08, 293.66]],
          draw: [[0, 0.6, 293.66, 440], [0.4, 1.5, 329.63, 440, 493.88]],
        }[result]
        for (const [at, r, ...notes] of phrase)
          for (const hz of notes)
            for (const detune of [-6, 6])
              v.tone(at, hz, 0.22 / notes.length ** 0.6, 0.03, r, { type: result === 'win' ? 'sawtooth' : 'triangle', detune, to: horn })
        v.layers([{ osc: 'sine', f: [98, 49], g: 0.6, r: 0.9 }], 1, 1, 0, result === 'win' ? 0.48 : 0)
        if (result === 'win') v.layers([{ osc: 'sine', f: [4200, 4200], g: 0.035, r: 0.25, at: 0.5, n: 9, over: 1 }], 1)
      },
    }
  all.learned = {
    send: 0.3,
    make(v) {
      // A page torn and bound, then the rune answers.
      v.layers([
        { type: 'bandpass', f: [2500, 5000], q: 1, g: 0.9, a: 0.05, r: 0.14 },
        { type: 'bandpass', f: [3500, 1800], q: 1, g: 0.8, at: 0.16, a: 0.04, r: 0.12 },
        { osc: 'sine', f: [4200, 4200], g: 0.05, r: 0.2, at: 0.75, n: 7, over: 0.5 },
      ], 1)
      ;[392, 523.25, 587.33, 783.99, 1046.5].forEach((f, i) =>
        v.layers([{ osc: 'triangle', f: [f, f], g: 0.2, at: 0.28 + i * 0.09, r: 0.7 }, { osc: 'sine', f: [f * 2, f * 2], g: 0.05, at: 0.28 + i * 0.09, r: 0.35 }], 1))
    },
  }
  return all
}

/** A mono buffer cut after the last audible sample. */
function trimmed(data: Float32Array<ArrayBuffer>) {
  let end = data.length
  while (end > 1 && Math.abs(data[end - 1]) < 0.001) end--
  const buffer = new AudioBuffer({ length: end, sampleRate: SAMPLE_RATE })
  buffer.copyToChannel(data.subarray(0, end), 0)
  return buffer
}

async function renderOne(noise: Noise, { make, send, vital }: Recipe) {
  const ctx = new OfflineAudioContext(1, SAMPLE_RATE * 4, SAMPLE_RATE)
  const out = new GainNode(ctx)
  if (vital) out.connect(new GainNode(ctx, { gain: 0.75 })).connect(ctx.destination)
  else {
    const compressor = new DynamicsCompressorNode(ctx, { threshold: -14, knee: 12, ratio: 4, attack: 0.004, release: 0.2 })
    out.connect(new GainNode(ctx, { gain: 0.7 })).connect(compressor).connect(ctx.destination)
  }
  // The echo tail: three damped feedback delays, baked into the buffer.
  const echo = new GainNode(ctx, { gain: send * 0.7 })
  out.connect(echo)
  for (const time of [0.043, 0.061, 0.083]) {
    const delay = new DelayNode(ctx, { delayTime: time })
    const damp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2800, Q: 0 })
    echo.connect(delay).connect(damp).connect(new GainNode(ctx, { gain: 0.55 })).connect(delay)
    delay.connect(new GainNode(ctx, { gain: 0.45 })).connect(ctx.destination)
  }
  make(synth(ctx, noise, out))
  return trimmed((await ctx.startRendering()).getChannelData(0))
}

/** The drawing charge: two seconds that loop, so following the value costs one source and one gain. */
async function renderCharge({ white, crackle }: Noise) {
  const length = SAMPLE_RATE * 2
  const fade = SAMPLE_RATE / 4
  const ctx = new OfflineAudioContext(1, length + fade, SAMPLE_RATE)
  const out = ctx.destination
  const gain = (value: number, to: AudioNode) => {
    const node = new GainNode(ctx, { gain: value })
    node.connect(to)
    return node
  }
  const filter = (type: BiquadFilterType, frequency: number, Q: number, to: AudioNode) => {
    const node = new BiquadFilterNode(ctx, { type, frequency, Q })
    node.connect(to)
    return node
  }
  // Every pitch fits a whole number of cycles into the loop.
  const osc = (type: OscillatorType, frequency: number, to: AudioNode) => {
    const node = new OscillatorNode(ctx, { type, frequency })
    node.connect(to)
    node.start()
  }
  const drone = gain(0.16, filter('lowpass', 650, 1.5, out))
  ;[55, 55.5, 110].forEach((hz, i) => osc(i < 2 ? 'sawtooth' : 'triangle', hz, drone))
  const loop = (buffer: AudioBuffer, to: AudioNode) => {
    const node = new AudioBufferSourceNode(ctx, { buffer, loop: true })
    node.connect(to)
    node.start()
  }
  loop(crackle, filter('bandpass', 1900, 0.7, gain(0.5, out)))
  loop(white, filter('lowpass', 420, 0.9, gain(0.2, out)))
  const breath = gain(0.5, gain(0.025, out))
  osc('sine', 880, breath)
  osc('sine', 1318.5, breath)
  const depth = new GainNode(ctx, { gain: 0.4 })
  depth.connect(breath.gain)
  osc('sine', 3, depth)
  const data = (await ctx.startRendering()).getChannelData(0)
  for (let i = 0; i < fade; i++) data[i] = data[i] * (i / fade) + data[length + i] * (1 - i / fade)
  const buffer = new AudioBuffer({ length, sampleRate: SAMPLE_RATE })
  buffer.copyToChannel(data.subarray(0, length), 0)
  return buffer
}

/** Fills the bank one buffer at a time: the title music, then every effect, then the fight music. */
export async function renderBank(bank: Bank, ready: () => void = () => {}) {
  const put = async (key: string, render: () => Promise<AudioBuffer>) => {
    try {
      bank.set(key, await render())
      ready()
    } catch (error) {
      console.warn('Sound not rendered', key, error)
    }
  }
  const fill = (seconds: number, sample: () => number) => {
    const buffer = new AudioBuffer({ length: seconds * SAMPLE_RATE, sampleRate: SAMPLE_RATE })
    buffer.getChannelData(0).forEach((_, i, d) => (d[i] = sample()))
    return buffer
  }
  let spark = 0
  let decay = 0
  const noise: Noise = {
    white: fill(2, () => Math.random() * 2 - 1),
    crackle: fill(3, () => {
      if (Math.random() < 14 / SAMPLE_RATE) {
        spark = 0.3 + 0.7 * Math.random() ** 2
        decay = 0.93 + 0.065 * Math.random()
      }
      spark *= decay
      return spark * (Math.random() * 2 - 1)
    }),
  }

  await put('music:title', () => renderMusic('title'))
  await put('charge', () => renderCharge(noise))
  for (const [key, recipe] of Object.entries(recipes()))
    for (let copy = 0; copy < (recipe.copies ?? 1); copy++) await put(`${key}#${copy}`, () => renderOne(noise, recipe))
  await put('music:duel', () => renderMusic('duel'))
  await put('music:tense', () => renderMusic('tense'))
}

/** Plays the bank on any context, so tests can render a fight offline. A sound not yet rendered is silent. */
export function soundOn(ctx: BaseAudioContext, bank: Bank): Omit<Sound, 'unlock'> & { voices(): number; refresh(): void } {
  const gain = (value: number, to: AudioNode) => {
    const node = new GainNode(ctx, { gain: value })
    node.connect(to)
    return node
  }
  // effects -> dip -> effects volume -> soft ceiling <- music volume <- duck <- music
  // Warnings and parries skip the dip, so they always cut through.
  const ceiling = new WaveShaperNode(ctx, { curve: softClip() })
  ceiling.connect(ctx.destination)
  const effectsOut = gain(1, ceiling)
  const dip = gain(1, effectsOut)
  const musicOut = gain(1, ceiling)
  const duckGain = gain(1, musicOut)
  const score = createMusic(ctx, duckGain, bank)

  function lower(node: GainNode, depth: number, hold: number) {
    const t = ctx.currentTime
    node.gain.cancelScheduledValues(t)
    node.gain.setTargetAtTime(1 - depth, t, 0.02)
    node.gain.setTargetAtTime(1, t + hold, 0.2)
  }
  const duck = (depth: number, hold: number) => lower(duckGain, depth, hold)
  /** Make room for something the player must hear. */
  function cutThrough(hold: number) {
    lower(dip, 0.5, hold)
    duck(0.4, hold)
  }

  type Playing = { kind: string; vital: boolean; drop(): void }
  // Oldest first. A voice over its kind's limit, or the total, is faded out.
  const playing: Playing[] = []
  function play(kind: string, max: number, key: string, level = 1, rate = 1, vital = false) {
    let copies = 0
    while (bank.has(`${key}#${copies}`)) copies++
    if (!copies) return
    const same = playing.filter((v) => v.kind === kind)
    if (same.length >= max) same[0].drop()
    if (playing.length >= MAX_VOICES) (playing.find((v) => !v.vital) ?? playing[0]).drop()
    const source = new AudioBufferSourceNode(ctx, { buffer: bank.get(`${key}#${Math.floor(Math.random() * copies)}`), playbackRate: rate })
    const out = gain(level, vital ? effectsOut : dip)
    source.connect(out)
    const born = ctx.currentTime
    const voice: Playing = {
      kind,
      vital,
      drop() {
        playing.splice(playing.indexOf(voice), 1)
        out.gain.setTargetAtTime(0, ctx.currentTime, 0.006)
        // One that has not sounded yet needs no fade.
        source.stop(ctx.currentTime === born ? born : ctx.currentTime + 0.03)
      },
    }
    source.onended = () => {
      out.disconnect()
      const at = playing.indexOf(voice)
      if (at >= 0) playing.splice(at, 1)
    }
    playing.push(voice)
    source.start()
  }
  const jitter = () => 0.97 + 0.06 * Math.random()

  let charging: { source: AudioBufferSourceNode; out: GainNode } | null = null

  return {
    charge(amount) {
      const a = Math.min(1, amount || 0)
      const now = ctx.currentTime
      const buffer = bank.get('charge')
      if (a > 0 && buffer) {
        if (!charging) {
          const source = new AudioBufferSourceNode(ctx, { buffer, loop: true })
          const out = gain(0, dip)
          source.connect(out)
          source.start()
          charging = { source, out }
        }
        charging.out.gain.setTargetAtTime(0.25 + 0.45 * a, now, 0.18)
        charging.source.playbackRate.setTargetAtTime(0.9 + 0.3 * a, now, 0.18)
      } else if (charging) {
        const { source, out } = charging
        charging = null
        out.gain.setTargetAtTime(0, now, 0.09)
        source.stop(now + 0.5)
        source.onended = () => out.disconnect()
      }
    },

    verdict: (tier) => play('verdict', 1, 'verdict:' + tier),
    slip: () => play('slip', 1, 'slip'),

    warn(spell) {
      const grand = spell.weight === 'grand'
      play('warn', 2, `warn:${spell.type}:${grand}`, 1, 1, true)
      cutThrough(grand ? 0.8 : 0.3)
    },

    launch(spell, tier) {
      play('launch', 2, 'launch:' + spell.id, POWER[tier], TIER_RATE[tier] * jitter())
      if (spell.weight === 'grand') duck(0.3, 0.8)
    },

    impact(spell, tier) {
      const grand = spell.weight === 'grand'
      play('impact', 2, 'impact:' + spell.id, POWER[tier], TIER_RATE[tier] * jitter())
      duck(grand ? 0.6 : 0.3, grand ? 0.8 : 0.2)
    },

    clash() {
      play('clash', 1, 'clash', 1, jitter())
      duck(0.35, 0.25)
    },

    guard: (up) => play('guard', 1, up ? 'guard:up' : 'guard:down', 1, jitter()),

    blocked(broken) {
      play('blocked', 2, 'blocked:' + broken, 1, jitter())
      duck(0.3, 0.25)
    },

    parry(rally) {
      play('parry', 2, 'parry:' + Math.min(9, Math.max(0, Math.round(rally))), 1, 1, true)
      cutThrough(0.4)
    },

    hurt: (amount) => play('hurt', 1, 'hurt', Math.min(1.2, 0.3 + Math.max(0, amount) / 34), jitter()),
    cue: (kind) => play(kind, 1, 'cue:' + kind),
    press: () => play('press', 1, 'press', 1, jitter()),
    count: (left) => play('count', 1, left > 0 ? 'count:3' : 'count:0', 1, 1, true),

    outcome(result) {
      play('outcome', 1, 'outcome:' + result, 1, 1, true)
      duck(0.8, 2)
    },

    learned() {
      play('learned', 1, 'learned')
      duck(0.5, 1)
    },

    music: (mood) => score.play(mood),
    refresh: score.refresh,

    volume(effects, music) {
      const set = (node: GainNode, level: number) => node.gain.setTargetAtTime(Math.min(1, Math.max(0, level || 0)) ** 2, ctx.currentTime, 0.03)
      set(effectsOut, effects)
      set(musicOut, music)
    },

    voices: () => playing.length,
  }
}

/** How big a cast is, and which element voices it layers. */
function weigh(spell: Spell) {
  const grand = spell.weight === 'grand'
  // Volley sparks arrive one by one: each is as small as a quick spell.
  const size = spell.weight === 'quick' || spell.count > 1 ? 0.7 : grand ? 1.3 : 1
  const parts = [...new Set(spell.weave)]
  return {
    level: size,
    d: (grand ? 1.45 : size) * SHORT,
    parts,
    share: parts.length === 1 ? 1.15 : 1 / Math.sqrt(parts.length - 0.5),
  }
}

const WARN: Record<SpellType, Layer[]> = {
  strike: [0, 0.09].flatMap((at, i): Layer[] => [
    { osc: 'square', f: [1760 + i * 590, 1760 + i * 590], g: 0.13, at, r: 0.07 },
    { osc: 'sine', f: [3520 + i * 1180, 3520 + i * 1180], g: 0.12, at, r: 0.06 },
  ]),
  ward: [
    { osc: 'sine', f: [523.25, 587.33], g: 0.3, a: 0.09, r: 0.22 },
    { osc: 'sine', f: [784, 880], g: 0.2, a: 0.09, r: 0.22 },
  ],
  hex: [
    { osc: 'sawtooth', f: [311, 208], g: 0.17, a: 0.02, r: 0.36, wob: [13, 130] },
    { osc: 'sawtooth', f: [220, 147], g: 0.17, a: 0.02, r: 0.36, wob: [11, 130] },
  ],
}

const HORN: Layer[] = [
  { osc: 'sawtooth', f: [147, 147], g: 0.17, a: 0.04, r: 0.5 },
  { osc: 'sawtooth', f: [220, 222], g: 0.13, a: 0.06, r: 0.5 },
  { osc: 'sine', f: [160, 55], g: 0.8, r: 0.3 },
]

const CUES: Record<Cue, Layer[]> = {
  focus: [
    { type: 'bandpass', f: [800, 6000], q: 4, g: 1.2, a: 0.3, r: 0.15 },
    ...[659.25, 987.77, 1318.5].map((hz, i): Layer => ({ osc: 'sine', f: [hz, hz * 1.02], g: 0.16, at: i * 0.07, a: 0.05, r: 0.45 })),
  ],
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
    { osc: 'triangle', f: [200, 55], g: 0.4, r: 0.12, n: 6, over: 0.9 },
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
  // Rendering needs no click, so it starts now and nothing waits for it.
  const bank: Bank = new Map()
  if (typeof OfflineAudioContext !== 'undefined') void renderBank(bank, () => engine?.refresh())

  const live = () => {
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {})
    return engine
  }

  return {
    unlock() {
      if (!engine) {
        try {
          ctx = new AudioContext()
          engine = soundOn(ctx, bank)
          engine.volume(...volume)
          engine.music(mood)
        } catch (error) {
          console.warn('Sound unavailable', error)
        }
      }
      live()
    },
    charge: (amount) => live()?.charge(amount),
    verdict: (tier) => live()?.verdict(tier),
    slip: () => live()?.slip(),
    warn: (spell) => live()?.warn(spell),
    launch: (spell, tier) => live()?.launch(spell, tier),
    impact: (spell, tier) => live()?.impact(spell, tier),
    clash: () => live()?.clash(),
    guard: (up) => live()?.guard(up),
    blocked: (broken) => live()?.blocked(broken),
    parry: (rally) => live()?.parry(rally),
    hurt: (amount) => live()?.hurt(amount),
    cue: (kind) => live()?.cue(kind),
    press: () => live()?.press(),
    count: (left) => live()?.count(left),
    outcome: (result) => live()?.outcome(result),
    learned: () => live()?.learned(),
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

/** Straight up to 0.7, then bends so the output can never reach 1. */
function softClip() {
  return Float32Array.from({ length: 2049 }, (_, i) => {
    const x = i / 1024 - 1
    const a = Math.abs(x)
    return Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28))
  })
}
