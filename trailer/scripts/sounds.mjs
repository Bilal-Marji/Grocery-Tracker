// Synthesizes the trailer's own sound effects and a calm lo-fi music bed, written as 16-bit WAV files.
// Everything here is generated from scratch (oscillators, filtered noise, a small reverb) and re-creates
// identically every run (seeded randomness). A few extra effects come from Remotion's free sound
// library (remotion.media) and are downloaded once.
//
//   npm run sounds
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const SR = 44100
const ROOT = join(import.meta.dirname, '..', 'public')
const SFX = join(ROOT, 'sfx')
const MUSIC = join(ROOT, 'music')
mkdirSync(SFX, { recursive: true })
mkdirSync(MUSIC, { recursive: true })

for (const name of ['whoosh', 'whip', 'switch', 'mouse-click', 'ding', 'page-turn', 'shutter-modern', 'record-scratch']) {
  const file = join(SFX, `${name}.wav`)
  if (existsSync(file)) continue
  const res = await fetch(`https://remotion.media/${name}.wav`)
  if (!res.ok) throw new Error(`download ${name}: ${res.status}`)
  writeFileSync(file, Buffer.from(await res.arrayBuffer()))
  console.log('downloaded', name)
}

// ---------- Building blocks ----------

function rng(seed) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = rng(20261018)
const noise = () => rand() * 2 - 1

const stereo = (sec) => [new Float32Array(Math.ceil(sec * SR)), new Float32Array(Math.ceil(sec * SR))]
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12)
const tri = (p) => (2 / Math.PI) * Math.asin(Math.sin(p))
const TAU = Math.PI * 2

class Biquad {
  constructor(type, freq, q = 0.707) {
    this.type = type
    this.x1 = this.x2 = this.y1 = this.y2 = 0
    this.set(freq, q)
  }
  set(freq, q = this.q) {
    this.q = q
    const w = (TAU * Math.min(Math.max(freq, 10), SR * 0.45)) / SR
    const c = Math.cos(w)
    const a = Math.sin(w) / (2 * q)
    let b0, b1, b2
    if (this.type === 'lp') [b0, b1, b2] = [(1 - c) / 2, 1 - c, (1 - c) / 2]
    else if (this.type === 'hp') [b0, b1, b2] = [(1 + c) / 2, -(1 + c), (1 + c) / 2]
    else [b0, b1, b2] = [a, 0, -a]
    const a0 = 1 + a
    this.b0 = b0 / a0
    this.b1 = b1 / a0
    this.b2 = b2 / a0
    this.a1 = (-2 * c) / a0
    this.a2 = (1 - a) / a0
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2
    this.x2 = this.x1
    this.x1 = x
    this.y2 = this.y1
    this.y1 = y
    return y
  }
}

// Freeverb-style stereo reverb.
function reverb([l, r], { wet = 0.25, room = 0.82, damp = 0.25 } = {}) {
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]
  const alls = [556, 441, 341, 225]
  const make = (spread) => ({
    combs: combs.map((d) => ({ buf: new Float32Array(d + spread), i: 0, store: 0 })),
    alls: alls.map((d) => ({ buf: new Float32Array(d + spread), i: 0 })),
  })
  const process = (input, st) => {
    const out = new Float32Array(input.length)
    for (let n = 0; n < input.length; n++) {
      const x = input[n] * 0.015
      let s = 0
      for (const c of st.combs) {
        const y = c.buf[c.i]
        c.store = y * (1 - damp) + c.store * damp
        c.buf[c.i] = x + c.store * room
        c.i = (c.i + 1) % c.buf.length
        s += y
      }
      for (const a of st.alls) {
        const b = a.buf[a.i]
        a.buf[a.i] = s + b * 0.5
        a.i = (a.i + 1) % a.buf.length
        s = b - s
      }
      out[n] = s
    }
    return out
  }
  const wl = process(l, make(0))
  const wr = process(r, make(23))
  for (let n = 0; n < l.length; n++) {
    l[n] = l[n] * (1 - wet * 0.5) + wl[n] * wet
    r[n] = r[n] * (1 - wet * 0.5) + wr[n] * wet
  }
}

function normalize(chans, peakDb = -1) {
  let peak = 0
  for (const c of chans) for (const v of c) peak = Math.max(peak, Math.abs(v))
  const target = Math.pow(10, peakDb / 20)
  if (peak > 0) for (const c of chans) for (let i = 0; i < c.length; i++) c[i] *= target / peak
}

