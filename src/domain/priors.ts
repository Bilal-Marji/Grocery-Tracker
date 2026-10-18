// Starting guesses: "how long does one package usually last?" for a household of 4.
// These are only day-one priors; real usage takes over within a few weeks (see forecast.ts).
import type { BaseUnit } from './staples'

interface Rule {
  match: RegExp
  days: number
}

// Ordered: first match wins. Days are for one typical package, 4 people.
const RULES: Rule[] = [
  { match: /milk|lait/i, days: 3 },
  { match: /egg/i, days: 6 },
  { match: /butter|margarine/i, days: 14 },
  { match: /yog(h)?urt/i, days: 4 },
  { match: /cheese/i, days: 7 },
  { match: /bread|loaf|bagel|bun|tortilla|pita/i, days: 3 },
  { match: /lemon|lime/i, days: 4 },
  { match: /banana/i, days: 4 },
  { match: /apple|orange|pear|clementine|mandarin/i, days: 7 },
  { match: /berr(y|ies)|grape/i, days: 3 },
  { match: /chicken|beef|pork|turkey|fish|salmon|meat/i, days: 4 },
  { match: /juice/i, days: 4 },
  { match: /coffee|tea/i, days: 21 },
  { match: /rice|pasta|flour|sugar|oats|cereal/i, days: 21 },
  { match: /oil|vinegar|sauce|ketchup|mustard|mayo|jam|honey|peanut/i, days: 30 },
]

export const LASTS_CHOICES = [1, 2, 3, 4, 5, 7, 10, 14, 21, 30, 60] as const

export interface PriorItem {
  name: string
  baseUnit: BaseUnit
  perishable: boolean
  shelfLifeDays: number | null
}

/** The smart default for one package, sized to the household. */
export function smartDaysPerPackage(item: PriorItem, peopleCount: number): number {
  const rule = RULES.find((r) => r.match.test(item.name))
  let days = rule?.days ?? (item.perishable ? 5 : 14)
  if (item.perishable && item.shelfLifeDays) days = Math.min(days, item.shelfLifeDays)
  const people = Math.min(20, Math.max(1, peopleCount))
  const scaled = (days * 4) / people
  return Math.max(1, Math.round(scaled * 2) / 2)
}

/** "about 3 days", "about a week", "about 2 weeks", "about a month". */
export function describeDays(days: number): string {
  if (days < 1.5) return 'about a day'
  if (days < 6.5) return `about ${Math.round(days)} days`
  if (days < 10) return 'about a week'
  if (days < 25) return `about ${Math.round(days / 7)} weeks`
  if (days < 45) return 'about a month'
  return `about ${Math.round(days / 30)} months`
}
