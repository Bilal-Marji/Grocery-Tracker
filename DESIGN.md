---
name: Groceries
description: A household grocery tracker that feels like a first-party iPhone app.
colors:
  tint: "#116f34"
  tint-dark: "#30d158"
  tint-button-dark: "#1f7a35"
  grouped-background: "#f2f2f7"
  grouped-background-dark: "#000000"
  surface: "#ffffff"
  surface-dark: "#1c1c1e"
  label: "#000000"
  label-dark: "#ffffff"
  secondary-label: "rgb(60 60 67 / 0.76)"
  secondary-label-dark: "rgb(235 235 245 / 0.62)"
  separator: "rgb(60 60 67 / 0.2)"
  separator-dark: "rgb(84 84 88 / 0.6)"
  fill: "rgb(118 118 128 / 0.12)"
  pantry-orange: "#ff9500"
  pantry-orange-text: "#c93400"
  household-blue: "#007aff"
  household-blue-text: "#0040dd"
  destructive-red: "#ff3b30"
  destructive-red-text: "#d70015"
typography:
  large-title:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.206
    letterSpacing: "-0.02em"
  title1:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro, system-ui, sans-serif"
    fontSize: "1.647rem"
    fontWeight: 700
    lineHeight: 1.214
    letterSpacing: "-0.015em"
  title3:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro, system-ui, sans-serif"
    fontSize: "1.176rem"
    fontWeight: 700
    lineHeight: 1.25
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.294
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.294
  subhead:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro, system-ui, sans-serif"
    fontSize: "0.882rem"
    fontWeight: 400
    lineHeight: 1.333
  footnote:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro, system-ui, sans-serif"
    fontSize: "0.765rem"
    fontWeight: 400
    lineHeight: 1.385
  caption:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro, system-ui, sans-serif"
    fontSize: "0.706rem"
    fontWeight: 600
    lineHeight: 1.333
rounded:
  tile: "8px"
  stepper: "8px"
  group: "20px"
  capsule: "9999px"
spacing:
  hairline: "4px"
  row-y: "10px"
  gutter: "16px"
  section: "32px"
components:
  button-filled:
    backgroundColor: "{colors.tint}"
    textColor: "{colors.surface}"
    typography: "{typography.headline}"
    rounded: "{rounded.capsule}"
    height: "50px"
    padding: "0 20px"
  button-tinted:
    backgroundColor: "rgb(17 111 52 / 0.12)"
    textColor: "{colors.tint}"
    typography: "{typography.headline}"
    rounded: "{rounded.capsule}"
    height: "50px"
  inset-group:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.group}"
  list-row:
    typography: "{typography.body}"
    height: "44px"
    padding: "10px 16px"
  summary-card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.group}"
    padding: "14px 16px"
  icon-tile:
    backgroundColor: "{colors.tint}"
    textColor: "{colors.surface}"
    rounded: "{rounded.tile}"
    size: "29px"
---

# Design System: Groceries

## Overview

**Creative North Star: "The Kitchen Companion"**

Groceries should feel like it shipped with the iPhone: warm and helpful, always within reach, never in the way. Structure, navigation, materials, and controls are Apple's (Reminders' lists, Health's summary cards, Settings' grouped rows), so anyone in the house can use it cold. The personality lives in two places only: the words, which are warm and a little playful ("It's shopping day!", "Nothing tracked yet"), and a small springy bounce when something is pressed.

The screen is a calm grey field with white rounded groups floating on it, one green tint for everything interactive, and colour reserved for meaning: green for trips and actions, orange for the pantry and running-low states, blue for people, red for destructive or out-of-stock. Depth comes from tonal layering, not shadows; the only translucent glass is chrome that floats over scrolling content.

Type follows the iOS text-style ladder and grows with the phone's text size, but only within a bounded range (17 to 21px body), and spacing is fixed in pixels, so larger text never reshapes a screen.

