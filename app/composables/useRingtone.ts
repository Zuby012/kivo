// Synthesized ringback / ringtone using the Web Audio API. No asset files.
// Ringback plays for the caller (status 'calling'), ring plays for the callee
// (status 'ringing'). Stop on any other status.

type Tone = { freqs: number[]; duration: number; volume?: number }

export const useRingtone = () => {
  let ctx: AudioContext | null = null
  let timer: ReturnType<typeof setInterval> | undefined
  let playing = false

  function ensureCtx(): AudioContext | null {
    if (!import.meta.client) return null
    if (!ctx) {
      try {
        ctx = new AudioContext()
      } catch (e) {
        console.warn('[ringtone] could not create AudioContext', e)
        return null
      }
    }
    if (ctx.state === 'suspended') {
      // Best-effort. If the browser still blocks it (no user gesture yet),
      // the tone simply won't play — the visual call UI still works.
      ctx.resume().catch(() => {})
    }
    return ctx
  }

  function beep(freqs: number[], duration: number, volume = 0.15, startAt?: number) {
    const c = ensureCtx()
    if (!c) return
    const t = startAt ?? c.currentTime
    for (const freq of freqs) {
      const osc = c.createOscillator()
      const gain = c.createGain()
      osc.connect(gain)
      gain.connect(c.destination)
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(volume, t + 0.02) // 20ms fade-in
      gain.gain.linearRampToValueAtTime(0, t + duration) // linear fade-out
      osc.start(t)
      osc.stop(t + duration + 0.05) // small tail so stop isn't abrupt
    }
  }

  /** Single steady dual-tone, once every 5s. The "I'm calling" sound. */
  function startRingback() {
    if (playing) return
    playing = true
    const loop = () => beep([440, 480], 1.5, 0.12) // US-style ringback
    loop()
    timer = setInterval(loop, 5000)
  }

  /** Two quick pulses, once every 3s. The "someone is calling you" sound. */
  function startRinging() {
    if (playing) return
    playing = true
    const loop = () => {
      const c = ensureCtx()
      if (!c) return
      const t = c.currentTime
      beep([880, 1320], 0.35, 0.18, t)
      beep([880, 1320], 0.35, 0.18, t + 0.5)
    }
    loop()
    timer = setInterval(loop, 3000)
  }

  function stop() {
    if (!playing) return
    playing = false
    if (timer) {
      clearInterval(timer)
      timer = undefined
    }
  }

  onBeforeUnmount(stop)

  return { startRingback, startRinging, stop }
}