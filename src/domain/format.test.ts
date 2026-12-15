import { describe, expect, it } from 'vitest'
import { formatBase, formatOnHand, formatPackages, parsePrice, skippedMessage } from './format'

describe('formatting', () => {
  it('formats base units', () => {
    expect(formatBase(600, 'ml')).toBe('600 ml')
    expect(formatBase(1500, 'ml')).toBe('1.5 L')
    expect(formatBase(454, 'g')).toBe('454 g')
    expect(formatBase(2000, 'g')).toBe('2 kg')
    expect(formatBase(7, 'count')).toBe('7')
  })

  it('describes stock on hand honestly', () => {
    expect(formatOnHand(null, 'ml', null)).toBe('Not sure yet')
    expect(formatOnHand(0, 'ml', null)).toBe('All gone')
    expect(formatOnHand(7, 'count', null)).toBe('7 left')
    expect(formatOnHand(2000, 'ml', { label: '2 L carton', qty: 2000 })).toBe('About 1 × 2 L carton')
    expect(formatOnHand(500, 'ml', { label: '2 L carton', qty: 2000 })).toBe('About 500 ml')
  })

  it('formats list quantities in packages', () => {
    expect(formatPackages(2, { label: 'Dozen', qty: 12 })).toBe('2 × Dozen')
    expect(formatPackages(3, null)).toBe('3')
  })

  it('parses prices typed on a phone', () => {
    expect(parsePrice('$5.49')).toBe(549)
    expect(parsePrice('5')).toBe(500)
    expect(parsePrice('  ')).toBeNull()
    expect(parsePrice('5.499')).toBeUndefined()
    expect(parsePrice('abc')).toBeUndefined()
  })
})

describe('formatting estimates', () => {
  it('marks guesses honestly', () => {
    expect(formatOnHand(5.6, 'count', null, true)).toBe('About 6 left')
    expect(formatOnHand(0, 'ml', null, true)).toBe('Probably out')
    expect(formatOnHand(0, 'ml', null, false)).toBe('All gone')
  })

  it('says "Not sure yet" instead of "NaN left" for a non-finite amount', () => {
    expect(formatOnHand(Number.NaN, 'count', null)).toBe('Not sure yet')
    expect(formatOnHand(Number.POSITIVE_INFINITY, 'ml', null, true)).toBe('Not sure yet')
  })
})

describe('staples that were already there', () => {
  it('says what was added and what was skipped, briefly', () => {
    expect(skippedMessage(6, ['Milk'])).toBe('Added 6 · already had Milk')
    expect(skippedMessage(4, ['Milk', 'Eggs'])).toBe('Added 4 · already had Milk and Eggs')
    expect(skippedMessage(2, ['Milk', 'Eggs', 'Bread', 'Butter'])).toBe('Added 2 · already had Milk, Eggs and 2 more')
    expect(skippedMessage(0, ['Milk'])).toBe('You already had that')
    expect(skippedMessage(0, ['Milk', 'Eggs'])).toBe('You already had all of those')
  })
})
