# Changelog

## 0.1.0-alpha (2026-12-22)

First alpha release. Groceries keeps an estimated inventory for a household, learns how fast each item gets used and builds the shopping list for the weekly trip. Live at https://app.grocerytrack.workers.dev.

### Households
- Admins approve who joins, and each household has a member cap (#4, #5)

### Estimates and the list
- Estimates remember what was used before a purchase (#2)
- "All gone" logged before a purchase lands gets the right date (#14)
- Items that are close to running out stay on the list and get asked about (#13)
- Plainer wording: "about 4 more weeks", and "Plenty" means at least enough (#16, #17)

### Items
- Adding or editing an item is one database call, and sizes other members added are kept (#18, #19)
- The item form stays open when adding fails (#6)

### Sign-in and safety
- Rate limits, household caps and bounds in the database (#3)
- Tighter sign-in limits and a Turnstile robot check on sign-in, sign-up and code emails (#7, #11, #12)

### iPhone app
- The installed app picks up new versions right away (#8)
- Moved to app.grocerytrack.workers.dev (#9, #10)
- Skeleton loading screen and iPhone launch images (#28)
- Accessibility fixes, a darker green in light mode, Reduce Motion support and no cut-off labels with big text (#25, #26, #27, #29)

### Website and repo
- Welcome page, Privacy Policy and Terms of Use, open to search engines (#20, #21, #23, #24)
- Repo ready to go public, with a full README and screenshots (#30, #31, #32)
