// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadCars } from '@/lib/data'
import { forgetCar, rememberCar, rememberedCar } from '@/lib/rememberCar'
import '../../tests/jsdomStorage'

const cars = loadCars()
const city = cars.find((c) => c.id === 'honda-city-th')!
const KEY = 'will-it-sink-car'
const real = Object.getOwnPropertyDescriptor(window, 'localStorage')!

beforeEach(() => localStorage.clear())
afterEach(() => {
  Object.defineProperty(window, 'localStorage', real)
  vi.restoreAllMocks()
})

describe('the remembered car', () => {
  it('is kept as the car id and nothing else', () => {
    rememberCar(city)
    expect(localStorage.getItem(KEY)).toBe('honda-city-th')
    expect(localStorage.length).toBe(1)
    expect(rememberedCar(cars)).toEqual(city)
  })

  it.each([['an unlisted car', 'unlisted' as const], ['no car', null]])('is removed by %s', (_name, choice) => {
    rememberCar(city)
    rememberCar(choice)
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(rememberedCar(cars)).toBeNull()
  })

  it('is removed by forgetCar', () => {
    rememberCar(city)
    forgetCar()
    expect(localStorage.length).toBe(0)
    expect(rememberedCar(cars)).toBeNull()
  })

  it.each(['no-such-car', '', 'unlisted', '{"id":"honda-city-th"}'])('is null when storage holds "%s"', (value) => {
    localStorage.setItem(KEY, value)
    expect(rememberedCar(cars)).toBeNull()
  })

  const fail = () => {
    throw new DOMException('no', 'SecurityError')
  }
  it.each<[string, PropertyDescriptor]>([
    ['reading localStorage throws', { get: fail }],
    ['localStorage is undefined', { value: undefined }],
    ['every call throws', { value: { getItem: fail, setItem: fail, removeItem: fail } }],
  ])('does nothing when %s', (_name, descriptor) => {
    Object.defineProperty(window, 'localStorage', { configurable: true, ...descriptor })
    expect(rememberedCar(cars)).toBeNull()
    expect(() => rememberCar(city)).not.toThrow()
    expect(() => rememberCar(null)).not.toThrow()
    expect(() => forgetCar()).not.toThrow()
  })
})
