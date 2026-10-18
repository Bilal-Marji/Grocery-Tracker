import { Easing, Interactive, interpolate, useCurrentFrame, useVideoConfig } from 'remotion'
import { CLIPS, type ClipName } from '../clips'
import { Caption, type CaptionItem } from '../components/Caption'
import type { IconName } from '../components/icons'
import { Phone } from '../components/Phone'
import { Sfx, type SoundName } from '../components/Sfx'
import { Tag, type TagSpec } from '../components/Tag'
import { H, VIEW, W } from '../theme'

export const PHONE_K = 1.6
const BEZEL = 12 * PHONE_K
const PHONE_W = VIEW.w * PHONE_K + BEZEL * 2
const PHONE_H = VIEW.h * PHONE_K + BEZEL * 2
export const PHONE_LEFT = (W - PHONE_W) / 2
export const PHONE_TOP = H - PHONE_H - 34

export type CameraKey = { at: number; zoom: number; x: number }
export type ExtraSound = { name: SoundName; at: number; volume?: number }

type FeatureProps = {
  readonly kicker: string
  readonly icon: IconName
  readonly accent: string
  readonly captions: CaptionItem[]
  readonly clip: ClipName
  /** Seconds into the recording at the scene's first frame, and how fast it plays. */
  readonly trim: number
  readonly rate: number
  readonly tags?: TagSpec[]
  /** Zoom moves: from `at`, ease over 18 frames to `zoom`, centered on x (CSS px) and growing downward so the caption stays clear. */
  readonly camera?: CameraKey[]
  /** Per-action sound by the action's label in the recording log; 'none' silences it. */
  readonly sounds?: Record<string, SoundName | 'none'>
  readonly extra?: ExtraSound[]
  readonly dark?: boolean
  /** Frames this scene is on screen, including the transitions in and out. */
  readonly length: number
}

const MOVE = 18

function cameraAt(keys: CameraKey[], frame: number) {
  let state = { zoom: 1, x: VIEW.w / 2 }
  for (const key of [...keys].sort((a, b) => a.at - b.at)) {
    if (frame < key.at) break
    const p = Easing.inOut(Easing.cubic)(Math.min(1, (frame - key.at) / MOVE))
    state = { zoom: state.zoom + (key.zoom - state.zoom) * p, x: state.x + (key.x - state.x) * p }
  }
  return state
}

const FeatureInner = ({ kicker, icon, accent, captions, clip, trim, rate, tags = [], camera = [], sounds = {}, extra = [], dark = false, length }: FeatureProps) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const cam = cameraAt(camera, frame)
  // The phone settles in with a slow drift, so it is never perfectly static.
  const drift = interpolate(frame, [0, length], [10, -10])

  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: PHONE_LEFT,
          top: PHONE_TOP + drift,
          transformOrigin: `${BEZEL + cam.x * PHONE_K}px 0px`,
          transform: `scale(${cam.zoom})`,
        }}
      >
        <Phone k={PHONE_K} dark={dark} clip={clip} trim={trim} rate={rate}>
          {tags.map((t, i) => (
            <Tag key={i} spec={t} k={PHONE_K} />
          ))}
        </Phone>
      </div>
      <Caption kicker={kicker} icon={icon} accent={accent} items={captions} dark={dark} />
      <ActionSounds clip={clip} trim={trim} rate={rate} fps={fps} length={length} sounds={sounds} />
      {tags.map((t, i) => (
        <Sfx key={`tag-${i}`} name={(['pop-1', 'pop-2', 'pop-3'] as const)[i % 3]} at={t.from} volume={0.42} />
      ))}
      {captions.slice(1).map((c, i) => (
        <Sfx key={`cap-${i}`} name="whoosh-soft" at={c.at - 4} volume={0.16} />
      ))}
      {extra.map((x, i) => (
        <Sfx key={`x-${i}`} name={x.name} at={x.at} volume={x.volume ?? 0.5} />
      ))}
    </>
  )
}

/** Sound for every tap, swipe, scroll and keystroke in the recording, landing on the exact frame. */
const ActionSounds = ({
  clip,
  trim,
  rate,
  fps,
  length,
  sounds,
}: {
  readonly clip: ClipName
  readonly trim: number
  readonly rate: number
  readonly fps: number
  readonly length: number
  readonly sounds: Record<string, SoundName | 'none'>
}) => {
  const toFrame = (t: number) => ((t - trim) / rate) * fps
  const cues: { name: SoundName; at: number; volume: number }[] = []
  for (const e of CLIPS[clip].events) {
    const override = e.label ? sounds[e.label] : undefined
    if (override === 'none') continue
    if (e.type === 'tap') cues.push({ name: override ?? 'tap', at: toFrame(e.t), volume: 0.6 })
    if (e.type === 'swipe') {
      cues.push({ name: override ?? 'swish', at: toFrame(e.t), volume: 0.4 })
      cues.push({ name: 'tick', at: toFrame(e.t + (e.ms ?? 400) / 1000) - 2, volume: 0.45 })
    }
    if (e.type === 'scroll') cues.push({ name: override ?? 'swish', at: toFrame(e.t), volume: 0.16 })
    if (e.type === 'typing' && e.text) {
      for (let i = 0; i < e.text.length; i++) cues.push({ name: (['key-1', 'key-2', 'key-3'] as const)[i % 3], at: toFrame(e.t + i * 0.11 + 0.02), volume: 0.3 })
    }
  }
  return (
    <>
      {cues
        .filter((c) => c.at >= 0 && c.at < length)
        .map((c, i) => (
          <Sfx key={i} name={c.name} at={c.at} volume={c.volume} />
        ))}
    </>
  )
}

export const Feature = Interactive.create({
  Component: FeatureInner,
  layout: 'absolute-fill',
})
