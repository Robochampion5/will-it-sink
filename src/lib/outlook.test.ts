import { describe, expect, it } from 'vitest'
import { outlookFromRain } from '@/lib/outlook'

describe('outlook from forecast rain', () => {
  it.each([
    [0, 'LOW'],
    [4.9, 'LOW'],
    [5, 'WATCH'],
    [19.9, 'WATCH'],
    [20, 'HIGH'],
  ])('%s mm is %s', (mm, outlook) => {
    expect(outlookFromRain(mm, false)).toBe(outlook)
  })

  it.each([null, NaN, -1, Infinity])('is unknown at %s mm, never low', (mm) => {
    expect(outlookFromRain(mm, false)).toBe('UNKNOWN')
  })

  it.each([null, 0, 4.9, 5, 20, NaN, -1, Infinity])('is high with an official warning at %s mm', (mm) => {
    expect(outlookFromRain(mm, true)).toBe('HIGH')
  })
})
