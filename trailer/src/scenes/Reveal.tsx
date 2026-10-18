import { Easing, Img, Interactive, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion'
import { Burst } from '../components/Burst'
import { ICONS, type IconName } from '../components/icons'
import { Sfx } from '../components/Sfx'
import { FONT } from '../theme'

/** The app icon in an iOS rounded square (the PNG has a thin margin, so it is cropped slightly). */
export const AppIcon = ({ size }: { readonly size: number }) => (
  <div style={{ width: size, height: size, borderRadius: size * 0.225, overflow: 'hidden', boxShadow: `0 ${size * 0.08}px ${size * 0.2}px rgba(0,0,0,0.3)` }}>
    <Img src={staticFile('app-icon.png')} style={{ width: size * 1.08, height: size * 1.08, margin: -size * 0.04 }} />
  </div>
)

export const Chip = ({ icon, text, at, dark = true }: { readonly icon: IconName; readonly text: string; readonly at: number; readonly dark?: boolean }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const s = spring({ frame: frame - at, fps, config: { damping: 12, stiffness: 180 } })
  const Icon = ICONS[icon]
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 18,
        padding: '16px 34px 16px 16px',
        borderRadius: 999,
        background: dark ? 'rgba(255,255,255,0.14)' : '#fff',
        boxShadow: dark ? 'inset 0 0 0 2px rgba(255,255,255,0.18)' : '0 10px 30px rgba(0,0,0,0.1)',
        color: dark ? '#fff' : '#16181d',
        fontSize: 44,
        fontWeight: 700,
        transform: `translateY(${(1 - s) * 40}px) scale(${0.7 + s * 0.3})`,
        opacity: Math.min(1, s * 1.4),
      }}
    >
      <div style={{ width: 60, height: 60, borderRadius: 30, background: dark ? '#fff' : '#15803d', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={34} color={dark ? '#15803d' : '#fff'} strokeWidth={2.6} />
      </div>
      {text}
    </div>
  )
}

/** Title card: the icon lands with a burst, the name rises letter by letter, then what it does. */
const RevealInner = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const at = 8
  const icon = spring({ frame: frame - at, fps, config: { damping: 9, stiffness: 120, mass: 0.9 } })
  const ring = interpolate(frame, [at, at + 26], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })
  const tag = spring({ frame: frame - 46, fps, config: { damping: 18, stiffness: 120 } })
  const float = Math.sin(frame / 14) * 8

  return (
    <div style={{ position: 'absolute', inset: 0, fontFamily: FONT, color: '#fff' }}>
      <div
        style={{
          position: 'absolute',
          left: 540 - 300,
          top: 560 - 300,
          width: 600,
          height: 600,
          borderRadius: 300,
          border: `${10 * (1 - ring) + 2}px solid rgba(255,255,255,0.7)`,
          transform: `scale(${0.3 + ring * 1.1})`,
          opacity: 1 - ring,
        }}
      />
      <Burst at={at + 2} x={540} y={560} colors={['#ffffff', '#b7f5c8', '#ffd166', '#30d158']} seed="reveal" />
      <div style={{ position: 'absolute', left: 540 - 160, top: 400 + float, transform: `scale(${icon}) rotate(${(1 - icon) * -25}deg)` }}>
        <AppIcon size={320} />
      </div>
      <div style={{ position: 'absolute', top: 790, width: '100%', textAlign: 'center', fontSize: 168, fontWeight: 900, letterSpacing: -6 }}>
        {'Groceries'.split('').map((ch, i) => {
          const s = spring({ frame: frame - 24 - i * 2, fps, config: { damping: 12, stiffness: 170 } })
          return (
            <span key={i} style={{ display: 'inline-block', transform: `translateY(${(1 - s) * 90}px) rotate(${(1 - s) * 12}deg)`, opacity: Math.min(1, s * 1.5) }}>
              {ch}
            </span>
          )
        })}
      </div>
      <div
        style={{
          position: 'absolute',
          top: 1010,
          left: 90,
          right: 90,
          textAlign: 'center',
          fontSize: 54,
          fontWeight: 600,
          lineHeight: 1.22,
          color: 'rgba(255,255,255,0.86)',
          transform: `translateY(${(1 - tag) * 30}px)`,
          opacity: tag,
        }}
      >
        The kitchen companion that knows what’s running low.
      </div>
      <div style={{ position: 'absolute', top: 1250, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 26 }}>
        <Chip icon="sparkles" text="Learns your habits" at={80} />
        <Chip icon="users" text="Shared with family" at={88} />
        <Chip icon="lock" text="Private, invite-only" at={96} />
      </div>

      <Sfx name="impact" at={at} volume={0.8} />
      <Sfx name="shimmer" at={at + 6} volume={0.45} />
      <Sfx name="whoosh-soft" at={22} volume={0.3} />
      <Sfx name="pop-1" at={80} volume={0.4} />
      <Sfx name="pop-2" at={88} volume={0.4} />
      <Sfx name="pop-3" at={96} volume={0.4} />
    </div>
  )
}

export const Reveal = Interactive.create({
  Component: RevealInner,
  layout: 'absolute-fill',
})
