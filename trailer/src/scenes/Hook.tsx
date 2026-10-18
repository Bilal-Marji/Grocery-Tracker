import { Easing, Interactive, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { CircleHelp, Milk, Refrigerator, ShoppingCart } from 'lucide-react'
import { Sfx } from '../components/Sfx'
import { C, FONT } from '../theme'

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const

/** Act out the problem: a Sunday shop, a sudden doubt about the milk, and nobody knows. */
const HookInner = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const pop = (at: number, damping = 12) => spring({ frame: frame - at, fps, config: { damping, stiffness: 180, mass: 0.8 } })
  const leave = (from: number) => interpolate(frame, [from, from + 8], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) })

  // Act 1: Sunday, mid-shop.
  const a1Out = leave(54)
  const cal = pop(2)
  const sunday = pop(8)
  const sub1 = pop(22, 18)
  const cartX = interpolate(frame, [8, 46], [-260, 540], { ...clamp, easing: Easing.out(Easing.cubic) })
  const cartBob = Math.sin(frame * 0.9) * 4 * (frame < 46 ? 1 : 0.2)

  // Act 2: wait, the milk?
  const a2Out = leave(98)
  const carton = pop(60, 9)
  const q1 = pop(68, 18)
  const q2 = pop(74, 18)
  const wobble = frame > 78 && frame < 100 ? Math.sin((frame - 78) * 1.2) * 9 * Math.exp(-(frame - 78) / 14) : 0

  // Act 3: nobody checked.
  const fridge = pop(102, 10)
  const n1 = pop(106, 16)
  const n2 = pop(114, 16)
  const shake = frame > 116 && frame < 140 ? Math.sin(frame * 2.4) * 5 * Math.exp(-(frame - 116) / 10) : 0
  const push = interpolate(frame, [124, 168], [1, 1.12], { ...clamp, easing: Easing.in(Easing.quad) })

  return (
    <div style={{ position: 'absolute', inset: 0, fontFamily: FONT, color: C.ink }}>
      {frame < 64 && (
        <div style={{ position: 'absolute', inset: 0, opacity: 1 - a1Out, transform: `translateY(${-a1Out * 90}px)` }}>
          <div
            style={{
              position: 'absolute',
              left: 540 - 120,
              top: 610,
              width: 240,
              height: 250,
              borderRadius: 48,
              background: '#fff',
              boxShadow: '0 30px 60px rgba(60,40,10,0.14)',
              overflow: 'hidden',
              transform: `scale(${cal}) rotate(${(1 - cal) * -14}deg)`,
            }}
          >
            <div style={{ height: 76, background: C.red, color: '#fff', fontSize: 40, fontWeight: 800, letterSpacing: 4, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>SUN</div>
            <div style={{ fontSize: 128, fontWeight: 800, textAlign: 'center', lineHeight: '170px', letterSpacing: -4 }}>25</div>
          </div>
          <div style={{ position: 'absolute', top: 930, width: '100%', textAlign: 'center', fontSize: 170, fontWeight: 900, letterSpacing: -6, transform: `translateY(${(1 - sunday) * 60}px) scale(${0.8 + sunday * 0.2})`, opacity: sunday }}>
            Sunday.
          </div>
          <div style={{ position: 'absolute', top: 1140, width: '100%', textAlign: 'center', fontSize: 58, fontWeight: 600, color: C.muted, opacity: sub1, transform: `translateY(${(1 - sub1) * 30}px)` }}>
            Halfway through the shop…
          </div>
          <div style={{ position: 'absolute', left: cartX - 70, top: 1320 + cartBob, transform: `rotate(${cartBob * 1.5}deg)` }}>
            <ShoppingCart size={140} color={C.green} strokeWidth={2.2} />
          </div>
        </div>
      )}

      {frame >= 56 && frame < 108 && (
        <div style={{ position: 'absolute', inset: 0, opacity: 1 - a2Out, transform: `translateY(${-a2Out * 90}px)` }}>
          <div
            style={{
              position: 'absolute',
              left: 540 - 160,
              top: 540 + (1 - carton) * -600,
              width: 320,
              height: 320,
              borderRadius: 160,
              background: '#fff',
              boxShadow: '0 30px 70px rgba(60,40,10,0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transform: `rotate(${wobble}deg)`,
            }}
          >
            <Milk size={190} color={C.blue} strokeWidth={1.8} />
          </div>
          <div style={{ position: 'absolute', left: 250, top: 540, transform: `scale(${q1}) rotate(${-18 + wobble}deg)`, opacity: q1 }}>
            <CircleHelp size={110} color={C.orange} strokeWidth={2.4} />
          </div>
          <div style={{ position: 'absolute', left: 720, top: 760, transform: `scale(${q2}) rotate(${16 - wobble}deg)`, opacity: q2 }}>
            <CircleHelp size={90} color={C.red} strokeWidth={2.4} />
          </div>
          <div style={{ position: 'absolute', top: 930, width: '100%', textAlign: 'center' }}>
            {(() => {
              const s = pop(60, 13)
              return (
                <div style={{ fontSize: 92, fontWeight: 900, letterSpacing: -3, color: C.muted, transform: `translateY(${(1 - s) * 50}px)`, opacity: Math.min(1, s * 1.5) }}>
                  Wait.
                </div>
              )
            })()}
            <div>
              {['Do', 'we', 'have', 'milk?'].map((w, i) => {
                const s = pop(65 + i * 5, 13)
                return (
                  <span
                    key={w}
                    style={{
                      display: 'inline-block',
                      margin: '0 16px',
                      fontSize: 128,
                      fontWeight: 900,
                      letterSpacing: -4,
                      color: i === 3 ? C.blue : C.ink,
                      transform: `translateY(${(1 - s) * 70}px) scale(${0.7 + s * 0.3}) rotate(${i === 3 ? wobble * 0.6 : 0}deg)`,
                      opacity: Math.min(1, s * 1.5),
                    }}
                  >
                    {w}
                  </span>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {frame >= 100 && (
        <div style={{ position: 'absolute', inset: 0, transform: `scale(${push})` }}>
          <div
            style={{
              position: 'absolute',
              left: 540 - 150,
              top: 560,
              width: 300,
              height: 300,
              borderRadius: 80,
              background: '#fff',
              boxShadow: '0 30px 70px rgba(60,40,10,0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transform: `scale(${fridge}) translateX(${shake}px)`,
            }}
          >
            <Refrigerator size={180} color={C.green} strokeWidth={1.8} />
          </div>
          <div style={{ position: 'absolute', top: 950, width: '100%', textAlign: 'center', fontSize: 132, fontWeight: 900, letterSpacing: -5, lineHeight: 1.02 }}>
            <div style={{ transform: `translateY(${(1 - n1) * 60}px)`, opacity: n1 }}>Nobody</div>
            <div style={{ transform: `translateY(${(1 - n2) * 60}px)`, opacity: n2 }}>
              <span style={{ color: C.red }}>checked.</span>
            </div>
          </div>
        </div>
      )}

      {/* The kitchen clock ticks along at the music's tempo (one beat = 20 frames). */}
      <Sfx name="clock-tick" at={0} volume={0.3} />
      <Sfx name="clock-tock" at={20} volume={0.3} />
      <Sfx name="clock-tick" at={40} volume={0.32} />
      <Sfx name="clock-tock" at={60} volume={0.34} />
      <Sfx name="clock-tick" at={80} volume={0.36} />
      <Sfx name="clock-tock" at={100} volume={0.38} />
      <Sfx name="clock-tick" at={120} volume={0.4} />
      <Sfx name="pop-2" at={2} volume={0.45} />
      <Sfx name="pop-3" at={8} volume={0.4} />
      <Sfx name="whoosh-soft" at={8} volume={0.3} />
      <Sfx name="whoosh-soft" at={52} volume={0.3} />
      <Sfx name="pop-1" at={60} volume={0.45} />
      <Sfx name="pop-2" at={68} volume={0.3} />
      <Sfx name="pop-3" at={74} volume={0.3} />
      <Sfx name="uh-oh" at={80} volume={0.6} />
      <Sfx name="whoosh-soft" at={96} volume={0.3} />
      <Sfx name="pop-1" at={102} volume={0.45} />
      <Sfx name="riser" at={104} volume={0.55} />
    </div>
  )
}

export const Hook = Interactive.create({
  Component: HookInner,
  layout: 'absolute-fill',
})
