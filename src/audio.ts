import type { Sound } from './types.ts'
import type { Tier } from './rules/rune.ts'

const POWER: Record<Tier, number> = { fizzle: 0.4, steady: 0.7, perfect: 1 }
const PENTATONIC = [0, 2, 4, 7, 9]

/** Builds the whole graph on any context, so tests can render it offline. */
export function soundOn(ctx: BaseAudioContext): Omit<Sound, 'unlock'> {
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

  // bus -> compressor -> soft ceiling -> volume
  const master = gain(1, ctx.destination)
  const ceiling = new WaveShaperNode(ctx, { curve: softClip(), oversample: '2x' })
  ceiling.connect(master)
  const compressor = new DynamicsCompressorNode(ctx, { threshold: -14, knee: 12, ratio: 4, attack: 0.004, release: 0.25 })
  compressor.connect(ceiling)
  const bus = gain(0.7, compressor)
  const reverb = new ConvolverNode(ctx, { buffer: impulse(ctx) })
  reverb.connect(bus)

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

    return {
      out,
      tone(t: number, freq: number, peak: number, attack: number, release: number, o: { type?: OscillatorType; glide?: number; detune?: number; to?: AudioNode } = {}) {
        const osc = new OscillatorNode(ctx, { type: o.type ?? 'sine', frequency: freq, detune: o.detune ?? 0 })
        if (o.glide) {
          osc.frequency.setValueAtTime(freq, t)
          osc.frequency.exponentialRampToValueAtTime(o.glide, t + attack + release * 0.6)
        }
        osc.connect(envelope(t, peak, attack, release, o.to ?? out))
        run(osc, t, t + attack + release + 0.03)
      },
      /** Filtered noise; the filter sweeps through `sweep` over the life of the sound. */
      noise(t: number, peak: number, attack: number, release: number, type: BiquadFilterType, sweep: number[], Q: number, buffer = white) {
        const f = filter(type, sweep[0], Q, envelope(t, peak, attack, release, out))
        f.frequency.setValueAtTime(sweep[0], t)
        sweep.slice(1).forEach((hz, i) => f.frequency.exponentialRampToValueAtTime(hz, t + ((attack + release) * (i + 1)) / (sweep.length - 1)))
        const src = new AudioBufferSourceNode(ctx, { buffer, loop: true })
        src.connect(f)
        run(src, t, t + attack + release + 0.03, Math.random() * buffer.duration)
      },
    }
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

    const droneFilter = filter('lowpass', 160, 2, out)
    const drone = gain(0.16, droneFilter)
    const drones = [55, 55.45, 82.6, 110.3].map((hz, i) => osc(i < 2 ? 'sawtooth' : 'triangle', hz, drone))

    const fire = gain(0, out)
    loop(crackle, filter('bandpass', 1900, 0.7, fire))
    const roar = gain(0, out)
    loop(white, filter('lowpass', 420, 0.9, roar))

    // Shimmer: high open fifths, each breathing at its own rate.
    const shimmer = gain(0, out)
    for (const [hz, rate] of [[880, 5.3], [1318.5, 6.7], [1760.9, 4.1], [2637, 8.2]]) {
      const tremolo = gain(0.5, shimmer)
      osc('sine', hz, tremolo)
      const depth = gain(0.5)
      depth.connect(tremolo.gain)
      osc('sine', rate, depth)
    }
    const air = gain(0, out)
    loop(white, filter('bandpass', 5200, 1.4, air))

    return {
      set(a: number) {
        const now = ctx.currentTime
        const glide = (p: AudioParam, v: number) => p.setTargetAtTime(v, now, 0.18)
        glide(out.gain, 0.3 + 0.55 * a)
        glide(droneFilter.frequency, 160 + 900 * a * a)
        drones.forEach((d) => glide(d.detune, 300 * a))
        glide(fire.gain, 0.08 + 0.7 * a)
        glide(roar.gain, 0.05 + 0.3 * a * a)
        glide(shimmer.gain, 0.045 * a * a)
        glide(air.gain, 0.09 * a * a)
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

    launch(tier) {
      const p = POWER[tier]
      const t = ctx.currentTime
      const v = voice('launch', 2, 0.3)
      const long = 0.45 + 0.55 * p
      v.noise(t, 0.6 * p, 0.14, long, 'bandpass', [250, 1200 + 2200 * p, 500], 1.2)
      v.noise(t, 0.4 * p, 0.05, long * 0.8, 'lowpass', [700, 180], 0.7)
      v.noise(t + 0.03, 0.5 * p, 0.1, long, 'highpass', [2200], 0.7, crackle)
      v.tone(t, 90 + 80 * p, 0.75 * p, 0.005, 0.22 + 0.2 * p, { glide: 42 })
      if (tier === 'perfect') for (const hz of [660, 990, 1320]) v.tone(t, hz, 0.045, 0.15, 0.7, { glide: hz * 1.8 })
    },

    impact(tier) {
      const p = POWER[tier]
      const t = ctx.currentTime
      const v = voice('impact', 2, 0.5)
      const long = 0.7 + 1.8 * p
      // Transient
      v.noise(t, 0.9 * p, 0.001, 0.07, 'highpass', [1800], 0.7)
      v.tone(t, 320, 0.45 * p, 0.001, 0.09, { type: 'triangle', glide: 60 })
      // Body and sub drop
      v.noise(t, 0.85 * p, 0.005, 0.3 + 0.4 * p, 'lowpass', [4500 * p, 250], 0.8)
      v.tone(t, 70 + 50 * p, 0.95 * p, 0.006, long * 0.7, { glide: 28 })
      // Tail
      v.noise(t + 0.04, 0.6 * p, 0.05, long, 'lowpass', [900 * p, 200, 70], 1)
      v.noise(t + 0.08, 0.65 * p, 0.08, long * 0.85, 'bandpass', [2600, 900], 0.6, crackle)
      if (tier === 'perfect') {
        v.tone(t + 0.12, 48, 0.5, 0.02, 1.2, { glide: 30 })
        for (const hz of [1046.5, 1568, 2349]) v.tone(t + 0.02, hz, 0.035, 0.01, 1.3)
      }
    },

    volume(level) {
      const v = Math.min(1, Math.max(0, level || 0))
      master.gain.setTargetAtTime(v * v, ctx.currentTime, 0.03)
    },
  }
}

export function createSound(): Sound {
  let ctx: AudioContext | undefined
  let engine: ReturnType<typeof soundOn> | undefined
  let level = 1

  const wake = () => {
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {})
  }
  const live = () => {
    wake()
    return engine
  }

  return {
    unlock() {
      if (!engine) {
        try {
          ctx = new AudioContext()
          engine = soundOn(ctx)
          engine.volume(level)
        } catch (error) {
          console.warn('Sound unavailable', error)
        }
      }
      wake()
    },
    charge: (amount) => live()?.charge(amount),
    stroke: (index, accuracy) => live()?.stroke(index, accuracy),
    verdict: (tier) => live()?.verdict(tier),
    launch: (tier) => live()?.launch(tier),
    impact: (tier) => live()?.impact(tier),
    volume(value) {
      level = value
      engine?.volume(value)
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
