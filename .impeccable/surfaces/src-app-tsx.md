---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: ["src/household/TodayScreen.tsx","src/household/HouseholdScreen.tsx","src/auth/LoginScreen.tsx","src/household/HouseholdSetup.tsx"]
---

## Scope

App shell and Phase 0 screens of the Groceries PWA: sign-in, household setup (create / join), Today tab, Household tab, floating tab bar. Visitor mode: **Operate**. Code-led (Operate surface, no image generation).

## Audience, job, constraints

Two main users plus up to two occasional household members, on iPhone from the home screen, one-handed at the fridge or in the store. Jobs today: sign in, create or join the household, see the next trip, invite members. Constraints: bounded larger-text support (no big layout changes), light and dark mode, warm and playful voice, no dead controls for features that do not exist yet.

## Direction contract

THESIS: Groceries is a first-party-feeling iPhone app that sits beside Reminders and Health. It refuses the "web dashboard in a phone frame" default: no web header bars, no card grids, no web buttons; only iOS structure, materials, and controls.

OWN-WORLD: iOS grouped backgrounds (F2F2F7 / black) with white / 1C1C1E inset groups at 20px radius; one tint, accessible system green (248A3D light, 30D158 dark); system orange and red only for running-low and out-of-stock states; SF system font on the iOS text-style scale (Large Title 34, Title 3 20, Headline 17 semibold, Body 17, Subheadline 15, Footnote 13); Lucide line icons as Health-style coloured glyph labels on cards and Settings-style rounded-square tiles in lists; category label text uses text-safe system colours (orange C93400, blue 0040DD in light); capsule buttons; translucent material only on floating chrome (compact nav bar, tab bar).

STORY: Open the app and immediately know when the next trip is and that the household is set up; inviting someone or signing out is one obvious tap away, and every word sounds friendly.

FIRST VIEWPORT: Today tab. Large Title "Today" with the date under it, top-left aligned under the safe area. Below, a Health-style summary card: green "Next Trip" category label with its cart glyph, the trip day in Title 1 weight, date and "in N days" in secondary label. Below that, a "Your pantry" card with a friendly empty state. Floating glass capsule tab bar at the bottom: Today, Household. Primary actions sit in the thumb zone.

FORM: Pinned canon (user brief: Apple-style UI, beside Reminders and Health). Position: user-pinned, no roll. seed: none (unavailable). Signature move: the iOS large title that collapses into a translucent inline nav bar on scroll, plus the floating glass tab bar.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- Phase 1 adds List and Pantry tabs, item sheets, shopping-trip mode, and the Start trip button on Today.
