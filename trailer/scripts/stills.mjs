// Renders a handful of frames from the trailer as PNGs for a quick visual review.
//   node scripts/stills.mjs 100 700 1200        (optionally --scale=0.5)
import { bundle } from '@remotion/bundler'
import { renderStill, selectComposition } from '@remotion/renderer'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const args = process.argv.slice(2)
const scale = Number(args.find((a) => a.startsWith('--scale='))?.split('=')[1] ?? 0.5)
const comp = args.find((a) => a.startsWith('--comp='))?.split('=')[1] ?? 'Trailer'
const frames = args.filter((a) => !a.startsWith('--')).map(Number)
const root = join(import.meta.dirname, '..')
const out = join(root, 'out', 'stills')
mkdirSync(out, { recursive: true })
const browserExecutable = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const serveUrl = await bundle({ entryPoint: join(root, 'src', 'index.ts'), publicDir: join(root, 'public') })
const composition = await selectComposition({ serveUrl, id: comp, browserExecutable })
for (const frame of frames) {
  const output = join(out, `${comp}-${String(frame).padStart(4, '0')}.png`)
  await renderStill({ serveUrl, composition, frame, output, scale, browserExecutable })
  console.log(output)
}
