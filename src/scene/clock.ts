// One clock for the whole scene, so slow motion and hit-stop affect everything together.

type Task = { age: number; seconds: number; real: boolean; update: (t: number) => void; done: () => void }

const tasks = new Set<Task>()
let stopLeft = 0
let stopScale = 1

export const clock = {
  /** Scaled seconds since the start. */
  time: 0,
  /** Scaled seconds this frame. */
  dt: 0,
  /** Unscaled seconds this frame. Use for shake and UI, which must keep moving during hit-stop. */
  realDt: 0,
  /** Slow motion, set by whoever directs the scene. 1 is normal. */
  scale: 1,
  /** A duel with a friend: their clock can't be stopped, so hit-stop is off. */
  shared: false,
}

export function tick(realDt: number): void {
  clock.realDt = Math.min(Math.max(realDt, 0), 0.05)
  clock.dt = clock.realDt * (stopLeft > 0 ? Math.min(stopScale, clock.scale) : clock.scale)
  clock.time += clock.dt
  stopLeft = Math.max(0, stopLeft - clock.realDt)
  for (const task of tasks) {
    task.age += task.real ? clock.realDt : clock.dt
    const t = task.seconds > 0 ? Math.min(1, task.age / task.seconds) : 1
    task.update(t)
    if (t === 1) {
      tasks.delete(task)
      task.done()
    }
  }
}

/** Calls update with 0-1 progress every frame, ending on exactly 1. */
export function tween(seconds: number, update: (t: number) => void, real = false): Promise<void> {
  return new Promise((done) => tasks.add({ age: 0, seconds, real, update, done }))
}

export const wait = (seconds: number): Promise<void> => tween(seconds, () => {})

/** Freeze the action briefly. Overlapping stops keep the longest one. */
export function hitStop(seconds: number, slow = 0.05): void {
  if (clock.shared) return
  stopLeft = Math.max(stopLeft, seconds)
  stopScale = slow
}

/** Frame-rate independent smoothing factor for lerp. */
export const damp = (rate: number, dt = clock.dt): number => 1 - Math.exp(-rate * dt)
