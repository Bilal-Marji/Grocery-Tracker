import { Audio } from '@remotion/media'
import { staticFile } from 'remotion'

export type SoundName =
  | 'tap'
  | 'select'
  | 'tick'
  | 'success'
  | 'sync'
  | 'shimmer'
  | 'pop-1'
  | 'pop-2'
  | 'pop-3'
  | 'key-1'
  | 'key-2'
  | 'key-3'
  | 'clock-tick'
  | 'clock-tock'
  | 'uh-oh'
  | 'whoosh-soft'
  | 'whoosh-deep'
  | 'whoosh-reverse'
  | 'swish'
  | 'riser'
  | 'impact'
  | 'whoosh'
  | 'whip'
  | 'switch'
  | 'mouse-click'
  | 'ding'
  | 'page-turn'
  | 'shutter-modern'
  | 'record-scratch'

/** One sound effect starting at frame `at` of the enclosing sequence. */
export const Sfx = ({ name, at, volume = 0.5 }: { readonly name: SoundName; readonly at: number; readonly volume?: number }) => (
  <Audio src={staticFile(`sfx/${name}.wav`)} from={Math.max(0, Math.round(at))} volume={volume} />
)
