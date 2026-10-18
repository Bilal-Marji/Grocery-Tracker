import { Interactive, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { Share } from 'lucide-react'
import { Burst } from '../components/Burst'
import { Sfx } from '../components/Sfx'
import { FONT } from '../theme'
import { AppIcon, Chip } from './Reveal'

/** Closing card: the answer to the opening question, the icon, and how to get it on an iPhone. */
const EndCardInner = ({ length }: { readonly length: number }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const pop = (at: number, damping = 12) => spring({ frame: frame - at, fps, config: { damping, stiffness: 170 } })
  const q = pop(6)
  const a = pop(18, 10)
  const icon = pop(44, 9)
  const name = pop(58, 14)
  const line = pop(70, 18)
  const cta = pop(132, 12)
  const fade = interpolate(frame, [length - 16, length], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const float = Math.sin(frame / 15) * 7

  return (
    <div style={{ position: 'absolute', inset: 0, fontFamily: FONT, color: '#fff', textAlign: 'center', opacity: fade }}>
      <div style={{ position: 'absolute', top: 170, width: '100%', fontSize: 104, fontWeight: 800, letterSpacing: -3, color: 'rgba(255,255,255,0.8)', transform: `translateY(${(1 - q) * 50}px)`, opacity: q }}>
        Out of milk?
      </div>
      <div style={{ position: 'absolute', top: 290, width: '100%', fontSize: 140, fontWeight: 900, letterSpacing: -5, transform: `scale(${0.6 + a * 0.4})`, opacity: Math.min(1, a * 1.4) }}>
        Not <span style={{ color: '#b7f5c8' }}>anymore.</span>
      </div>
      <Burst at={46} x={540} y={720} colors={['#ffffff', '#b7f5c8', '#ffd166', '#30d158']} seed="end" spread={0.9} />
      <div style={{ position: 'absolute', left: 540 - 130, top: 590 + float, transform: `scale(${icon}) rotate(${(1 - icon) * 20}deg)` }}>
        <AppIcon size={260} />
      </div>
      <div style={{ position: 'absolute', top: 900, width: '100%', fontSize: 120, fontWeight: 900, letterSpacing: -4, transform: `translateY(${(1 - name) * 40}px)`, opacity: name }}>
        Groceries
      </div>
      <div style={{ position: 'absolute', top: 1050, left: 110, right: 110, fontSize: 48, fontWeight: 600, lineHeight: 1.25, color: 'rgba(255,255,255,0.85)', opacity: line, transform: `translateY(${(1 - line) * 24}px)` }}>
        The kitchen companion for your whole household.
      </div>
      <div style={{ position: 'absolute', top: 1250, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 24 }}>
        <Chip icon="trend" text="Knows what’s running low" at={92} />
        <Chip icon="list" text="Writes the list for you" at={100} />
        <Chip icon="users" text="Shared, live, invite-only" at={108} />
      </div>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 1700,
          display: 'flex',
          justifyContent: 'center',
          transform: `translateY(${(1 - cta) * 60}px)`,
          opacity: cta,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '22px 40px', borderRadius: 999, background: '#fff', color: '#0d5a2b', fontSize: 42, fontWeight: 800, boxShadow: '0 20px 50px rgba(0,0,0,0.25)' }}>
          <Share size={40} strokeWidth={2.6} />
          Add to Home Screen on iPhone
        </div>
      </div>

      <Sfx name="pop-2" at={6} volume={0.4} />
      <Sfx name="pop-3" at={18} volume={0.5} />
      <Sfx name="whoosh-deep" at={38} volume={0.4} />
      <Sfx name="shimmer" at={46} volume={0.45} />
      <Sfx name="pop-1" at={92} volume={0.35} />
      <Sfx name="pop-2" at={100} volume={0.35} />
      <Sfx name="pop-3" at={108} volume={0.35} />
      <Sfx name="success" at={132} volume={0.4} />
    </div>
  )
}

export const EndCard = Interactive.create({
  Component: EndCardInner,
  layout: 'absolute-fill',
})
