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

  it('explains a refused robot check', () => {
    for (const reason of ['no captcha_token found', 'timeout-or-duplicate', 'invalid-input-response']) {
      expect(friendlyError({ message: `captcha protection: request disallowed (${reason})` })).toMatch(/not a robot/)
    }
  })

  it('explains item save errors in plain words', () => {
    expect(friendlyError({ message: 'item not found' })).toMatch(/can't change that item/)
    expect(friendlyError({ message: 'an item needs a usual size' })).toMatch(/usual one/)
    expect(friendlyError({ message: 'new row for relation "package_size" violates check constraint "package_size_label_check"' })).toMatch(/40 characters/)
    expect(friendlyError({ message: 'new row for relation "item" violates check constraint "item_name_check"' })).toMatch(/60 characters/)
  })

  it('passes through a message it has no friendlier wording for', () => {
    expect(friendlyError(new Error('Something odd'))).toBe('Something odd')
  })
})