**Key Characteristics:**
- iOS grouped background with white or near-black inset groups, 20px corners.
- One tint (accessible green); system colours only where they carry meaning.
- SF system font on the iOS text-style scale, bounded Dynamic Type.
- Large titles that collapse into a translucent inline bar; floating glass capsule tab bar.
- Press-down feedback with a gentle spring back.

## Colors

A restrained iOS palette: neutral grouped surfaces, one green tint, and a few semantic system colours that always mean the same thing.

### Primary
- **Basket Green** (light `tint`, dark `tint-dark`): every interactive element (buttons, links, selected tab, invite rows) and the trip category. A shade deeper than the app icon's green (#15803d) so green words keep 4.5:1 on the grey field and on tinted fills (lowest pair 4.74:1). In dark mode, filled buttons use the deeper `tint-button-dark` so white labels keep 4.5:1.

### Secondary
- **Pantry Orange** (`pantry-orange` fills, `pantry-orange-text` for words): the pantry category and, from Phase 1, running-low states.
- **People Blue** (`household-blue` fills, `household-blue-text` for words): household and members.
- **Stop Red** (`destructive-red` fills, `destructive-red-text` for words): sign out, cancel invite, errors, and later out-of-stock.

### Neutral
- **Grouped Grey** (`grouped-background` / black in dark): the page field behind everything.
- **Card White** (`surface` / `surface-dark`): inset groups, summary cards, text fields.
- **Ink** (`label`), **Soft Ink** (`secondary-label`), **Hairline** (`separator`), **Control Fill** (`fill`): text, secondary text, row dividers, steppers and selected tab pill.

### Named Rules
**The One Tint Rule.** Green is the only colour that means "you can tap this". Category colours label content; they never style a control.

**The Readable Colour Rule.** System orange and blue are fills only. Any word in those hues uses its `-text` variant (C93400, 0040DD in light), because the stock shades fail 4.5:1 on white.

## Typography

**Body Font:** San Francisco via the system stack (`-apple-system`, falling back to system-ui).

**Character:** one family carries everything, exactly as on iOS; hierarchy comes from the text-style ladder and weight, never from a second face.

### Hierarchy
- **Large Title** (700, 2rem, 1.206, -0.02em): one per top-level screen ("Today", "Household").
- **Title 1** (700, 1.647rem, 1.214): the key value inside a summary card ("It's shopping day!").
- **Title 3** (700, 1.176rem, 1.25): section titles above groups of cards.
- **Headline** (600, 1rem, 1.294): button labels, empty-state titles, inline nav title.
- **Body** (400, 1rem, 1.294): row titles, form fields, paragraphs.
- **Subhead** (400, 0.882rem, 1.333): secondary lines in rows and cards; category labels at 600.
- **Footnote** (400, 0.765rem, 1.385): group headers and footers, inline errors.
- **Caption** (600, 0.706rem): tab bar labels.

### Named Rules
**The Bounded Dynamic Type Rule.** `1rem` is the phone's Body size clamped to 17 to 21px (`src/lib/textScale.ts`). Type sizes are in rem; spacing is in px. Never size spacing in rem. On a 320 px phone at 21px, rows that would cut off their title give way instead: stepper labels wrap to two lines (`wrapTitle`), and join requests move Decline and Approve to their own line once the name would get narrower than 7em (about a dozen characters) (`wrapTrailing`). Both leave normal phones unchanged.

## Layout

A single centred column (max 576px) with 16px side gutters, inside the safe area. Top-level screens open with the large title, then groups and cards separated by 32px. Rows are at least 44px tall with 16px insets; separators are inset to the text column (after a leading icon), as in UIKit. Top-level screens reserve space at the bottom for the floating tab bar. Sign-in keeps its primary button in the thumb zone at the bottom of the screen.

## Elevation & Depth

Flat by default: depth is tonal (white groups on grey, near-black on black). Shadows appear only on floating things: the app icon on sign-in and the tab bar capsule.

### Shadow Vocabulary
- **Float** (`0 1px 2px rgb(0 0 0 / 0.04), 0 8px 24px rgb(0 0 0 / 0.08)`; darker in dark mode): the floating tab bar and app icon.

