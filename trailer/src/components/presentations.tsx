import type { TransitionPresentation, TransitionPresentationComponentProps } from '@remotion/transitions'
import { AbsoluteFill } from 'remotion'

type Props = Record<string, never>

/** The next feature pushes in from the right while the last one slides away, tilting slightly. */
const Push = ({ children, presentationDirection, presentationProgress: p }: TransitionPresentationComponentProps<Props>) => {
  const entering = presentationDirection === 'entering'
  const style = entering
    ? { transform: `translateX(${(1 - p) * 820}px) rotate(${(1 - p) * 5}deg) scale(${0.9 + p * 0.1})` }
    : { transform: `translateX(${-p * 720}px) rotate(${-p * 5}deg) scale(${1 - p * 0.1})`, opacity: 1 - p * 0.85 }
  return <AbsoluteFill style={style}>{children}</AbsoluteFill>
}
export const push = (): TransitionPresentation<Props> => ({ component: Push, props: {} })

/** The first phone rises up from below as the title card lifts away. */
const Rise = ({ children, presentationDirection, presentationProgress: p }: TransitionPresentationComponentProps<Props>) => {
  const entering = presentationDirection === 'entering'
  const style = entering
    ? { transform: `translateY(${(1 - p) * 1500}px) rotate(${(1 - p) * -6}deg)` }
    : { transform: `translateY(${-p * 380}px) scale(${1 - p * 0.15})`, opacity: 1 - p, filter: `blur(${p * 12}px)` }
  return <AbsoluteFill style={style}>{children}</AbsoluteFill>
}
export const rise = (): TransitionPresentation<Props> => ({ component: Rise, props: {} })

/** A growing circle opens onto the next scene while the last one zooms in and blurs. */
const Bloom = ({ children, presentationDirection, presentationProgress: p }: TransitionPresentationComponentProps<Props>) => {
  if (presentationDirection === 'exiting') {
    return <AbsoluteFill style={{ transform: `scale(${1 + p * 0.25})`, filter: `blur(${p * 14}px)`, opacity: 1 - p * 0.4 }}>{children}</AbsoluteFill>
  }
  return <AbsoluteFill style={{ clipPath: `circle(${p * 125}% at 50% 50%)` }}>{children}</AbsoluteFill>
}
export const bloom = (): TransitionPresentation<Props> => ({ component: Bloom, props: {} })

/** Plain crossfade with a gentle zoom, for the end card. */
const Settle = ({ children, presentationDirection, presentationProgress: p }: TransitionPresentationComponentProps<Props>) => {
  const entering = presentationDirection === 'entering'
  const style = entering ? { opacity: p, transform: `scale(${1.08 - p * 0.08})` } : { opacity: 1 - p, transform: `scale(${1 - p * 0.06})` }
  return <AbsoluteFill style={style}>{children}</AbsoluteFill>
}
export const settle = (): TransitionPresentation<Props> => ({ component: Settle, props: {} })