function writeWav(path, chans) {
  const n = chans[0].length
  const ch = chans.length
  const data = Buffer.alloc(n * ch * 2)
  for (let i = 0; i < n; i++)
    for (let c = 0; c < ch; c++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, chans[c][i])) * 32767), (i * ch + c) * 2)
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + data.length, 4)
  head.write('WAVE', 8)
  head.write('fmt ', 12)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(ch, 22)
  head.writeUInt32LE(SR, 24)
  head.writeUInt32LE(SR * ch * 2, 28)
  head.writeUInt16LE(ch * 2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(data.length, 40)
  writeFileSync(path, Buffer.concat([head, data]))
}

function sfx(name, sec, fill, { verb = null, peak = -1 } = {}) {
  const chans = stereo(sec)
  fill(chans)
  if (verb) reverb(chans, verb)
  // Short fade at the very end so nothing clicks.
  const fade = Math.min(chans[0].length, Math.round(0.01 * SR))
  for (const c of chans) for (let i = 0; i < fade; i++) c[c.length - 1 - i] *= i / fade
  normalize(chans, peak)
  writeWav(join(SFX, `${name}.wav`), chans)
  console.log('sfx', name)
}

// Adds a mono signal into both channels with a pan (-1 left … 1 right).
function add(chans, i, v, pan = 0) {
  if (i < 0 || i >= chans[0].length) return
  chans[0][i] += v * Math.cos(((pan + 1) * Math.PI) / 4)
  chans[1][i] += v * Math.sin(((pan + 1) * Math.PI) / 4)
}

// ---------- UI sounds (the app's own "tock", a little fuller for video) ----------

function tock(chans, at, from, to, dur, vol) {
  const lp = new Biquad('lp', 1900)
  let ph = 0
  const n = Math.round((dur + 0.03) * SR)
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const k = Math.min(1, t / dur)
    const f = from * Math.pow(to / from, k)
    ph += (TAU * f) / SR
    const env = t < 0.004 ? t / 0.004 : Math.exp(-((t - 0.004) / dur) * 5.5)
    const body = Math.sin(ph * 0.5) * 0.35 * Math.exp(-t * 60)
    add(chans, Math.round(at * SR) + i, lp.run((tri(ph) + body) * env * vol))
  }
}

sfx('tap', 0.12, (c) => tock(c, 0, 520, 300, 0.06, 1))
sfx('select', 0.1, (c) => tock(c, 0, 680, 430, 0.05, 1))
sfx('tick', 0.07, (c) => tock(c, 0, 900, 700, 0.025, 1))

function bell(chans, at, freq, dur, vol, pan = 0) {
  const n = Math.round(dur * SR)
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const env = Math.min(1, t / 0.003) * Math.exp(-t * (4.2 / dur))
    const v = Math.sin(TAU * freq * t) + 0.35 * Math.sin(TAU * freq * 2.01 * t) * Math.exp(-t * 9) + 0.12 * Math.sin(TAU * freq * 3.98 * t) * Math.exp(-t * 16)
    add(chans, Math.round(at * SR) + i, v * env * vol, pan)
  }
}

sfx('success', 1.6, (c) => [72, 76, 79, 84].forEach((m, i) => bell(c, i * 0.075, midi(m), 1.1, 0.5 - i * 0.05, -0.3 + i * 0.2)), { verb: { wet: 0.35 } })
sfx('sync', 1.2, (c) => {
  bell(c, 0, midi(88), 0.7, 0.45, -0.4)
  bell(c, 0.11, midi(93), 0.8, 0.45, 0.4)
}, { verb: { wet: 0.3 } })
sfx('shimmer', 2.0, (c) => {
  const notes = [84, 86, 88, 91, 93, 96, 98, 100]
  for (let i = 0; i < 12; i++) bell(c, i * 0.055 + rand() * 0.02, midi(notes[Math.min(notes.length - 1, Math.floor(i * 0.7))]), 0.6, 0.22, rand() * 1.6 - 0.8)
}, { verb: { wet: 0.5, room: 0.88 } })

