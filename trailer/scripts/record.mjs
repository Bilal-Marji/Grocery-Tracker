// Records the app's dev preview (sample household, no real data) at iPhone size in headless Edge,
// one clip per feature, and logs every tap and swipe with its time and position so the trailer can
// draw a finger pointer and place sound effects exactly on the actions.
//
//   npm run record            all clips (needs the app dev server on http://localhost:5173)
//   npm run record -- swipe   one clip
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const OUT = join(import.meta.dirname, '..', 'public', 'footage')
const FFMPEG = join(import.meta.dirname, '..', 'node_modules', '@remotion', 'compositor-win32-x64-msvc', 'ffmpeg.exe')
const BASE = 'http://localhost:5173/?preview='
// A Wednesday evening, so the predictions show "Buy soon" before Sunday's trip.
const CLOCK = new Date('2026-10-21T18:30:00')
const VIEW = { width: 390, height: 844 }
const SCALE = 3
const SAFE = { top: 47, bottom: 34, left: 0, right: 0 }
const FPS = 30
const FONT_CSS = `@import url('https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,400..800&display=block');
:root { --font-sans: 'Inter', system-ui, sans-serif; font-optical-sizing: auto; }
input[type=checkbox][switch] { appearance: none; margin: 0; width: 51px; height: 31px; border-radius: 999px; position: relative; flex: none;
  background: rgba(120,120,128,.16); transition: background .25s ease; }
input[type=checkbox][switch]::before { content: ''; position: absolute; top: 2px; left: 2px; width: 27px; height: 27px; border-radius: 50%;
  background: #fff; box-shadow: 0 3px 8px rgba(0,0,0,.15), 0 3px 1px rgba(0,0,0,.06); transition: transform .3s cubic-bezier(.3,1.35,.5,1); }
input[type=checkbox][switch]:checked { background: #34c759; }
input[type=checkbox][switch]:checked::before { transform: translateX(20px); }
@media (prefers-color-scheme: dark) { input[type=checkbox][switch] { background: rgba(120,120,128,.32); } input[type=checkbox][switch]:checked { background: #30d158; } }`

mkdirSync(OUT, { recursive: true })
const only = process.argv.slice(2)

// A real 3x scale factor (not just emulated), so the screencast sends full 1170x2532 iPhone frames.
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-device-scale-factor=3'] })

