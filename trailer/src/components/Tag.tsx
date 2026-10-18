import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { FONT, VIEW } from '../theme'
import { ICONS, type IconName } from './icons'

export type TagSpec = {
  /** Scene frames the tag is shown for. */
  from: number
  to: number
  /** Target on the phone screen, in CSS px of the recording. */
  x: number
  y: number
  text: string
  icon: IconName
  color: string
  place?: 'above' | 'below'
  /** Horizontal nudge of the bubble (canvas px) so it does not cover what it points at. */
  shift?: number
}

/** A dark speech bubble that points at a spot on the phone, with a pulsing ring on the target. */
export const Tag = ({ spec, k }: { readonly spec: TagSpec; readonly k: number }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  if (frame < spec.from - 2 || frame > spec.to + 10) return null
  const local = frame - spec.from
  const s = spring({ frame: local, fps, config: { damping: 12, stiffness: 190, mass: 0.7 } })
  const out = interpolate(frame, [spec.to, spec.to + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic) })
  const Icon = ICONS[spec.icon]
  const place = spec.place ?? 'above'
  const tx = spec.x * k
  const ty = spec.y * k
  const gap = 34
  const width = Math.round(spec.text.length * 21 + 112)
  const sw = VIEW.w * k
  const left = Math.max(-40, Math.min(sw + 40 - width, tx - width / 2 + (spec.shift ?? 0)))
  const tail = Math.max(left + 34, Math.min(left + width - 34, tx))
  const ring = (local % 30) / 30

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 1 - out }}>
      <div
        style={{
          position: 'absolute',
          left: tx - 30,
          top: ty - 30,
          width: 60,
          height: 60,
          borderRadius: 30,
          border: `4px solid ${spec.color}`,
          transform: `scale(${s * (0.6 + ring * 0.9)})`,
          opacity: (1 - ring) * 0.9,
        }}
      />
      <div style={{ position: 'absolute', left: tx - 9, top: ty - 9, width: 18, height: 18, borderRadius: 9, background: spec.color, transform: `scale(${s})`, boxShadow: '0 0 0 4px #fff' }} />
      <div
        style={{
          position: 'absolute',
          left,
          width,
          ...(place === 'above' ? { bottom: VIEW.h * k - ty + gap } : { top: ty + gap }),
          transformOrigin: `${tail - left}px ${place === 'above' ? '100%' : '0%'}`,
          transform: `scale(${0.5 + s * 0.5 - out * 0.1}) translateY(${(1 - s) * (place === 'above' ? 20 : -20)}px)`,
          opacity: Math.min(1, s * 1.5),
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '12px 24px 12px 12px',
            borderRadius: 999,
            background: 'rgba(22, 24, 29, 0.94)',
            boxShadow: '0 14px 34px rgba(0,0,0,0.30)',
            fontFamily: FONT,
            fontSize: 36,
            fontWeight: 800,
            color: '#fff',
            whiteSpace: 'nowrap',
            letterSpacing: -0.4,
          }}
        >
          <div style={{ width: 52, height: 52, borderRadius: 26, background: spec.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
            <Icon size={30} color="#fff" strokeWidth={2.8} />
          </div>
          {spec.text}
        </div>
        <svg
          width={30}
          height={16}
          viewBox="0 0 30 16"
          style={{ position: 'absolute', left: tail - left - 15, ...(place === 'above' ? { bottom: -14 } : { top: -14, transform: 'rotate(180deg)' }) }}
        >
          <path d="M0 0 H30 L17 14 Q15 16 13 14 Z" fill="rgba(22, 24, 29, 0.94)" />
        </svg>
      </div>
    </div>
  )
}
