import { random, useCurrentFrame } from 'remotion'

/** Little confetti dots and leaves flying out from a point, then falling and fading. */
export const Burst = ({ at, x, y, colors, count = 26, seed = 'burst', spread = 1 }: {
  readonly at: number
  readonly x: number
  readonly y: number
  readonly colors: string[]
  readonly count?: number
  readonly seed?: string
  readonly spread?: number
}) => {
  const frame = useCurrentFrame()
  const t = frame - at
  if (t < 0 || t > 60) return null
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {Array.from({ length: count }, (_, i) => {
        const angle = random(`${seed}-a-${i}`) * Math.PI * 2
        const speed = (14 + random(`${seed}-s-${i}`) * 22) * spread
        const size = 12 + random(`${seed}-z-${i}`) * 20
        const leaf = random(`${seed}-l-${i}`) > 0.55
        const decay = Math.pow(0.9, t)
        const dist = (speed * (1 - decay)) / 0.1
        const px = x + Math.cos(angle) * dist
        const py = y + Math.sin(angle) * dist + 0.16 * t * t
        const opacity = Math.max(0, 1 - t / 55)
        const spin = (random(`${seed}-r-${i}`) - 0.5) * 24 * t
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: px - size / 2,
              top: py - size / 2,
              width: size,
              height: leaf ? size * 0.55 : size,
              borderRadius: leaf ? `${size}px 0` : '50%',
              background: colors[i % colors.length],
              opacity,
              transform: `rotate(${spin}deg) scale(${Math.min(1, t / 4)})`,
            }}
          />
        )
      })}
    </div>
  )
}
