import { describe, expect, it } from 'vitest'
import { friendlyError } from './errors'

describe('friendlyError', () => {
  it('explains a duplicate item name', () => {
    expect(friendlyError({ message: 'duplicate key value violates unique constraint "item_household_name_uq"' })).toBe(
      'You already have an item with that name.',
    )
  })

  it('never hands back an empty message, so a failure is never mistaken for success', () => {
    expect(friendlyError({ message: '' })).not.toBe('')
    expect(friendlyError({ message: '   ' })).not.toBe('')
    expect(friendlyError('')).not.toBe('')
  })

  it('passes through a message it has no friendlier wording for', () => {
    expect(friendlyError(new Error('Something odd'))).toBe('Something odd')
  })
})