### Named Rules
**The Glass Only Floats Rule.** Translucent material (blur 24px, saturate 180%) is used only for chrome that floats over scrolling content: the compact navigation bar and the tab bar. Never on cards or rows.

## Shapes

Continuous, friendly rounding: 20px on inset groups and summary cards, 8px on icon tiles and steppers, full capsules for buttons and the tab bar, circles for avatars. No borders on containers; separation comes from tone and hairline row dividers.

## Components

### Buttons
- **Shape:** capsule (9999px), 50px tall for large buttons.
- **Filled:** Basket Green with white Headline label; the one main action per screen.
- **Tinted:** 12% green fill with green label; secondary actions such as "Try Again".
- **Plain / Destructive:** text-only bar buttons ("Sign Out" in the nav bar, "Cancel" on invites).
- **Press:** scales to 97% and dims on touch-down in 90ms, springs back with a slight overshoot (340ms). Busy state shows a spinner and a present-tense label ("Signing In…").

### Cards / Containers
- **Inset group:** white (dark: 1C1C1E), 20px corners, rows inside with inset hairlines; optional footnote header above and footer below.
- **Summary card (Health style):** coloured category glyph and label at the top, the key value in Title 1, supporting text in Subhead; the whole card is the tap target when it navigates, with a chevron.

### Inputs / Fields
- **Text field row:** label on the left (112px column), input fills the rest, placeholder in tertiary label, green caret.
- **Stepper row:** value in secondary label plus a grey control-fill pill with minus and plus halves.
- **Picker row:** current value with up/down chevrons; the real `<select>` covers the row so iOS shows its native picker.
- **Switch row:** native iOS switch via `<input type="checkbox" switch>` (Safari 17.4+, with its own haptic); tinted checkbox elsewhere.
- **Errors:** inline Footnote in Stop Red with an alert glyph, directly under the group it belongs to; never a toast or alert.

### Sheets
- **Bottom sheet:** 28px top corners on the grouped background, grabber, Cancel/Done-style text buttons in a 3-column header. Rises with `ease-ios` (420ms) over a 40% black scrim. Drag the header down to dismiss: 1:1 tracking, rubber-band upward, closes past a third of its height or on a downward flick. Header buttons never start a drag.

### Rows with actions
- **Swipe row (Reminders style):** swipe left for trailing actions (red "All Gone", orange "Low", red "Remove"), right for leading ("Bought" in green). 10px hysteresis decides horizontal vs vertical; a long swipe commits the first action. The action colours always fill exactly the revealed width (they share it while narrow; the first action takes everything past their combined width), while icons and labels keep their size and stay pinned beside the row. Row and actions settle together on `ease-ios` (350ms, no overshoot, so no gap opens), and the row keeps its white background while swiping (no grey tap highlight). Every swipe action also exists in the tap-to-open sheet.
- **Status glyph:** circle-minus red (all gone), circle-alert orange (running low), circle-check green (stocked), circle-help grey (not sure), always paired with words.
- **Check mark:** 26px Reminders circle that fills green with a spring when an item goes in the cart.
- **Action tile:** white rounded tile, coloured glyph top-left and Headline label bottom-left; two per row in item sheets.
- **Segmented control:** iOS segmented pill on control fill; selected segment is a raised white (dark: 636366) chip.
- **Undo toast:** glass capsule above the tab bar for 4 seconds with a tinted "Undo" pill; used after every quick log.
- **Tab badge:** red count bubble on the tab icon (List shows how many things to get).

