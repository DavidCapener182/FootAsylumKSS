import { describe, expect, it } from 'vitest'
import { toLocalDateTimeInput } from './local-time'

describe('incident date and time', () => {
  it.each([0, 6])('uses the device wall clock when the month index is %s', month => {
    const local = new Date(2026, month, 5, 13, 20)
    const expected = month === 6 ? '2026-07-05T13:20' : '2026-01-05T13:20'
    expect(toLocalDateTimeInput(local)).toBe(expected)
    expect(toLocalDateTimeInput(local.toISOString())).toBe(expected)
    expect(new Date(toLocalDateTimeInput(local)).toISOString()).toBe(local.toISOString())
  })

  it.each(['', null, undefined, 'missing', new Date(NaN)])('leaves %s blank instead of inventing a date', value => {
    expect(toLocalDateTimeInput(value)).toBe('')
  })
})
