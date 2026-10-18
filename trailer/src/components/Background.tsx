import { AbsoluteFill, interpolateColors, useCurrentFrame } from 'remotion'

export type Mood = { at: number; base: string; glowA: string; glowB: string; dots: string }

const BLEND = 12

/** One continuous backdrop for the whole trailer: its colors drift from mood to mood at scene changes. */
export const Background = ({ moods }: { readonly moods: Mood[] }) => {
  const frame = useCurrentFrame()
  const input = [0, ...moods.slice(1).flatMap((m) => [m.at - BLEND, m.at + BLEND])]
  const color = (key: keyof Omit<Mood, 'at'>) =>
    interpolateColors(frame, input, [moods[0][key], ...moods.slice(1).flatMap((m, i) => [moods[i][key], m[key]])])
  const base = color('base')
  const a = color('glowA')
  const b = color('glowB')
  const dots = color('dots')
  const t = frame / 30
  const ax = 22 + Math.sin(t * 0.35) * 10
  const ay = 18 + Math.cos(t * 0.28) * 8
  const bx = 80 + Math.cos(t * 0.31) * 10
  const by = 78 + Math.sin(t * 0.25) * 9

  return (
    <AbsoluteFill style={{ backgroundColor: base }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(60% 40% at ${ax}% ${ay}%, ${a} 0%, transparent 70%), radial-gradient(65% 45% at ${bx}% ${by}%, ${b} 0%, transparent 70%)`,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage: `radial-gradient(${dots} 2px, transparent 2.5px)`,
          backgroundSize: '36px 36px',
          backgroundPosition: `${(frame * 0.4) % 36}px ${(frame * 0.25) % 36}px`,
          maskImage: 'linear-gradient(180deg, rgba(0,0,0,0.9), rgba(0,0,0,0.25) 55%, rgba(0,0,0,0.6))',
        }}
      />
    </AbsoluteFill>
  )
}
