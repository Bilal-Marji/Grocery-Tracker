import { Audio } from '@remotion/media'
import { linearTiming, TransitionSeries } from '@remotion/transitions'
import { AbsoluteFill, Easing, staticFile } from 'remotion'
import { Background } from './components/Background'
import { bloom, push, rise, settle } from './components/presentations'
import { Sfx } from './components/Sfx'
import { EndCard } from './scenes/EndCard'
import { Feature } from './scenes/Feature'
import { Hook } from './scenes/Hook'
import { Reveal } from './scenes/Reveal'
import { Sync } from './scenes/Sync'
import { C } from './theme'

// Scene changes land on the music's bars: at 90 BPM one bar is 80 frames, and the music starts at
// frame 160 with the logo. Each transition is 16 frames, centered on its boundary.
// Boundaries: hook 0, reveal 160, setup 320, add 640, swipe 800, predict 1040, check 1360,
// list 1520, trip 1760, sync 2160, household 2320, dark 2480, end card 2560, finish 2760.
const T = linearTiming({ durationInFrames: 16, easing: Easing.bezier(0.65, 0, 0.35, 1) })

type TrailerProps = {
  /** Off for a version without the music bed (the music and its stems are in public/music for remixing). */
  readonly music: boolean
}

export const Trailer = ({ music }: TrailerProps) => {
  return (
    <AbsoluteFill style={{ backgroundColor: C.cream }}>
      <Background
        moods={[
          { at: 0, base: '#f7f2e8', glowA: '#ffe2bd', glowB: '#d9efdf', dots: 'rgba(80,60,30,0.07)' },
          { at: 160, base: '#0f6b33', glowA: '#25a453', glowB: '#094a23', dots: 'rgba(255,255,255,0.07)' },
          { at: 320, base: '#eef6f0', glowA: '#c6efd3', glowB: '#fff0d4', dots: 'rgba(21,128,61,0.08)' },
          { at: 640, base: '#ecf6f6', glowA: '#bfeceb', glowB: '#e4eeff', dots: 'rgba(14,165,164,0.08)' },
          { at: 800, base: '#fbf2e7', glowA: '#ffd8a3', glowB: '#ffe4dc', dots: 'rgba(201,52,0,0.07)' },
          { at: 1040, base: '#f2effc', glowA: '#dcd2ff', glowB: '#d4efff', dots: 'rgba(124,92,255,0.08)' },
          { at: 1360, base: '#fbf6e6', glowA: '#ffe8a0', glowB: '#ddf4e2', dots: 'rgba(160,110,0,0.08)' },
          { at: 1520, base: '#eef6f0', glowA: '#c6efd3', glowB: '#e6f0ff', dots: 'rgba(21,128,61,0.08)' },
          { at: 1760, base: '#ebf3fd', glowA: '#cde2ff', glowB: '#d3f4e1', dots: 'rgba(0,122,255,0.08)' },
          { at: 2160, base: '#fcf0f4', glowA: '#ffd0df', glowB: '#dbe9ff', dots: 'rgba(255,79,139,0.08)' },
          { at: 2320, base: '#f4f0fb', glowA: '#ffd6e4', glowB: '#d8ebff', dots: 'rgba(88,86,214,0.08)' },
          { at: 2480, base: '#0b0e14', glowA: '#1c2948', glowB: '#11331d', dots: 'rgba(255,255,255,0.05)' },
          { at: 2560, base: '#0f6b33', glowA: '#25a453', glowB: '#094a23', dots: 'rgba(255,255,255,0.07)' },
        ]}
      />

      <TransitionSeries name="Scenes">
        <TransitionSeries.Sequence name="Hook" durationInFrames={168}>
          <Hook name="Hook" />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={bloom()} timing={T} />
        <TransitionSeries.Sequence name="Reveal" durationInFrames={176}>
          <Reveal name="Reveal" />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={rise()} timing={T} />

        <TransitionSeries.Sequence name="Setup" durationInFrames={336}>
          <Feature
            name="Setup"
            length={336}
            kicker="Day one"
            icon="sparkles"
            accent={C.green}
            clip="setup"
            trim={0}
            rate={1.1}
            captions={[
              { at: 8, title: 'Set up in *a minute*', sub: 'Tick the staples you buy every week.' },
              { at: 128, title: 'A *rough guess* is perfect', sub: 'Got some, a little, or none.' },
              { at: 228, title: '*Smart guesses*|do the rest', sub: 'Tuned for a family of 4. Then it learns.' },
            ]}
            tags={[
              { from: 66, to: 104, x: 46, y: 682, text: 'Not this week? Untick', icon: 'check', color: C.green, place: 'above', shift: 190 },
              { from: 272, to: 330, x: 300, y: 219, text: 'Ready to track', icon: 'check', color: C.green, place: 'below', shift: -60 },
            ]}
            sounds={{ 'Untick apples': 'select', 'Tick apples': 'select', 'Milk: none': 'select', 'Bread: a little': 'select', 'Smart guesses': 'success' }}
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={push()} timing={T} />

        <TransitionSeries.Sequence name="Add" durationInFrames={176}>
          <Feature
            name="Add an item"
            length={176}
            kicker="Add anything"
            icon="plus"
            accent={C.teal}
            clip="add"
            trim={0.7}
            rate={1.6}
            captions={[
              { at: 8, title: 'Add *anything*, your way', sub: 'Name it, pick the brand you like.' },
              { at: 112, title: 'Knows *where* you buy it', sub: 'Costco, Metro, Longo’s, Superstore…' },
            ]}
            tags={[{ from: 126, to: 168, x: 300, y: 250, text: 'Usually from Costco', icon: 'store', color: C.teal, place: 'below', shift: -70 }]}
            sounds={{ 'Usual store': 'select', Add: 'success' }}
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={push()} timing={T} />

        <TransitionSeries.Sequence name="Swipe" durationInFrames={256}>
          <Feature
            name="Swipe to log"
            length={256}
            kicker="One swipe"
            icon="hand"
            accent="#e67e00"
            clip="swipe"
            trim={0.12}
            rate={1}
            captions={[
              { at: 8, title: 'Running low?|*Swipe left.*', sub: 'Low or all gone, in one move.' },
              { at: 124, title: 'Bought it?|*Swipe right.*', sub: 'One more in the pantry.' },
              { at: 196, title: 'Oops? *Undo.*', sub: 'Every change can be taken back.' },
            ]}
            tags={[
              { from: 80, to: 120, x: 260, y: 292, text: 'Running low', icon: 'trend', color: C.orange, place: 'below' },
              { from: 174, to: 204, x: 195, y: 658, text: '+1 loaf', icon: 'plus', color: C.green, place: 'above' },
              { from: 206, to: 252, x: 325, y: 706, text: 'Undo', icon: 'undo', color: C.blue, place: 'above', shift: -40 },
            ]}
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={push()} timing={T} />

        <TransitionSeries.Sequence name="Predict" durationInFrames={336}>
          <Feature
            name="Predictions"
            length={336}
            kicker="Predictions"
            icon="brain"
            accent={C.purple}
            clip="predict"
            trim={0.4}
            rate={1}
            captions={[
              { at: 8, title: 'It *learns* how fast|you use things', sub: 'Estimates are always marked as estimates.' },
              { at: 106, title: 'Teach it *what you know*', sub: '“The last one lasted 3 days.”' },
              { at: 202, title: 'Ran out? *Say when.*', sub: 'Yesterday, or a few days ago. It all counts.' },
            ]}
            camera={[
              { at: 38, zoom: 1.22, x: 195 },
              { at: 96, zoom: 1, x: 195 },
              { at: 226, zoom: 1.16, x: 195 },
              { at: 286, zoom: 1, x: 195 },
            ]}
            tags={[
              { from: 50, to: 94, x: 300, y: 267, text: 'Learned from 4 cartons', icon: 'clock', color: C.purple, place: 'above', shift: -90 },
              { from: 130, to: 164, x: 229, y: 411, text: 'Lasted 3 days', icon: 'calendar', color: C.purple, place: 'above' },
            ]}
            sounds={{ Yesterday: 'select' }}
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={push()} timing={T} />

        <TransitionSeries.Sequence name="Check" durationInFrames={176}>
          <Feature
            name="Quick check"
            length={176}
            kicker="Quick check"
            icon="help"
            accent="#d98f00"
            clip="check"
            trim={0.5}
            rate={0.92}
            captions={[{ at: 8, title: 'Not sure? *It just asks.*', sub: 'One tap keeps every estimate honest.' }]}
            tags={[
              { from: 46, to: 84, x: 330, y: 352, text: 'No idea yet', icon: 'help', color: C.amber, place: 'above' },
              { from: 96, to: 160, x: 84, y: 375, text: 'Got it, thanks!', icon: 'check', color: C.green, place: 'above', shift: 130 },
            ]}
            sounds={{ Plenty: 'select' }}
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={push()} timing={T} />

        <TransitionSeries.Sequence name="List" durationInFrames={256}>
          <Feature
            name="Living list"
            length={256}
            kicker="Living list"
            icon="list"
            accent={C.green}
            clip="list"
            trim={0.7}
            rate={1.05}
            captions={[
              { at: 8, title: 'Your list *writes itself*', sub: 'Just swipe over to it.' },
              { at: 50, title: '*Buy soon*,|before it runs out', sub: 'Every item says why it’s there.' },
              { at: 124, title: 'Need more? *Bump it up.*' },
            ]}
            camera={[
              { at: 52, zoom: 1.14, x: 195 },
              { at: 108, zoom: 1, x: 195 },
            ]}
            tags={[
              { from: 58, to: 106, x: 150, y: 508, text: 'Runs out Friday', icon: 'calendar', color: C.green, place: 'above' },
              { from: 160, to: 188, x: 300, y: 626, text: '3 loaves', icon: 'plus', color: C.green, place: 'above', shift: -60 },
            ]}
            sounds={{ More: 'select' }}
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={push()} timing={T} />

        <TransitionSeries.Sequence name="Trip" durationInFrames={416}>
          <Feature
            name="Shopping trip"
            length={416}
            kicker="Shopping trip"
            icon="cart"
            accent={C.blue}
            clip="trip"
            trim={0.8}
            rate={1.05}
            captions={[
              { at: 8, title: 'Shop *any day* you like', sub: 'Start a trip whenever you head out.' },
              { at: 92, title: 'Pick the store.|*It sorts the list.*' },
              { at: 160, title: '*Tick* as you shop' },
              { at: 262, title: 'Prices? *Totally optional.*', sub: 'Handy for comparing stores later.' },
              { at: 348, title: 'Pantry *restocked.* Done.', sub: 'Everything you ticked is home.' },
            ]}
            tags={[
              { from: 174, to: 214, x: 40, y: 311, text: 'In the cart', icon: 'cart', color: C.blue, place: 'above', shift: 150 },
              { from: 318, to: 342, x: 302, y: 291, text: '$5.49', icon: 'tag', color: C.blue, place: 'below' },
              { from: 356, to: 410, x: 195, y: 708, text: 'Pantry updated', icon: 'check', color: C.green, place: 'above' },
            ]}
            sounds={{ Costco: 'select', 'Tick 1': 'select', 'Tick 2': 'select', 'Tick 3': 'select', Finish: 'success' }}
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={push()} timing={T} />

        <TransitionSeries.Sequence name="Sync" durationInFrames={176}>
          <Sync name="Live sync" />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={push()} timing={T} />

        <TransitionSeries.Sequence name="Household" durationInFrames={176}>
          <Feature
            name="Household"
            length={176}
            kicker="Made for home"
            icon="home"
            accent={C.indigo}
            clip="household"
            trim={0.6}
            rate={1.15}
            captions={[
              { at: 8, title: 'Warm clicks, *your way*', sub: 'Sounds follow your silent switch.' },
              { at: 72, title: 'Invite *the family*', sub: 'Private and invite-only. Nothing public.' },
            ]}
            tags={[{ from: 20, to: 62, x: 333, y: 665, text: 'Click sounds', icon: 'sound', color: C.indigo, place: 'above', shift: -90 }]}
            sounds={{ 'Sounds off': 'switch', 'Sounds on': 'switch' }}
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={push()} timing={T} />

        <TransitionSeries.Sequence name="Dark" durationInFrames={96}>
          <Feature
            name="Dark mode"
            length={96}
            kicker="Night mode"
            icon="moon"
            accent={C.greenBright}
            clip="dark"
            trim={0.9}
            rate={1.3}
            dark
            captions={[{ at: 8, title: 'Easy on the eyes|*at night*', sub: 'Follows your iPhone’s dark mode.' }]}
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={settle()} timing={T} />

        <TransitionSeries.Sequence name="End card" durationInFrames={208}>
          <EndCard name="End card" length={208} />
        </TransitionSeries.Sequence>
      </TransitionSeries>

      {/* Transition whooshes, a few frames before each cut lands. */}
      <Sfx name="whoosh-deep" at={306} volume={0.55} />
      <Sfx name="whoosh-soft" at={628} volume={0.45} />
      <Sfx name="whoosh-reverse" at={788} volume={0.4} />
      <Sfx name="whoosh-soft" at={1028} volume={0.45} />
      <Sfx name="whoosh-reverse" at={1348} volume={0.4} />
      <Sfx name="whoosh-soft" at={1508} volume={0.45} />
      <Sfx name="whoosh-reverse" at={1748} volume={0.4} />
      <Sfx name="whoosh-soft" at={2148} volume={0.45} />
      <Sfx name="whoosh-reverse" at={2308} volume={0.4} />
      <Sfx name="whoosh-deep" at={2466} volume={0.45} />
      <Sfx name="whoosh-soft" at={2548} volume={0.4} />

      {music && <Audio name="Lo-fi music" src={staticFile('music/lofi.wav')} from={160} volume={0.24} />}
    </AbsoluteFill>
  )
}
