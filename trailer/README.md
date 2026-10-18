# Groceries trailer

A 92-second vertical (1080 × 1920) trailer for the app, made with [Remotion](https://www.remotion.dev).
It uses real app footage, recorded from the dev preview (the sample household, no real data).

## Make it

```bash
npm install
npm run sounds        # synthesizes the sound effects and the lo-fi music (public/sfx, public/music)
npm run record        # records the app clips; needs the app's dev server: npx vite --port 5173 (repo root)
npm run studio        # live preview in Remotion Studio
npm run render        # out/groceries-trailer.mp4
```

- `npm run record -- swipe trip` re-records only those clips.
- `node scripts/stills.mjs 300 900 1500` renders a few frames to `out/stills` for a quick look.
- Rendering uses the installed Microsoft Edge (set in `remotion.config.ts`).

## How it fits together

- `scripts/record.mjs` drives the app in headless Edge at iPhone size (390 × 844, 3x, with iPhone safe
  areas). It saves each clip as `public/footage/<name>.mp4` and a `<name>.json` log of every tap,
  swipe, scroll and keystroke, with timestamps and screen positions.
- The trailer reads those logs to draw the finger, place the callouts, and put a sound on the exact
  frame of every action.
- `src/Trailer.tsx` is the timeline: scene order, lengths, captions, callouts and camera moves.
  Scene changes land on the music's bars (90 BPM: one bar is 80 frames).

## DaVinci Resolve

- `npx remotion render src/index.ts Trailer out/no-music.mp4 --props='{"music":false}'` gives a version
  with sound effects only, so the music can be mixed separately.
- The music is `public/music/lofi.wav` (it starts at 0:05.33, frame 160), and its parts are in
  `public/music/stems/` (keys, bass, drums, melody) for remixing.
