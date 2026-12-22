import { describe, expect, it } from 'vitest'
import { formatCm, heightMessages, readHeight, type HeightKind, type HeightReading } from '@/lib/height'

const ok = (limitCm: number) => ({ limitCm, problem: null, suggestCm: null })
const missing = { limitCm: null, problem: 'missing', suggestCm: null }
const invalid: HeightReading = { limitCm: null, problem: 'invalid', suggestCm: null }
const tooHigh = (suggestCm: number | null): HeightReading => ({ limitCm: null, problem: 'too-high', suggestCm })

const kinds: HeightKind[] = ['garage', 'car']
const notACar =
  "That's higher than the cars we know. Measure from the road to the lowest part under the car, not the door."
const cannot = "We can't check entrances of 1 metre or higher."

describe.each(kinds)('readHeight for the %s', (kind) => {
  it.each([
    ['', missing],
    ['   ', missing],
    ['abc', invalid],
    ['16,3', invalid],
    ['1e1', invalid],
    ['-5', invalid],
    ['20', ok(20)],
    [' 20 ', ok(20)],
    ['16.3', ok(16.3)],
    ['16.', ok(16)],
    ['.5', ok(0.5)],
    ['.', invalid],
    ['16.39', ok(16.3)],
    ['30', ok(30)],
    ['100', tooHigh(10)],
    ['163', tooHigh(16.3)],
    ['200', tooHigh(20)],
    ['163.9', tooHigh(16.3)],
    ['300', tooHigh(30)],
    ['1630', tooHigh(null)],
  ])('reads "%s"', (text, reading) => {
    expect(readHeight(text, kind)).toEqual(reading)
  })
})

describe('readHeight for one kind only', () => {
  it.each<[HeightKind, string, HeightReading]>([
    ['garage', '30.1', ok(30.1)],
    ['garage', '99.9', ok(99.9)],
    ['garage', '99.99', ok(99.9)],
    ['garage', '450', tooHigh(45)],
    ['garage', '999.9', tooHigh(99.9)],
    ['garage', '0.04', ok(0)],
    ['car', '30.1', tooHigh(null)],
    ['car', '99.99', tooHigh(null)],
    ['car', '301', tooHigh(null)],
    ['car', '450', tooHigh(null)],
    ['car', '0.04', invalid],
    ['car', '0.1', ok(0.1)],
  ])('for the %s, reads "%s"', (kind, text, reading) => {
    expect(readHeight(text, kind)).toEqual(reading)
  })
})

describe('a height of 0', () => {
  it('is a flat garage entrance, but not a car', () => {
    expect(readHeight('0', 'garage')).toEqual(ok(0))
    expect(readHeight('0', 'car')).toEqual(invalid)
  })
})

describe('heightMessages', () => {
  it.each<[HeightKind, string, string[]]>([
    ['garage', '20', ['Your garage entrance: 20 cm']],
    ['garage', '0', ['Your garage entrance: 0 cm']],
    ['car', '16.3', ['Underside of your car: 16.3 cm']],
    ['garage', '', ["Measure from the road to the top of the hump or barrier. If it's flat, enter 0."]],
    ['car', '', ['Your handbook calls it ground clearance.']],
    ['garage', 'abc', ['Enter a number in centimetres, such as 20.']],
    ['car', '0', ['Enter a number in centimetres, such as 16.3.']],
    ['garage', '200', ["That's over 1 metre. Did you mean 20 cm?", cannot]],
    ['garage', '163', ["That's over 1 metre. Did you mean 16.3 cm?", cannot]],
    ['garage', '100', ["That's 1 metre. Did you mean 10 cm?", cannot]],
    ['garage', '100 cm', ["That's 1 metre. Did you mean 10 cm?", cannot]],
    ['garage', '1630', ["That's over 1 metre. Enter the height in centimetres.", cannot]],
    ['car', '200', ["That's over 1 metre. Did you mean 20 cm?"]],
    ['car', '100', ["That's 1 metre. Did you mean 10 cm?"]],
    ['garage', '999.9', ["That's over 1 metre. Did you mean 99.9 cm?", cannot]],
    ['garage', '99.99', ['Your garage entrance: 99.9 cm']],
    ['car', '30', ['Underside of your car: 30 cm']],
    ['car', '45', [notACar]],
    ['car', '450', [notACar]],
    ['car', '1630', [notACar]],
  ])('for the %s, "%s"', (kind, text, lines) => {
    expect(heightMessages(readHeight(text, kind), kind, text)).toEqual(lines)
  })
})

describe('formatCm', () => {
  it.each([
    [13.5, '13.5 cm'],
    [20, '20 cm'],
    [0, '0 cm'],
    [16.25001, '16.3 cm'],
  ])('writes %s as %s', (cm, text) => {
    expect(formatCm(cm)).toBe(text)
  })
})

it.each(['20 cm', '20cm', '20 CM'])('reads "%s" as 20', (text) => {
  expect(readHeight(text, 'garage').limitCm).toBe(20)
})
