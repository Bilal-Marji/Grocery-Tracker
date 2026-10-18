import type React from 'react'
import { Video } from '@remotion/media'
import { staticFile, useCurrentFrame, useVideoConfig } from 'remotion'
import { CLIPS, fingerAt, gestures, type ClipName } from '../clips'
import { C, SAFE, UI_FONT, VIEW } from '../theme'

/** An iPhone 14 Pro style frame. Everything inside is laid out in canvas px; `k` is canvas px per CSS px. */
export const Phone = ({
  k,
  dark = false,
  clip,
  trim,
  rate = 1,
  finger = true,
  children,
}: {
  readonly k: number
  readonly dark?: boolean
  readonly clip: ClipName
  /** Seconds into the recording at the scene's first frame. */
  readonly trim: number
  readonly rate?: number
  readonly finger?: boolean
  /** Callouts drawn over the screen (not clipped to it), in the same canvas px as the screen. */
  readonly children?: React.ReactNode
}) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const bezel = 12 * k
  const radius = 50 * k
  const sw = VIEW.w * k
  const sh = VIEW.h * k
  const clipTime = trim + (frame * rate) / fps

  return (
    <div
      style={{
        position: 'relative',
        width: sw + bezel * 2,
        height: sh + bezel * 2,
        borderRadius: radius + bezel,
        background: dark ? 'linear-gradient(145deg, #3a3d44, #1b1d22 40%, #2c2f36)' : 'linear-gradient(145deg, #4a4e57, #1f2126 38%, #3b3f47)',
        boxShadow: '0 60px 120px rgba(20, 30, 25, 0.28), 0 18px 40px rgba(20, 30, 25, 0.22), inset 0 0 0 2px rgba(255,255,255,0.14)',
        padding: bezel,
      }}
    >
      <div
        style={{
          position: 'relative',
          width: sw,
          height: sh,
          borderRadius: radius,
          overflow: 'hidden',
          background: dark ? '#000' : '#f2f2f7',
          boxShadow: 'inset 0 0 0 2px #000',
        }}
      >
        <Video
          src={staticFile(`footage/${clip}.mp4`)}
          trimBefore={Math.round(trim * fps)}
          playbackRate={rate}
          muted
          style={{ position: 'absolute', inset: 0, width: sw, height: sh }}
        />
        <StatusBar k={k} dark={dark} />
        <div style={{ position: 'absolute', left: (VIEW.w / 2 - 63) * k, top: 11 * k, width: 126 * k, height: 37 * k, borderRadius: 19 * k, background: '#000' }} />
        <div
          style={{
            position: 'absolute',
            left: (VIEW.w / 2 - 67) * k,
            bottom: 8 * k,
            width: 134 * k,
            height: 5 * k,
            borderRadius: 3 * k,
            background: dark ? '#fff' : '#000',
            opacity: 0.88,
          }}
        />
        {finger && <Finger k={k} clip={clip} time={clipTime} />}
      </div>
      {/* Glass highlight across the screen */}
      <div
        style={{
          position: 'absolute',
          inset: bezel,
          borderRadius: radius,
          background: 'linear-gradient(115deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0) 28%)',
          pointerEvents: 'none',
        }}
      />
      <div style={{ position: 'absolute', left: bezel, top: bezel, width: sw, height: sh }}>{children}</div>
    </div>
  )
}

