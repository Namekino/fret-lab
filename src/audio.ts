import type { Settings } from './learning.ts'

let ctx: AudioContext | undefined
let master: GainNode | undefined
// Start/resume during a user gesture, including after an interruption on mobile.
export function unlock(s: Settings) {
  if (s.mute || !s.volume || !window.AudioContext) return
  try {
    if (!ctx || ctx.state === 'closed') {
      ctx = new AudioContext()
      master = ctx.createGain()
      master.connect(ctx.destination)
    }
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
    master!.gain.value = (s.volume / 100) * 0.35
  } catch {
    ctx = undefined
  }
}
export function sound(s: Settings, hit: boolean, combo: number, award: boolean) {
  if (s.vibration && navigator.vibrate) navigator.vibrate(hit ? 22 : 9)
  if (s.mute || !s.volume) return
  unlock(s)
  if (!ctx || !master) return
  const ac = ctx,
    start = ac.currentTime + 0.008
  function ping(
    time: number,
    from: number,
    to: number,
    duration: number,
    power: number,
    type: OscillatorType = 'sine',
  ) {
    const osc = ac.createOscillator(),
      env = ac.createGain(),
      t = start + time
    osc.type = type
    osc.frequency.setValueAtTime(from, t)
    osc.frequency.exponentialRampToValueAtTime(to, t + duration * 0.22)
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(power, t + 0.005)
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    osc.connect(env).connect(master!)
    osc.start(t)
    osc.stop(t + duration)
  }
  if (!hit) ping(0, 325, 238, 0.16, 0.38)
  else {
    ping(0, 690, 1650, 0.24, 0.55, 'triangle')
    ping(0.047, 1670, 2180, 0.35, 0.46)
    ping(0.05, 3290, 3296, 0.29, 0.13)
    const sparks = combo === 10 ? 10 : combo === 5 ? 5 : combo === 3 ? 2 : 0
    for (let i = 0; i < sparks; i++) {
      const hz = 980 * Math.pow(1.16, i % 6)
      ping(0.105 + i * 0.044, hz * 0.87, hz, 0.29, 0.38)
      if (sparks === 10) ping(0.12 + i * 0.044, hz / 2, hz * 0.75, 0.36, 0.32, 'triangle')
    }
  }
  if (award) {
    for (let i = 0; i < 4; i++) {
      const hz = 610 * Math.pow(1.29, i)
      ping(0.18 + i * 0.082, hz * 0.94, hz, 0.5, 0.36, 'triangle')
      ping(0.2 + i * 0.082, hz * 2, hz * 2.01, 0.4, 0.18)
    }
  }
}