// Bubbly pops for text boxes appearing.
function pop(chans, base, vol = 1) {
  let ph = 0
  for (let i = 0; i < 0.16 * SR; i++) {
    const t = i / SR
    const f = base * (1 + 2.2 * (1 - Math.exp(-t / 0.018)))
    ph += (TAU * f) / SR
    const env = Math.min(1, t / 0.002) * Math.exp(-t / 0.035)
    add(chans, i, Math.sin(ph) * env * vol)
  }
}
sfx('pop-1', 0.2, (c) => pop(c, 330), { verb: { wet: 0.12 } })
sfx('pop-2', 0.2, (c) => pop(c, 410), { verb: { wet: 0.12 } })
sfx('pop-3', 0.2, (c) => pop(c, 500), { verb: { wet: 0.12 } })

// Keyboard clicks for typing.
for (let k = 1; k <= 3; k++) {
  sfx(`key-${k}`, 0.06, (c) => {
    const bp = new Biquad('bp', 2600 + k * 500, 1.2)
    for (let i = 0; i < 0.05 * SR; i++) {
      const t = i / SR
      add(c, i, bp.run(noise()) * Math.exp(-t / 0.006) * 1.6 + Math.sin(TAU * (150 + k * 20) * t) * Math.exp(-t / 0.008) * 0.5)
    }
  })
}

// Kitchen clock tick and tock.
for (const [name, f] of [['clock-tick', 3300], ['clock-tock', 2300]]) {
  sfx(name, 0.12, (c) => {
    const bp = new Biquad('bp', f, 6)
    for (let i = 0; i < 0.08 * SR; i++) {
      const t = i / SR
      add(c, i, bp.run(noise()) * Math.exp(-t / 0.01) * 3 + Math.sin(TAU * f * 0.5 * t) * Math.exp(-t / 0.006) * 0.4)
    }
  }, { verb: { wet: 0.2, room: 0.6 } })
}

// A playful "uh-oh": two soft falling notes.
sfx('uh-oh', 0.9, (c) => {
  const lp = new Biquad('lp', 1600)
  let ph = 0
  for (let i = 0; i < 0.75 * SR; i++) {
    const t = i / SR
    const second = t >= 0.2
    const f = second ? midi(64) * Math.pow(midi(62) / midi(64), Math.min(1, (t - 0.2) / 0.35)) : midi(67)
    ph += (TAU * f * (1 + 0.006 * Math.sin(TAU * 6 * t))) / SR
    const lt = second ? t - 0.2 : t
    const env = Math.min(1, lt / 0.012) * (second ? Math.exp(-lt * 3.2) : Math.exp(-lt * 6)) * (second || t < 0.19 ? 1 : 0)
    add(c, i, lp.run(tri(ph) * 0.8 + Math.sin(ph * 2) * 0.15) * env)
  }
}, { verb: { wet: 0.25 } })

// Whooshes: band-passed noise sweeping in pitch and across the stereo field.
function whoosh(name, dur, f0, f1, { q = 1.2, peakAt = 0.6, pink = false, panFrom = -0.8, panTo = 0.8, verb = 0.25 } = {}) {
  sfx(name, dur + 0.4, (c) => {
    const bp = new Biquad('bp', f0, q)
    const bp2 = new Biquad('bp', f0 * 1.5, q)
    let b0 = 0, b1 = 0, b2 = 0
    const n = Math.round(dur * SR)
    for (let i = 0; i < n; i++) {
      const k = i / n
      const shape = k < peakAt ? k / peakAt : 1 - (k - peakAt) / (1 - peakAt)
      if (i % 32 === 0) {
        bp.set(f0 * Math.pow(f1 / f0, shape))
        bp2.set(f0 * 1.5 * Math.pow(f1 / f0, shape))
      }
      let x = noise()
      if (pink) {
        b0 = 0.99765 * b0 + x * 0.099
        b1 = 0.963 * b1 + x * 0.2965
        b2 = 0.57 * b2 + x * 1.0526
        x = (b0 + b1 + b2 + x * 0.1848) * 0.25
      }
      const env = Math.pow(Math.sin(Math.PI * Math.pow(k, peakAt < 0.5 ? 0.7 : 1.3)), 2)
      add(c, i, (bp.run(x) + bp2.run(x) * 0.5) * env, panFrom + (panTo - panFrom) * k)
    }
  }, { verb: { wet: verb, room: 0.75 } })
}
whoosh('whoosh-soft', 0.55, 500, 3200)
whoosh('whoosh-deep', 0.85, 220, 1600, { pink: true, q: 0.9 })
whoosh('whoosh-reverse', 0.7, 400, 2800, { peakAt: 0.92, panFrom: 0.6, panTo: -0.6 })
whoosh('swish', 0.22, 1500, 5200, { q: 1.6, peakAt: 0.45, panFrom: 0.5, panTo: -0.5, verb: 0.12 })