// Frames come from the DevTools screencast (sharp JPEGs, sent only when the screen changes), then get
// encoded to a constant 30 fps H.264 file. Every logged action uses the same clock as the frames.
async function clip(name, url, steps, { dark = false } = {}) {
  if (only.length && !only.includes(name)) return
  const tmp = join(OUT, `_tmp_${name}`)
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(tmp, { recursive: true })
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: SCALE, colorScheme: dark ? 'dark' : 'light' })
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  // iPhone safe areas (status bar and home indicator), so the app lays out exactly as the installed PWA does.
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: SAFE })
  const log = []
  await page.clock.setFixedTime(CLOCK)
  await page.route('**://localhost:8400/**', (r) => r.abort())
  await page.goto(BASE + url)
  await page.evaluate(() => localStorage.clear())
  await page.goto(BASE + url)
  // Windows has no SF Pro, so the recording uses Inter, its closest free match, instead of Segoe UI.
  // Safari on iPhone draws the native switch; Edge would draw a checkbox, so the recording styles one.
  await page.addStyleTag({ content: FONT_CSS })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1500)

  const frames = []
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const file = `f${String(frames.length).padStart(5, '0')}.jpg`
    frames.push({ file, ts: metadata.timestamp })
    writeFileSync(join(tmp, file), Buffer.from(data, 'base64'))
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined)
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 94, maxWidth: VIEW.width * SCALE, maxHeight: VIEW.height * SCALE, everyNthFrame: 1 })
  await page.waitForTimeout(500)
  const now = () => Date.now()
  log.push({ t: now(), type: 'ready' })

  const press = async (x, y) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.waitForTimeout(90)
    await page.mouse.up()
  }
  const api = {
    page,
    wait: (ms) => page.waitForTimeout(ms),
    mark: (label) => log.push({ t: now(), type: 'mark', label }),
    async tap(locator, label) {
      await locator.waitFor({ state: 'visible', timeout: 5000 })
      const box = await locator.boundingBox()
      if (!box) throw new Error(`${name}: no box for ${label}`)
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      log.push({ t: now(), type: 'tap', x, y, label })
      await press(x, y)
    },
    async tapAt(x, y, label) {
      log.push({ t: now(), type: 'tap', x, y, label })
      await press(x, y)
    },
    async swipe(x1, y1, x2, y2, ms, label) {
      const t = now()
      const n = Math.max(8, Math.round(ms / 16))
      await page.mouse.move(x1, y1)
      await page.mouse.down()
      for (let i = 1; i <= n; i++) {
        const k = i / n
        const e = 1 - Math.pow(1 - k, 2)
        await page.mouse.move(x1 + (x2 - x1) * e, y1 + (y2 - y1) * e)
        await page.waitForTimeout(ms / n)
      }
      await page.mouse.up()
      log.push({ t, type: 'swipe', x: x1, y: y1, x2, y2, ms: now() - t, label })
    },
    async scroll(dy, label, x = 195, y = 520) {
      await page.mouse.move(x, y)
      log.push({ t: now(), type: 'scroll', x, y, dy, label })
      const n = 12
      for (let i = 0; i < n; i++) {
        await page.mouse.wheel(0, dy / n)
        await page.waitForTimeout(28)
      }
    },
    // Native pickers open outside the page (and never reach the recording), so pick the value directly.
    async pick(locator, value, label) {
      const box = await locator.boundingBox()
      log.push({ t: now(), type: 'tap', x: box.x + box.width * 0.75, y: box.y + box.height / 2, label })
      await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2)
      await page.waitForTimeout(250)
      await locator.selectOption(value)
    },
    async type(locator, text, label) {
      await api.tap(locator, label)
      await page.waitForTimeout(250)
      log.push({ t: now(), type: 'typing', text, label })
      await page.keyboard.type(text, { delay: 110 })
    },
  }

  await steps(api)
  await page.waitForTimeout(600)
  log.push({ t: now(), type: 'end' })
  await cdp.send('Page.stopScreencast')
  await context.close()
  if (frames.length === 0) throw new Error(`${name}: no frames`)

  // Video time 0 is the first frame. Each frame shows until the next one arrives.
  const t0 = frames[0].ts
  const endTs = log.at(-1).t / 1000
  const lines = ['ffconcat version 1.0']
  frames.forEach((f, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].ts : endTs
    lines.push(`file '${f.file}'`, `duration ${Math.max(0.001, next - f.ts).toFixed(4)}`)
  })
  lines.push(`file '${frames.at(-1).file}'`)
  writeFileSync(join(tmp, 'frames.txt'), lines.join('\n'))
  const dest = join(OUT, `${name}.mp4`)
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(tmp, 'frames.txt'),
    '-fps_mode', 'cfr', '-r', String(FPS), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-movflags', '+faststart', dest])
  rmSync(tmp, { recursive: true, force: true })
  const events = log.map((e) => ({ ...e, t: Math.max(0, +(e.t / 1000 - t0).toFixed(3)) }))
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify({ name, view: VIEW, scale: SCALE, safe: SAFE, duration: +(endTs - t0).toFixed(3), frames: frames.length, events }, null, 2))
  const actions = events.filter((e) => e.type === 'tap' || e.type === 'swipe').length
  console.log(`recorded ${name}: ${(endTs - t0).toFixed(1)}s, ${frames.length} frames, ${actions} actions`)
}

const role = (page, r, name, exact = false) => page.getByRole(r, { name, exact }).locator('visible=true').first()

// 1. First-run setup: staples, what you have, smart guesses.
await clip('setup', 'empty#pantry', async ({ page, tap, wait, scroll }) => {
  await wait(600)
  await tap(role(page, 'button', 'Set Up My Staples'), 'Set up staples')
  await wait(1100)
  await tap(page.getByRole('checkbox', { name: 'Apples' }), 'Untick apples')
  await wait(700)
  await tap(page.getByRole('checkbox', { name: 'Apples' }), 'Tick apples')
  await wait(700)
  await tap(role(page, 'button', /^Next: /), 'Next')
  await wait(1100)
  await tap(page.getByRole('radiogroup', { name: 'Milk right now' }).getByRole('radio', { name: 'None' }), 'Milk: none')
  await wait(500)
  await tap(page.getByRole('radiogroup', { name: 'Bread right now' }).getByRole('radio', { name: 'A little' }), 'Bread: a little')
  await wait(600)
  await scroll(900, 'Scroll down', 195, 600)
  await wait(700)
  await tap(role(page, 'button', 'Next', true), 'Next')
  await wait(1300)
  await tap(role(page, 'button', 'Use Smart Guesses for All'), 'Smart guesses')
  await wait(2600)
})

// 2. One-swipe logging with undo.
await clip('swipe', 'app#pantry', async ({ page, swipe, tap, wait }) => {
  await wait(600)
  const rows = page.locator('[data-scroll-root]').nth(2).locator('[data-swipe-row]')
  const eggs = await rows.nth(1).boundingBox()
  await swipe(eggs.x + eggs.width - 30, eggs.y + eggs.height / 2, eggs.x + eggs.width - 190, eggs.y + eggs.height / 2, 420, 'Swipe eggs')
  await wait(700)
  await tap(role(page, 'button', 'Low', true), 'Low')
  await wait(1800)
  const bread = await rows.nth(6).boundingBox()
  await swipe(bread.x + 40, bread.y + bread.height / 2, bread.x + 320, bread.y + bread.height / 2, 520, 'Swipe bread bought')
  await wait(2200)
})

