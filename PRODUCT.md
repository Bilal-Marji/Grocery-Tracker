# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

(Installable PWA, used almost entirely from the iPhone home screen. Built as web, but the user made a native iOS look and feel binding; see Brand Commitments.)

## Users

- **Primary (2 people):** the two adults who run the household's groceries. They use iPhones, often one-handed, standing at the fridge or pantry at home, and at the store during the shopping trip.
- **Occasional (up to 2 more):** the other members of a 4-person household. They open the app rarely, usually to add one quick thing ("we're out of yogurt"). The app must be usable by them with no learning.
- Everyone in the household eats from the same inventory; the household shops mainly once a week (Sunday by default), with occasional top-up trips.

## Product Purpose

Remove the pre-shopping inspection walk: instead of going up and down the stairs checking the fridge, kitchen, and storage before every trip, the household opens the app and finds the grocery list already largely prepared. Success means the Sunday list is right without a house walk, nothing important runs out unexpectedly, and nothing is bought just because it is a habit.

## Positioning

A household inventory that estimates itself between signals: it learns how fast this specific household uses each item, flags only the few items it is unsure about for a quick human check, and is honest about uncertainty instead of presenting guesses as facts.

## Operating Context

- Logging happens in seconds, mid-task (cooking, unpacking), so every update must take one or two taps.
- Shopping trips start only when someone presses Start, on any day; trips can also be logged afterwards. The household shopping day is only the default date.
- A partner joins by invitation and taps Join once.
- Private household data; invite-only accounts.

## Capabilities and Constraints

- Shipped (Phase 0): email + password sign-in (no public sign-up), create or join a household, next-shopping-day display, member invites.
- Shipped (Phase 1): item setup, one-tap logging (used one, running low, finished, bought, exact count), inventory by location, living grocery list with manual add/remove/quantity, shopping mode, undo, live sync between phones.
- Shipped (Phase 2): learned usage rates (starting guess per item, asked once with a smart-default option), day-by-day estimates for roughly-tracked items (labelled as estimates), "will it last until the trip" with confidence, a "Buy soon" section, suggested amounts with shelf-life caps, and a short "check these" list on Today and the List.
- Later: price comparison across stores, reminders.
- Default package sizes are common Canadian sizes (dozen eggs, 454 g butter, 2 L milk), always editable.
- Features will be added over time; the design system must extend without a redesign.
- Stack: React + Vite + TypeScript + Tailwind, Supabase backend, Cloudflare static hosting.

## Brand Commitments

- **Native iOS look and feel** (user requirement): the app should feel like a first-party Apple app on iPhone, following Apple's Human Interface Guidelines as far as the web allows.
- **Voice: warm and playful.** Friendly, a little personality ("Uh oh, milk's almost gone!"), but still short and clear at a glance.
- Name: Grocery Tracker (home-screen label "Groceries"). App icon: white basket on green (`public/favicon.svg`).

## Evidence on Hand

- No real household inventory data yet; the household is set up with one owner. Do not fabricate usage history, items, or testimonials in the UI.

## Product Principles

1. One or two taps per update, or people stop logging.
2. Honest about uncertainty: say when an estimate is a guess, and ask the household to check instead of guessing silently.
3. Never suggest buying something just because it is usually bought.
4. The household stays in control: every estimate can be corrected and every suggestion overridden or undone.
5. Anyone in the house can use it cold, including the occasional users.

## Accessibility & Inclusion

- **Larger text must be supported** (a household member uses a bigger iPhone text size), but it must not cause large layout changes: text scales within a bounded range and layouts stay the same shape.
- Standard floor: readable contrast in light and dark mode, 44 pt tap targets, status never shown by colour alone.
