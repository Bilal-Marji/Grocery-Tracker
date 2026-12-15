// Starter staples offered during setup (user-confirmed groups: Dairy & eggs, Bread & produce).
// Common Canadian package sizes; everything is editable afterwards.

export type BaseUnit = 'count' | 'g' | 'ml'
export type Location = 'fridge' | 'freezer' | 'pantry' | 'other'
export type TrackingMode = 'counted' | 'estimated'
export type Importance = 'essential' | 'normal' | 'optional'

export interface StapleTemplate {
  key: string
  name: string
  group: 'Dairy & eggs' | 'Bread & produce'
  location: Location
  baseUnit: BaseUnit
  trackingMode: TrackingMode
  importance: Importance
  perishable: boolean
  shelfLifeDays: number | null
  packageLabel: string
  packageQty: number
}

export const STAPLES: StapleTemplate[] = [
  { key: 'milk', name: 'Milk', group: 'Dairy & eggs', location: 'fridge', baseUnit: 'ml', trackingMode: 'estimated', importance: 'essential', perishable: true, shelfLifeDays: 10, packageLabel: '2 L carton', packageQty: 2000 },
  { key: 'eggs', name: 'Eggs', group: 'Dairy & eggs', location: 'fridge', baseUnit: 'count', trackingMode: 'counted', importance: 'essential', perishable: true, shelfLifeDays: 28, packageLabel: 'Dozen', packageQty: 12 },
  { key: 'butter', name: 'Butter', group: 'Dairy & eggs', location: 'fridge', baseUnit: 'g', trackingMode: 'estimated', importance: 'normal', perishable: true, shelfLifeDays: 60, packageLabel: '454 g block', packageQty: 454 },
  { key: 'cheese', name: 'Cheese', group: 'Dairy & eggs', location: 'fridge', baseUnit: 'g', trackingMode: 'estimated', importance: 'normal', perishable: true, shelfLifeDays: 30, packageLabel: '400 g block', packageQty: 400 },
  { key: 'bread', name: 'Bread', group: 'Bread & produce', location: 'pantry', baseUnit: 'count', trackingMode: 'estimated', importance: 'essential', perishable: true, shelfLifeDays: 6, packageLabel: 'Loaf', packageQty: 1 },
  { key: 'lemons', name: 'Lemons', group: 'Bread & produce', location: 'fridge', baseUnit: 'count', trackingMode: 'counted', importance: 'normal', perishable: true, shelfLifeDays: 21, packageLabel: 'Lemon', packageQty: 1 },
  { key: 'bananas', name: 'Bananas', group: 'Bread & produce', location: 'pantry', baseUnit: 'count', trackingMode: 'counted', importance: 'normal', perishable: true, shelfLifeDays: 6, packageLabel: 'Bunch of 6', packageQty: 6 },
  { key: 'apples', name: 'Apples', group: 'Bread & produce', location: 'fridge', baseUnit: 'count', trackingMode: 'counted', importance: 'normal', perishable: true, shelfLifeDays: 30, packageLabel: '1.5 kg bag', packageQty: 8 },
]

export const LOCATION_LABEL: Record<Location, string> = {
  fridge: 'Fridge',
  freezer: 'Freezer',
  pantry: 'Pantry',
  other: 'Other',
}
