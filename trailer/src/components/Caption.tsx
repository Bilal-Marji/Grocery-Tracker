import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { C, FONT } from '../theme'
import { ICONS, type IconName } from './icons'

export type CaptionItem = {
  /** Scene frame when this caption takes over. */
  at: number
  /** Headline. Wrap words in *stars* to highlight them in the accent color; '|' starts a new line. */
  title: string
  sub?: string
}

const EXIT = 9

/** The scene's kicker pill and a stack of headlines that swap in turn, word by word. */
export const Caption = ({
  kicker,
  icon,
  accent,
  items,
  dark = false,
  top = 96,
}: {
  readonly kicker: string
  readonly icon: IconName
  readonly accent: string
  readonly items: CaptionItem[]
  readonly dark?: boolean
  readonly top?: number
}) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const Icon = ICONS[icon]
  const pill = spring({ frame: frame - 2, fps, config: { damping: 14, stiffness: 160 } })

  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top, display: 'flex', flexDirection: 'column', alignItems: 'center', fontFamily: FONT }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          padding: '12px 30px 12px 12px',
          borderRadius: 999,
          background: dark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.92)',
          boxShadow: dark ? 'inset 0 0 0 1.5px rgba(255,255,255,0.14)' : '0 10px 30px rgba(30,40,35,0.10), inset 0 0 0 1.5px rgba(255,255,255,0.9)',
          transform: `translateY(${(1 - pill) * -30}px) scale(${0.8 + pill * 0.2})`,
          opacity: pill,
        }}
      >
        <div style={{ width: 56, height: 56, borderRadius: 28, background: accent, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon size={32} color="#fff" strokeWidth={2.6} />
        </div>
        <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: 3, textTransform: 'uppercase', color: dark ? '#fff' : C.ink }}>{kicker}</div>
      </div>
      <div style={{ position: 'relative', width: 960, height: 330, marginTop: 26 }}>
        {items.map((item, i) => {
          const end = items[i + 1]?.at ?? Infinity
          if (frame < item.at || frame > end + EXIT) return null
          return <Headline key={i} item={item} accent={accent} dark={dark} exit={frame > end ? (frame - end) / EXIT : 0} />
        })}
      </div>
    </div>
  )
}

const Headline = ({ item, accent, dark, exit }: { readonly item: CaptionItem; readonly accent: string; readonly dark: boolean; readonly exit: number }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const local = frame - item.at
  const lines = item.title.split('|').map((line) => line.trim().split(' '))
  const words = lines.flat()
  // Which words sit inside *stars*, so a highlight can span several words.
  let inside = false
  const hotWords = words.map((raw) => {
    if (raw.startsWith('*')) inside = true
    const hot = inside
    if (raw.slice(1).includes('*') || (raw.length === 1 && raw === '*')) inside = false
    return hot
  })
  const e = Easing.in(Easing.cubic)(Math.min(1, exit))
  const subIn = spring({ frame: local - 6 - words.length * 2, fps, config: { damping: 18, stiffness: 140 } })

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        transform: `translateY(${-e * 40}px)`,
        opacity: 1 - e,
        filter: e > 0 ? `blur(${e * 8}px)` : undefined,
      }}
    >
      <div style={{ fontSize: 86, fontWeight: 800, lineHeight: 1.06, letterSpacing: -2.5, color: dark ? '#fff' : C.ink }}>
        {lines.map((line, li) => (
          <div key={li} style={{ textWrap: 'balance' }}>
            {line.map((raw, wi) => {
              const i = lines.slice(0, li).reduce((n, l) => n + l.length, 0) + wi
              const hot = hotWords[i]
              const word = raw.replace(/\*/g, '')
              const s = spring({ frame: local - i * 2.2, fps, config: { damping: 13, stiffness: 170, mass: 0.8 } })
              const mark = interpolate(local - i * 2.2, [6, 16], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })
              return (
                <span
                  key={wi}
                  style={{
                    position: 'relative',
                    display: 'inline-block',
                    margin: '0 11px',
                    color: hot ? accent : undefined,
                    transform: `translateY(${(1 - s) * 50}px) scale(${0.86 + s * 0.14})`,
                    opacity: Math.min(1, s * 1.4),
                    filter: s < 0.98 ? `blur(${(1 - s) * 10}px)` : undefined,
                  }}
                >
                  {hot && (
                    <span
                      style={{
                        position: 'absolute',
                        left: -8,
                        right: -8,
                        bottom: 6,
                        height: 26,
                        borderRadius: 13,
                        background: accent,
                        opacity: 0.2,
                        transform: `scaleX(${mark})`,
                        transformOrigin: 'left center',
                      }}
                    />
                  )}
                  <span style={{ position: 'relative' }}>{word}</span>
                </span>
              )
            })}
          </div>
        ))}
      </div>
      {item.sub && (
        <div
          style={{
            marginTop: 22,
            fontSize: 44,
            fontWeight: 600,
            lineHeight: 1.2,
            color: dark ? 'rgba(255,255,255,0.72)' : C.muted,
            maxWidth: 900,
            transform: `translateY(${(1 - subIn) * 24}px)`,
            opacity: subIn,
          }}
        >
          {item.sub}
        </div>
      )}
    </div>
  )
}