### Predictions
- **Estimate caption:** when an amount is the app's guess, the row shows it as "About 1.3 L" with a small Caption "estimate" underneath; a guess at zero reads "Probably out" (only a person can say "All gone").
- **Prediction card (item sheet):** Health-style card labelled "Prediction" with a sparkle glyph; Title 3 reason ("Should last until Thursday", "Won't last until next Sunday"), then a Subhead line on the learned rate ("One 2 L carton lasts you about 3 days, learned from 4 times").
- **Confidence meter:** three small dots (filled = tint) plus words ("Rough guess", "Fairly sure", "Confident"); never dots alone.
- **Quick check row:** item name with the app's guess on the right, then three equal capsule chips on control fill: "Plenty" (tint), "A little" (orange text), "None" (red text). Appears as "Quick check" on Today and "Check before you go" at the top of the List, at most five rows.
- **List sections:** Buy soon, All gone, Running low, Won't last the week, Also getting; each row's subtitle is the plain-language reason.

### Sound and Motion Feedback
- **Clicks:** warm synthesized "tock" (triangle wave, falling pitch, 1.8kHz low-pass, under 0.2s and 0.2 gain) on touch-down, so sound and press land on the same frame. `tap` for buttons, rows and cards; `select` for tabs and pickers; `tick` for stepper changes; a two-note `success` chime only when something is created, joined, or sent.
- **Audio session:** ambient, so clicks follow the silent switch and never interrupt music. Per-phone on/off switch in Household ("Click Sounds").
- **Press:** scale to 97% on touch-down (90ms ease-out), spring back with overshoot (340ms, `cubic-bezier(0.34, 1.45, 0.64, 1)`). Reduced Motion removes the movement.
- **Reduce Motion:** on with the phone's setting or the per-phone "Reduce Motion" switch in Household (`src/lib/motion.ts`, the `reduce-motion:` variant). Movement goes, fades stay: sheets fade in place (250ms), a tab you switch to fades in (200ms), presses dim without shrinking, the Undo toast and check marks fade without moving, the welcome phone fades in. Anything that follows a finger (sheet drag, tab swipe, swipe rows) still follows it.

### Loading and launch
- **Loading skeleton:** while the session or household loads, the empty shape of Today: large-title and subtitle bars, the Next Trip, Quick check and Grocery List cards as grey bars (`skeleton` fill) on white groups, and the tab bar capsule with placeholder icons. A soft highlight sweeps across each shape (1.8s, then a short rest; `shimmer` utility); with Reduce Motion it is a gentle opacity pulse instead. `LaunchScreen` in `src/ui/ios/Screen.tsx`.
- **Launch images:** the installed app opens on screenshots of that same skeleton (light and dark, every iPhone size from the 13 on, `public/launch`, `npm run launch-images`), so the hand-off into the app has no jump and no white flash. Regenerate them whenever the skeleton, Today's layout or the colours change.

### Navigation
- **Large title bar:** large title in the content; once it scrolls under the 44px bar, the bar turns to glass with a hairline and an inline Headline title.
- **Swipe between tabs:** each tab is a full-height page with its own scroll position; swiping sideways moves the page 1:1 with the finger, rubber-bands past the first and last tab, and settles on the neighbour after a flick or a third of the screen (420ms ease-ios). On rows that have their own swipe actions, only a swipe starting at the screen edge (28px) changes tab. Large-title bars are sticky inside each page.
- **Tab bar:** floating glass capsule, 1.5px inset; each tab is icon over Caption label, the selected tab gets a control-fill pill and the tint. Tapping the current tab scrolls to top. Tabs are sections, never actions.

## Do's and Don'ts

### Do:
- **Do** build every new screen from the iOS pieces here: inset groups, summary cards, rows, capsule buttons.
- **Do** keep one filled button per screen and put it in reach of the thumb.
- **Do** write warm, short copy that names the action ("Join Home", "Invite") and the recovery in errors.
- **Do** design dark mode at the same time as light.
- **Do** give every new control a press state and a click sound from the existing set; add the `success` chime only for real completions.

### Don't:
- **Don't** use colour as the only signal of a state; pair it with a word or glyph.
- **Don't** put glass or shadows on cards or rows.
- **Don't** add a second typeface or size anything outside the text-style ladder.
- **Don't** use emoji or text glyphs as icons; use Lucide line icons.
- **Don't** add sounds that play without a tap, or make any sound louder or longer than the `success` chime.