const StatusBar = ({ k, dark }: { readonly k: number; readonly dark: boolean }) => {
  const ink = dark ? '#fff' : '#000'
  const y = SAFE.top / 2 + 6
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <div
        style={{
          position: 'absolute',
          left: 0,
          width: 132 * k,
          top: (y - 11) * k,
          textAlign: 'center',
          fontFamily: UI_FONT,
          fontWeight: 600,
          fontSize: 17 * k,
          letterSpacing: -0.2 * k,
          color: ink,
        }}
      >
        6:30
      </div>
      <svg style={{ position: 'absolute', left: 284 * k, top: (y - 6) * k }} width={18 * k} height={12 * k} viewBox="0 0 18 12">
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={i * 4.8} y={9 - i * 3} width={3.2} height={3 + i * 3} rx={0.9} fill={ink} />
        ))}
      </svg>
      <svg style={{ position: 'absolute', left: 307 * k, top: (y - 6.5) * k }} width={17 * k} height={12.5 * k} viewBox="0 0 17 12.5">
        <path d="M8.5 2.4c2.4 0 4.6.9 6.2 2.5l1.2-1.2C14 1.8 11.4.7 8.5.7S3 1.8 1.1 3.7l1.2 1.2C3.9 3.3 6.1 2.4 8.5 2.4Z" fill={ink} />
        <path d="M8.5 5.9c1.4 0 2.7.5 3.7 1.4l1.2-1.2C12.1 4.9 10.4 4.2 8.5 4.2S4.9 4.9 3.6 6.1l1.2 1.2c1-.9 2.3-1.4 3.7-1.4Z" fill={ink} />
        <path d="M8.5 9.4c.5 0 .9.2 1.3.5L8.5 11.2 7.2 9.9c.4-.3.8-.5 1.3-.5Z" fill={ink} />
      </svg>
      <svg style={{ position: 'absolute', left: 330 * k, top: (y - 6.5) * k }} width={28 * k} height={13 * k} viewBox="0 0 28 13">
        <rect x={0.5} y={0.5} width={24} height={12} rx={3.8} fill="none" stroke={ink} strokeOpacity={0.4} />
        <rect x={2} y={2} width={17} height={9} rx={2.4} fill={ink} />
        <path d="M26 4.5v4c.8-.3 1.4-1.1 1.4-2s-.6-1.7-1.4-2Z" fill={ink} fillOpacity={0.45} />
      </svg>
    </div>
  )
}

/** The touch indicator: a soft disc that glides between taps, presses down, and ripples. */
const Finger = ({ k, clip, time }: { readonly k: number; readonly clip: ClipName; readonly time: number }) => {
  const g = gestures(CLIPS[clip].events)
  const f = fingerAt(g, time)
  if (!f) return null
  const size = 46 * k
  const x = f.x * k
  const y = f.y * k
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: f.opacity }}>
      {f.trail && (
        <svg style={{ position: 'absolute', inset: 0 }} width="100%" height="100%">
          <defs>
            <linearGradient id={`trail-${clip}`} gradientUnits="userSpaceOnUse" x1={f.trail[0] * k} y1={f.trail[1] * k} x2={x} y2={y}>
              <stop offset="0" stopColor="#fff" stopOpacity={0} />
              <stop offset="1" stopColor="#fff" stopOpacity={0.85} />
            </linearGradient>
          </defs>
          <line x1={f.trail[0] * k} y1={f.trail[1] * k} x2={x} y2={y} stroke={`url(#trail-${clip})`} strokeWidth={size * 0.62} strokeLinecap="round" />
        </svg>
      )}
      {f.ripple !== null && (
        <div
          style={{
            position: 'absolute',
            left: x - size,
            top: y - size,
            width: size * 2,
            height: size * 2,
            borderRadius: '50%',
            border: `${4 * (1 - f.ripple) + 1}px solid ${C.green}`,
            transform: `scale(${0.35 + f.ripple * 0.9})`,
            opacity: (1 - f.ripple) * 0.75,
          }}
        />
      )}
      <div
        style={{
          position: 'absolute',
          left: x - size / 2,
          top: y - size / 2,
          width: size,
          height: size,
          borderRadius: '50%',
          background: 'radial-gradient(circle at 40% 35%, rgba(255,255,255,0.95), rgba(235,238,242,0.78) 60%, rgba(200,205,212,0.7))',
          border: `${2.5 * k}px solid rgba(255,255,255,0.95)`,
          boxShadow: `0 ${6 * k}px ${16 * k}px rgba(0,0,0,0.28), 0 0 0 ${1.5 * k}px rgba(0,0,0,0.12)`,
          transform: `scale(${1 - 0.16 * f.press})`,
        }}
      />
    </div>
  )
}
