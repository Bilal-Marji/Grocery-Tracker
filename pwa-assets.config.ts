import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Run `npm run icons` after changing public/favicon.svg; the generated PNGs are committed.
// The SVG is full-bleed with the artwork inside the maskable safe zone, so iOS and Android
// apply their own rounded mask without extra padding or white corners.
export default defineConfig({
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, padding: 0 },
    apple: { ...minimal2023Preset.apple, padding: 0 },
  },
  images: ['public/favicon.svg'],
})
