import { Easing, Interactive, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { Caption } from '../components/Caption'
import { Phone } from '../components/Phone'
import { Sfx } from '../components/Sfx'
import { Tag } from '../components/Tag'
import { C, FONT, VIEW } from '../theme'

const K = 1.02
const BEZEL = 12 * K
const PW = VIEW.w * K + BEZEL * 2
const TOP = 600

const Person = ({ name, color, letter, at }: { readonly name: string; readonly color: string; readonly letter: string; readonly at: number }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const s = spring({ frame: frame - at, fps, config: { damping: 13, stiffness: 170 } })
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontFamily: FONT, fontSize: 42, fontWeight: 800, color: C.ink, transform: `scale(${0.6 + s * 0.4})`, opacity: s }}>
      <div style={{ width: 58, height: 58, borderRadius: 29, background: color, color: '#fff', fontSize: 32, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{letter}</div>
      {name}
    </div>
  )
}

/** Two phones side by side: one person logs something, the other phone updates live. */
const SyncInner = () => {
  const frame = useCurrentFrame()
  // Alex's "Low" lands at frame 72; Bilal's copy of the recording runs 0.31 s behind.
  const travel = interpolate(frame, [72, 86], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) })
  const glow = interpolate(frame, [84, 92, 130], [0, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const leftX = 540 - 18 - PW
  const rightX = 540 + 18
  const y1 = TOP + 380
  const sx = leftX + PW - 10
  const ex = rightX + 10
  const mid = (sx + ex) / 2
  const px = sx + (ex - sx) * travel
  const py = y1 - Math.sin(travel * Math.PI) * 120

  return (
    <>
      <Caption
        kicker="Shared home"
        icon="users"
        accent={C.pink}
        items={[{ at: 6, title: 'Everyone sees it,|*instantly*', sub: 'Alex logs it. Bilal sees it. No texting.' }]}
      />
      <div style={{ position: 'absolute', left: leftX, top: TOP, transform: 'rotate(-3deg)' }}>
        <Phone k={K} clip="swipe" trim={0.31} rate={1} />
      </div>
      <div style={{ position: 'absolute', left: rightX, top: TOP, transform: 'rotate(3deg)', filter: glow > 0 ? `drop-shadow(0 0 ${glow * 40}px rgba(255,79,139,${glow * 0.8}))` : undefined }}>
        <Phone k={K} clip="swipe" trim={0} rate={1} finger={false}>
          <Tag spec={{ from: 92, to: 160, x: 195, y: 292, text: 'Updated live', icon: 'sync', color: C.pink, place: 'below' }} k={K} />
        </Phone>
      </div>
      <svg style={{ position: 'absolute', left: 0, top: 0 }} width={1080} height={1920}>
        <path d={`M ${sx} ${y1} Q ${mid} ${y1 - 240} ${ex} ${y1}`} fill="none" stroke={C.pink} strokeWidth={6} strokeDasharray="4 18" strokeLinecap="round" opacity={0.55} />
        {travel > 0 && travel < 1 && <circle cx={px} cy={py} r={18} fill={C.pink} style={{ filter: 'drop-shadow(0 0 14px rgba(255,79,139,0.9))' }} />}
      </svg>
      <div style={{ position: 'absolute', top: TOP + 868 * K + 40, left: leftX, width: PW, display: 'flex', justifyContent: 'center' }}>
        <Person name="Alex" letter="A" color="#30b0c7" at={20} />
      </div>
      <div style={{ position: 'absolute', top: TOP + 868 * K + 40, left: rightX, width: PW, display: 'flex', justifyContent: 'center' }}>
        <Person name="Bilal" letter="B" color="#ff2d55" at={28} />
      </div>
      <Sfx name="swish" at={(1.12 - 0.31) * 30} volume={0.4} />
      <Sfx name="tap" at={(2.71 - 0.31) * 30} volume={0.55} />
      <Sfx name="whoosh-soft" at={72} volume={0.3} />
      <Sfx name="sync" at={84} volume={0.55} />
      <Sfx name="pop-2" at={92} volume={0.4} />
    </>
  )
}

export const Sync = Interactive.create({
  Component: SyncInner,
  layout: 'absolute-fill',
})