// Riser into the logo reveal, and the impact that lands it.
sfx('riser', 2.0, (c) => {
  const bp = new Biquad('bp', 300, 2)
  let ph = 0
  const n = Math.round(1.9 * SR)
  for (let i = 0; i < n; i++) {
    const k = i / n
    if (i % 32 === 0) bp.set(300 * Math.pow(20, k))
    ph += (TAU * (140 * Math.pow(6, k)) * (1 + 0.01 * Math.sin(TAU * 7 * (i / SR)))) / SR
    const env = Math.pow(k, 2.2)
    add(c, i, (bp.run(noise()) * 1.4 + Math.sin(ph) * 0.35 + Math.sin(ph * 1.5) * 0.15) * env, Math.sin(k * 9) * 0.3)
  }
}, { verb: { wet: 0.3 } })

sfx('impact', 2.2, (c) => {
  const lp = new Biquad('lp', 900)
  let ph = 0
  for (let i = 0; i < 1.8 * SR; i++) {
    const t = i / SR
    ph += (TAU * (38 + 70 * Math.exp(-t / 0.06))) / SR
    const sub = Math.sin(ph) * Math.exp(-t / 0.45)
    const crack = lp.run(noise()) * Math.exp(-t / 0.05) * 1.2
    add(c, i, Math.tanh((sub * 1.3 + crack) * 1.4))
  }
}, { verb: { wet: 0.4, room: 0.9, damp: 0.4 } })

// ---------- Music: a calm lo-fi bed at 90 BPM (one beat = 20 video frames at 30 fps) ----------

const BPM = 90
const BEAT = 60 / BPM
const BAR = BEAT * 4
// Video frame 160 is where the music starts, so these bar numbers count from there.
const BARS = 33
const END_DRUMS = 30 // drums stop here, final chord rings out over the end card
const BREAK = [24, 25] // drums thin out, keys filtered: the "live sync" moment
const LENGTH = BARS * BAR + 3
const CHORDS = [
  { root: 41, notes: [57, 60, 64, 67] }, // Fmaj9
  { root: 40, notes: [55, 59, 62, 66] }, // Em9
  { root: 38, notes: [53, 57, 60, 64] }, // Dm9
  { root: 36, notes: [52, 55, 59, 62] }, // Cmaj9
]

