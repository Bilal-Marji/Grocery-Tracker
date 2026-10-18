import { Composition, Folder } from 'remotion'
import { Trailer } from './Trailer'
import { Hook } from './scenes/Hook'
import { Reveal } from './scenes/Reveal'
import { Sync } from './scenes/Sync'
import { EndCard } from './scenes/EndCard'
import { Feature } from './scenes/Feature'

export const RemotionRoot = () => (
  <>
    <Composition id="Trailer" component={Trailer} width={1080} height={1920} fps={30} durationInFrames={2760} defaultProps={{ music: true }} />
    <Folder name="Scenes">
      <Composition id="Hook" component={Hook} width={1080} height={1920} fps={30} durationInFrames={168} defaultProps={{ style: { backgroundColor: '#f7f2e8' } }} />
      <Composition id="Reveal" component={Reveal} width={1080} height={1920} fps={30} durationInFrames={176} defaultProps={{ style: { backgroundColor: '#0f6b33' } }} />
      <Composition
        id="Feature"
        component={Feature}
        width={1080}
        height={1920}
        fps={30}
        durationInFrames={256}
        defaultProps={{
          style: { backgroundColor: '#fbf2e7' },
          length: 256,
          kicker: 'One swipe',
          icon: 'hand',
          accent: '#e67e00',
          clip: 'swipe',
          trim: 0.12,
          rate: 1,
          captions: [{ at: 8, title: 'Running low? *Swipe left.*', sub: 'Low or all gone, in one move.' }],
        }}
      />
      <Composition id="Sync" component={Sync} width={1080} height={1920} fps={30} durationInFrames={176} defaultProps={{ style: { backgroundColor: '#fcf0f4' } }} />
      <Composition id="EndCard" component={EndCard} width={1080} height={1920} fps={30} durationInFrames={208} defaultProps={{ length: 208, style: { backgroundColor: '#0f6b33' } }} />
    </Folder>
  </>
)
