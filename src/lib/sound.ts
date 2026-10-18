// Warm UI clicks, synthesized with Web Audio (no audio files to download).
// A soft triangle "tock" with a falling pitch through a low-pass filter: wooden, not beepy.
// Plays on touch-down so sound and the visual press land on the same frame. Uses the iOS
// "ambient" audio session where available, so it respects the silent switch and never
// interrupts music. Household members can turn sounds off in the Household tab.

export type SoundKind = 'tap' | 'select' | 'tick' | 'success'

interface Note {
  from: number // Hz at onset
  to: number // Hz at end
  duration: number // seconds
  volume: number // peak gain
  delay?: number // seconds after the trigger
}

export const SOUNDS: Record<SoundKind, Note[]> = {
  tap: [{ from: 520, to: 300, duration: 0.06, volume: 0.16 }],
  select: [{ from: 680, to: 430, duration: 0.05, volume: 0.13 }],
  tick: [{ from: 900, to: 700, duration: 0.025, volume: 0.09 }],
  success: [
    { from: 523, to: 520, duration: 0.11, volume: 0.12 },
    { from: 784, to: 780, duration: 0.16, volume: 0.12, delay: 0.09 },
  ],
}

const STORAGE_KEY = 'groceries.sounds'

export function soundsEnabled(): boolean {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setSoundsEnabled(on: boolean): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, on ? 'on' : 'off')
  } catch {
    // Private mode or blocked storage: the setting just won't persist.
  }
}

type AudioContextCtor = typeof AudioContext
let context: AudioContext | null = null

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!context) {
    const Ctor: AudioContextCtor | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext
    if (!Ctor) return null
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession
    if (session) {
      try {
        session.type = 'ambient'
      } catch {
        // Older Safari: no Audio Session API.
      }
    }
    context = new Ctor()
  }
  if (context.state === 'suspended') void context.resume()
  return context
}

/** iOS only lets audio start inside a completed tap; call once at startup to unlock on the first one. */
export function unlockAudioOnFirstTap(): void {
  const unlock = () => {
    audioContext()
    window.removeEventListener('touchend', unlock)
    window.removeEventListener('click', unlock)
  }
  window.addEventListener('touchend', unlock, { passive: true })
  window.addEventListener('click', unlock)
}

export function playSound(kind: SoundKind = 'tap'): void {
  if (!soundsEnabled()) return
  const ac = audioContext()
  if (!ac || ac.state !== 'running') return
  const now = ac.currentTime
  for (const note of SOUNDS[kind]) {
    const start = now + (note.delay ?? 0)
    const osc = ac.createOscillator()
    const filter = ac.createBiquadFilter()
    const gain = ac.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(note.from, start)
    osc.frequency.exponentialRampToValueAtTime(note.to, start + note.duration)
    filter.type = 'lowpass'
    filter.frequency.value = 1800
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(note.volume, start + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + note.duration)
    osc.connect(filter).connect(gain).connect(ac.destination)
    osc.start(start)
    osc.stop(start + note.duration + 0.02)
  }
}