function music() {
  const keys = stereo(LENGTH)
  const bass = stereo(LENGTH)
  const drums = stereo(LENGTH)
  const bells = stereo(LENGTH)
  const kickEnv = new Float32Array(keys[0].length)

  // Electric piano: soft two-operator FM with slow tape wobble.
  const ep = (at, m, vel, dur, pan) => {
    const f = midi(m)
    const n = Math.round((dur + 1.2) * SR)
    const start = Math.round(at * SR)
    for (let i = 0; i < n; i++) {
      const t = i / SR
      const wob = 1 + 0.0025 * Math.sin(TAU * 0.45 * (at + t))
      const idx = 1.1 * Math.exp(-t * 3) + 0.25
      const mod = Math.sin(TAU * f * wob * t) * idx
      const env = Math.min(1, t / 0.006) * Math.exp(-t * 0.9) * (t > dur ? Math.exp(-(t - dur) * 6) : 1)
      const v = Math.sin(TAU * f * wob * t + mod) * env * vel * (1 + 0.12 * Math.sin(TAU * 4.2 * t))
      add(keys, start + i, v, pan)
    }
  }
  const bassNote = (at, m, vel, dur) => {
    const f = midi(m)
    const start = Math.round(at * SR)
    const n = Math.round((dur + 0.1) * SR)
    const lp = new Biquad('lp', 420)
    for (let i = 0; i < n; i++) {
      const t = i / SR
      const env = Math.min(1, t / 0.012) * (t > dur ? Math.exp(-(t - dur) * 30) : Math.exp(-t * 0.6))
      add(bass, start + i, lp.run(Math.sin(TAU * f * t) + 0.25 * Math.sin(TAU * f * 2 * t)) * env * vel)
    }
  }
  const kick = (at, vel) => {
    const start = Math.round(at * SR)
    let ph = 0
    for (let i = 0; i < 0.45 * SR; i++) {
      const t = i / SR
      ph += (TAU * (46 + 85 * Math.exp(-t / 0.04))) / SR
      const env = Math.exp(-t / 0.16)
      add(drums, start + i, (Math.sin(ph) * env + (t < 0.004 ? noise() * 0.3 : 0)) * vel)
      if (start + i < kickEnv.length) kickEnv[start + i] = Math.max(kickEnv[start + i], Math.exp(-t / 0.18) * vel)
    }
  }
  const snare = (at, vel) => {
    const start = Math.round(at * SR)
    const bp = new Biquad('bp', 1700, 0.7)
    const lp = new Biquad('lp', 4200)
    for (let i = 0; i < 0.3 * SR; i++) {
      const t = i / SR
      const v = lp.run(bp.run(noise()) * Math.exp(-t / 0.075) * 1.4 + Math.sin(TAU * 185 * t) * Math.exp(-t / 0.03) * 0.5)
      add(drums, start + i, v * vel, 0.05)
    }
  }
  const hat = (at, vel, open = false) => {
    const start = Math.round(at * SR)
    const hp = new Biquad('hp', 7500, 0.8)
    const lp = new Biquad('lp', 11000)
    const decay = open ? 0.12 : 0.028
    for (let i = 0; i < decay * 6 * SR; i++) {
      const t = i / SR
      add(drums, start + i, lp.run(hp.run(noise())) * Math.exp(-t / decay) * vel, 0.25)
    }
  }
  const kalimba = (at, m, vel, pan) => {
    const f = midi(m)
    const start = Math.round(at * SR)
    for (let i = 0; i < 1.4 * SR; i++) {
      const t = i / SR
      const env = Math.min(1, t / 0.002) * Math.exp(-t * 3.2)
      add(bells, start + i, (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * f * 3.01 * t) * Math.exp(-t * 14)) * env * vel, pan)
    }
  }

  const MELODY = [
    [0, 72], [1.5, 76], [2.5, 79], // over Fmaj9
    [4, 74], [5.5, 71], // Em9
    [8, 72], [9.5, 69], [10.5, 72], // Dm9
    [12, 67], [14, 71], // Cmaj9
  ]

  for (let bar = 0; bar < BARS; bar++) {
    const t0 = bar * BAR
    const chord = CHORDS[bar % 4]
    const last = bar >= END_DRUMS
    const inBreak = bar >= BREAK[0] && bar <= BREAK[1]
    if (last && bar > END_DRUMS) continue

    // Keys: a gently strummed chord on beat 1, a softer echo on the "and" of 2.
    const hold = last ? BAR * 2.5 : BAR * 0.95
    chord.notes.forEach((m, i) => ep(t0 + i * 0.018, m, 0.26 - i * 0.015, hold, -0.35 + i * 0.23))
    if (!last && bar % 2 === 1) chord.notes.slice(1).forEach((m, i) => ep(t0 + BEAT * 2.5 + i * 0.014, m + 12, 0.07, BEAT, 0.4 - i * 0.2))

    // Bass
    if (!inBreak) {
      bassNote(t0, chord.root, 0.42, last ? BAR * 2 : BEAT * 1.6)
      if (!last) {
        bassNote(t0 + BEAT * 2.5, chord.root, 0.32, BEAT * 0.8)
        bassNote(t0 + BEAT * 3.5, chord.root + (bar % 2 ? 7 : 12), 0.24, BEAT * 0.4)
      }
    }

    // Kalimba melody over the middle stretch.
    if ((bar >= 8 && bar < 16) || (bar >= 26 && bar < END_DRUMS)) {
      const phase = (bar % 4) * 4
      for (const [beat, m] of MELODY) if (beat >= phase && beat < phase + 4) kalimba(t0 + (beat - phase) * BEAT, m, 0.2, Math.sin(beat) * 0.5)
    }
    if (last) [84, 79, 76, 72].forEach((m, i) => kalimba(t0 + BEAT * (1 + i * 0.5), m, 0.1, -0.4 + i * 0.25))

    // Drums, with a lazy swing on the off-beat 8ths.
    if (last) continue
    const step = BEAT / 4
    const swing = step * 0.32
    const full = bar >= 2 && !inBreak
    if (!inBreak) {
      kick(t0, 0.95)
      kick(t0 + step * 10, 0.75)
      if (bar % 2 === 1) kick(t0 + step * 7 + swing, 0.4)
    }
    if (full) {
      snare(t0 + BEAT, 0.62)
      snare(t0 + BEAT * 3, 0.62)
      if (bar === 15 || bar === 23 || bar === END_DRUMS - 1) for (let s = 13; s < 16; s++) snare(t0 + step * s, 0.18 + (s - 13) * 0.1)
    }
    for (let s = 0; s < 16; s += 2) {
      const off = s % 4 === 2
      const at = t0 + step * s + (off ? swing : 0)
      hat(at, (off ? 0.12 : 0.2) * (0.85 + rand() * 0.3) * (bar < 2 ? 0.6 : 1), full && s === 14 && bar % 4 === 3)
    }
  }

  // Sidechain the keys and bass under the kick a little, mix, then lo-fi the master.
  const out = stereo(LENGTH)
  const stems = { keys: stereo(LENGTH), bass: stereo(LENGTH), drums: stereo(LENGTH), melody: stereo(LENGTH) }
  const lpL = new Biquad('lp', 8500)
  const lpR = new Biquad('lp', 8500)
  const keyLpL = new Biquad('lp', 5000)
  const keyLpR = new Biquad('lp', 5000)
  let b0 = 0
  for (let i = 0; i < out[0].length; i++) {
    const t = i / SR
    const bar = t / BAR
    const inBreak = bar >= BREAK[0] && bar < BREAK[1] + 1
    if (i % 64 === 0) {
      const f = inBreak ? 1100 : bar < 0.5 ? 900 + 4100 * (bar / 0.5) : 5000
      keyLpL.set(f)
      keyLpR.set(f)
    }
    const duck = 1 - 0.28 * kickEnv[i]
    // Vinyl: soft hiss plus sparse crackle.
    b0 = 0.97 * b0 + noise() * 0.03
    const crackle = rand() < 0.00035 ? noise() * 0.35 : 0
    const vinyl = b0 * 0.05 + crackle
    const kl = keyLpL.run(keys[0][i]) * duck
    const kr = keyLpR.run(keys[1][i]) * duck
    stems.keys[0][i] = kl
    stems.keys[1][i] = kr
    for (let c = 0; c < 2; c++) {
      stems.bass[c][i] = bass[c][i] * duck
      stems.drums[c][i] = drums[c][i] * 0.8
      stems.melody[c][i] = bells[c][i]
    }
    const mixL = kl + stems.bass[0][i] + stems.drums[0][i] + bells[0][i] + vinyl
    const mixR = kr + stems.bass[1][i] + stems.drums[1][i] + bells[1][i] + vinyl
    out[0][i] = Math.tanh(lpL.run(mixL) * 1.15)
    out[1][i] = Math.tanh(lpR.run(mixR) * 1.15)
  }
  reverb(out, { wet: 0.18, room: 0.8, damp: 0.35 })
  // Fade out over the last 2.5 seconds.
  const fade = Math.round(2.5 * SR)
  for (const c of out) for (let i = 0; i < fade; i++) c[c.length - 1 - i] *= Math.pow(i / fade, 1.5)
  // Stems for remixing in DaVinci Resolve (same relative levels as the mix, before the master).
  const rms = (c) => 20 * Math.log10(Math.sqrt(c[0].reduce((a, v) => a + v * v, 0) / c[0].length) + 1e-9)
  mkdirSync(join(MUSIC, 'stems'), { recursive: true })
  for (const [name, c] of Object.entries(stems)) {
    console.log(`stem ${name}: ${rms(c).toFixed(1)} dB rms`)
    for (const ch of c) for (let i = 0; i < ch.length; i++) ch[i] *= 0.5
    writeWav(join(MUSIC, 'stems', `${name}.wav`), c)
  }
  normalize(out, -1)
  writeWav(join(MUSIC, 'lofi.wav'), out)
  console.log(`music lofi.wav ${(out[0].length / SR).toFixed(1)}s`)
}

music()
