import { loadFont } from '@remotion/google-fonts/Figtree'
import { loadFont as loadInter } from '@remotion/google-fonts/Inter'

// Figtree for the trailer's own type: rounded and friendly, matching the app's warm, playful voice.
export const { fontFamily: FONT } = loadFont('normal', { weights: ['500', '600', '700', '800', '900'], subsets: ['latin'] })
// Inter stands in for SF Pro on the phone's status bar, same as in the recorded app footage.
export const { fontFamily: UI_FONT } = loadInter('normal', { weights: ['600'], subsets: ['latin'] })

export const C = {
  green: '#15803d',
  greenDeep: '#0d5a2b',
  greenBright: '#30d158',
  greenSoft: '#dcfce7',
  orange: '#ff9500',
  orangeText: '#c93400',
  blue: '#007aff',
  red: '#ff3b30',
  purple: '#7c5cff',
  teal: '#0ea5a4',
  pink: '#ff4f8b',
  amber: '#f5a400',
  indigo: '#5856d6',
  ink: '#16181d',
  muted: '#5d6370',
  cream: '#f7f4ee',
  paper: '#ffffff',
  night: '#0b0d12',
} as const

export const W = 1080
export const H = 1920

// The recorded app viewport (CSS px) and iPhone safe areas, matching scripts/record.mjs.
export const VIEW = { w: 390, h: 844 }
export const SAFE = { top: 47, bottom: 34 }
