---
version: 1
slug: "src-welcome-welcomescreen-tsx"
primary_target: "src/welcome/WelcomeScreen.tsx"
related_targets: ["src/App.tsx","src/auth/LoginScreen.tsx"]
---

## Scope

The front door for signed-out visitors of Groceries: the welcome page (Persuade), shown before sign-in. Code-led (no image generation on this machine). Privacy and Terms are separate Read pages (their own brief).

## Audience, job, constraints

Someone who got a link (often an invite from their household) or found the site, usually on an iPhone in Safari, sometimes on a laptop. Job: understand what Groceries does in seconds, believe it from the real app, then Create Account or Sign In; on iPhone Safari, learn to Add to Home Screen. Constraints: the established Kitchen Companion world (DESIGN.md), warm short copy, real screens of a sample household only (generic names, labelled as a sample), no claims beyond what ships (free, no ads, no analytics), light and dark, bounded Dynamic Type, works offline-light (screens lazy-load).

## Direction contract

THESIS: The front door is the app at work: real Groceries screens in iPhone frames on the same grouped-grey world prove "the list fills itself". It refuses the SaaS landing default: gradient hero, three equal feature cards, stat counters, testimonials.

OWN-WORLD: The Kitchen Companion as shipped: F2F2F7 / black grouped field, white / 1C1C1E inset groups at 20px, Basket Green as the only tap colour, SF text-style ladder, Lucide glyphs in category colours, capsule buttons. The one new object is a device frame: 44px continuous corners, near-black bezel, Float shadow, holding real light or dark screenshots that follow the visitor's theme.

STORY: In one viewport the visitor learns Groceries is a shared grocery list that keeps itself up to date from quick taps; four real screens make each point concrete; they tap Create Account (or Sign In), and on iPhone Safari they learn to add it to the Home Screen.

FIRST VIEWPORT: Mobile: app icon 64px under the safe area, Large Title "Groceries", Title 1 pitch "The grocery list that fills itself.", one Body line; below, the List screen in a device frame, cut off by a floating glass action bar in the thumb zone holding filled "Create Account" and plain "Sign In". Desktop (900px and up): two columns, text and inline buttons left, device right.

FORM: Pinned by the owner, no roll. seed: none (pinned) "Welcome first, then sign in", "Richer, with app screenshots", app name "Groceries". Signature moment: the hero device settles into place once on load (ease-ios rise from already visible); on phones the action bar floats as glass in the thumb zone over the scroll and steps aside when the closing call to action arrives; feature rows stay still.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Notes

- Desktop (900px and up) only: the hero heading steps up to 2.75rem and feature headings to Large Title, a deliberate Persuade-only display step above the iOS ladder; phones stay on the ladder. Below 900px it is one column with the floating bar; from 900px the hero and every feature row share one grid (text column plus a 300px phone column) so the frames line up.
- First viewport as built: a 56px icon with a Title 3 "Groceries" wordmark beside it, and the pitch promoted to Large Title. Swapped from the planned 64px icon over a Large Title name because the pitch is the line a visitor should remember; the name is already in the tab title and the icon.
- Frame corners scale with the frame (14% of its width, about 37px at 264px and 42px at 300px) rather than a fixed 44px, so the bezel keeps its proportions at every size.
- Sample data uses made-up stores and brands (Warehouse Club, Corner Market, Hillside Dairy, Sunny Acres, Oven Fresh) so no real company appears on the page.
- No concept-seed roll: the owner pinned the direction (name, welcome first, richer with real screenshots), so FORM records seed: none (pinned).

## Unresolved

- Indexing: the welcome, Privacy and Terms routes are indexable; everything else stays noindex.