// 3. Predictions: item sheet, estimate, confidence, when did it run out.
await clip('predict', 'app#pantry', async ({ page, tap, wait, scroll }) => {
  await wait(600)
  const rows = page.locator('[data-scroll-root]').nth(2).locator('[data-swipe-row] > div.relative > button')
  await tap(rows.nth(0), 'Open milk')
  await wait(2600)
  await scroll(520, 'Scroll sheet', 195, 600)
  await wait(1600)
  await scroll(-520, 'Scroll back', 195, 600)
  await wait(900)
  await tap(role(page, 'button', 'All Gone'), 'All gone')
  await wait(1300)
  await tap(role(page, 'button', 'Yesterday'), 'Yesterday')
  await wait(2000)
})

// 4. Quick check on Today.
await clip('check', 'app#today', async ({ page, tap, wait, scroll }) => {
  await wait(900)
  await scroll(180, 'Scroll today')
  await wait(1200)
  await tap(role(page, 'button', 'Plenty'), 'Plenty')
  await wait(2200)
})

// 5. The living list and swiping between tabs.
await clip('list', 'app#today', async ({ page, swipe, tap, wait }) => {
  await wait(700)
  await swipe(330, 110, 60, 118, 380, 'Swipe to list')
  await wait(2600)
  const listRows = page.locator('[data-scroll-root]').nth(1).locator('[data-swipe-row] > div.relative > button')
  await tap(listRows.nth(0), 'Open list item')
  await wait(1300)
  await tap(page.getByRole('button', { name: /^More / }).locator('visible=true').first(), 'More')
  await wait(800)
  await tap(role(page, 'button', 'Done', true), 'Done')
  await wait(900)
  await swipe(330, 110, 60, 118, 380, 'Swipe to pantry')
  await wait(1600)
})

// 6. A shopping trip, start to finish.
await clip('trip', 'app#list', async ({ page, tap, wait, type, scroll }) => {
  await wait(600)
  await scroll(500, 'Scroll to start')
  await wait(700)
  await tap(role(page, 'button', 'Start Trip'), 'Start trip')
  await wait(1100)
  await tap(role(page, 'button', 'Costco'), 'Costco')
  await wait(500)
  await tap(role(page, 'button', 'Start Shopping'), 'Start shopping')
  await wait(1200)
  await scroll(-600, 'Scroll to top')
  await wait(600)
  const rows = page.locator('[data-scroll-root]').nth(1).locator('[data-swipe-row] > div.relative > button')
  await tap(rows.nth(0), 'Tick 1')
  await wait(450)
  await tap(rows.nth(1), 'Tick 2')
  await wait(450)
  await tap(rows.nth(2), 'Tick 3')
  await wait(900)
  await scroll(600, 'Scroll to finish')
  await wait(500)
  await tap(role(page, 'button', /^Finish Trip/), 'Finish trip')
  await wait(1200)
  await type(page.getByRole('textbox', { name: /Price paid for/ }).first(), '5.49', 'Price')
  await wait(500)
  await page.keyboard.press('Tab')
  await tap(role(page, 'button', /^Finish Trip at/), 'Finish')
  await wait(2400)
})

// 7. The household: members, invites, click sounds.
await clip('household', 'app#household', async ({ page, tap, wait, scroll, type }) => {
  await wait(800)
  await tap(page.getByRole('checkbox', { name: 'Click Sounds' }).locator('visible=true').first(), 'Sounds off')
  await wait(800)
  await tap(page.getByRole('checkbox', { name: 'Click Sounds' }).locator('visible=true').first(), 'Sounds on')
  await wait(900)
  await tap(role(page, 'button', 'Invite Someone'), 'Invite')
  await wait(900)
  await type(page.getByRole('textbox', { name: 'Email' }).locator('visible=true').first(), 'jordan@example.com', 'Email')
  await wait(800)
  await scroll(400, 'Scroll down')
  await wait(1500)
})

// 9. Adding an item with its brand and usual store.
await clip('add', 'app#pantry', async ({ page, tap, wait, scroll, type, pick }) => {
  await wait(500)
  await scroll(160, 'Scroll down')
  await wait(500)
  await tap(role(page, 'button', 'Add an Item'), 'Add an item')
  await wait(1200)
  await type(page.getByRole('textbox', { name: 'Name' }).locator('visible=true').first(), 'Greek yogurt', 'Name')
  await wait(400)
  await type(page.getByRole('textbox', { name: 'Brand' }).locator('visible=true').first(), 'Oikos', 'Brand')
  await wait(500)
  await pick(page.getByLabel('Usual Store').locator('visible=true').first(), 's0', 'Usual store')
  await wait(1100)
  await tap(role(page, 'button', 'Add', true), 'Add')
  await wait(2200)
})

// 8. Dark mode, swiping through the tabs.
await clip('dark', 'app#today', async ({ swipe, wait }) => {
  await wait(900)
  await swipe(330, 110, 60, 118, 380, 'Swipe')
  await wait(1300)
  await swipe(330, 110, 60, 118, 380, 'Swipe')
  await wait(1500)
}, { dark: true })

await browser.close()
