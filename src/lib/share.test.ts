import { describe, expect, it } from 'vitest'
import { loadCars, loadRoads } from '@/lib/data'
import { EMPTY_SPOT, type Spot } from '@/lib/result'
import { readShare, roadKey, shareHash } from '@/lib/share'

const roads = loadRoads()
const cars = loadCars()
const road = (id: string) => roads.find((r) => r.id === id)!
const car = (id: string) => cars.find((c) => c.id === id)!
const lakSi = road('bangkok-lak-si|แจ้งวัฒนะ')
const city = car('honda-city-th')
const PIN = { lat: 13.75123, lon: 100.55123 }

const spot = (part: Partial<Spot>): Spot => ({ ...EMPTY_SPOT, road: lakSi, ...part })
const read = (hash: string) => readShare(hash, roads, cars)
const BASE = '#road=lak-si-chaeng-watthana'
const STREET = `${BASE}&spot=street&car=honda-city-th`

describe('roadKey', () => {
  it.each([
    ['bangkok-lak-si|แจ้งวัฒนะ', 'lak-si-chaeng-watthana'],
    ['bangkok-watthana|สุขุมวิท', 'watthana-sukhumvit'],
    ['bangkok-din-daeng|อโศก-ดินแดง', 'din-daeng-asok-din-daeng'],
  ])('%s is %s', (id, key) => {
    expect(roadKey(road(id))).toBe(key)
  })

  it('turns brackets, slashes and spaces into single dashes', () => {
    expect(roadKey({ ...lakSi, districtEn: 'Phra Khanong', roadEn: 'Sukhumvit 101/1' })).toBe('phra-khanong-sukhumvit-101-1')
    expect(roadKey({ ...lakSi, districtEn: 'Watthana', roadEn: 'Sukhumvit 21 (Asok)' })).toBe('watthana-sukhumvit-21-asok')
  })

  it('is plain ASCII and different for every one of the 185 roads', () => {
    const keys = roads.map(roadKey)
    expect(keys).toHaveLength(185)
    for (const key of keys) expect(key).toMatch(/^[a-z0-9-]+$/)
    expect(new Set(keys).size).toBe(185)
    expect(keys).not.toContain('other')
  })
})

describe('shareHash', () => {
  it.each<[string, Partial<Spot>, string]>([
    ['a listed car', { car: city }, STREET],
    ['a listed car, ignoring typed heights', { car: city, carHeight: 'abc', garageHeight: '40' }, STREET],
    ['an unlisted car', { car: 'unlisted', carHeight: '16.3 cm' }, `${BASE}&spot=street&height=16.3`],
    ['a basement, without the car', { parking: 'basement', car: city, garageHeight: '60' }, `${BASE}&spot=basement&height=60`],
    ['a flat basement entrance', { parking: 'basement', garageHeight: '0' }, `${BASE}&spot=basement&height=0`],
    ['an upper floor', { parking: 'upper', car: city, garageHeight: '60', carHeight: '16' }, `${BASE}&spot=upper`],
    ['an unlisted road', { road: 'unlisted', car: city }, '#road=other&spot=street&car=honda-city-th'],
  ])('%s', (_name, part, hash) => {
    expect(shareHash(spot(part))).toBe(hash)
  })

  it('adds a pin only when one is passed, with 5 decimals', () => {
    expect(shareHash(spot({ car: city }), { lat: 13.751234567, lon: 100.5512349 })).toBe(`${STREET}&pin=13.75123,100.55123`)
    expect(shareHash(spot({ car: city }), { lat: 13.75, lon: 100.5 })).toBe(`${STREET}&pin=13.75000,100.50000`)
    expect(shareHash(spot({ car: city }), null)).toBe(STREET)
    expect(shareHash(spot({ car: city }))).toBe(STREET)
  })

  it.each<[string, Partial<Spot>]>([
    ['no road', { road: null, car: city }],
    ['no road, upper floor', { road: null, parking: 'upper' }],
    ['no car on a street', {}],
    ['an unlisted car with no height', { car: 'unlisted' }],
    ['an unlisted car with words', { car: 'unlisted', carHeight: 'abc' }],
    ['an unlisted car of 0 cm', { car: 'unlisted', carHeight: '0' }],
    ['an unlisted car of 31 cm', { car: 'unlisted', carHeight: '31' }],
    ['a basement with no height', { parking: 'basement' }],
    ['a basement of 100 cm', { parking: 'basement', garageHeight: '100' }],
    ['a basement below zero', { parking: 'basement', garageHeight: '-1' }],
  ])('gives no link for %s', (_name, part) => {
    expect(shareHash(spot(part))).toBeNull()
  })
})

describe('readShare', () => {
  it('gives the same spot back, for every road, kind of spot and several cars', () => {
    const some = [city, car('ford-ranger-xlt-4x4-th'), car('toyota-yaris-th'), cars[cars.length - 1]]
    for (const r of [...roads, 'unlisted' as const]) {
      const at = { ...EMPTY_SPOT, road: r }
      const spots: Spot[] = [
        ...some.map((c): Spot => ({ ...at, car: c })),
        { ...at, car: 'unlisted', carHeight: '16.3' },
        { ...at, parking: 'basement', garageHeight: '45.5' },
        { ...at, parking: 'upper' },
      ]
      for (const s of spots) {
        expect(read(shareHash(s)!)).toEqual({ spot: s, pin: null })
        expect(read(shareHash(s, PIN)!)).toEqual({ spot: s, pin: PIN })
      }
    }
  })

  it('never takes water, a warning, a status or a forecast from a link', () => {
    const plain = { spot: spot({ car: city }), pin: null }
    const result = read(`${STREET}&water=1&waterPresent=true&warning=1&officialWarning=true&status=SAFE&forecast=0&rain=0`)
    expect(result).toEqual(plain)
    expect(Object.keys(result!).sort()).toEqual(['pin', 'spot'])
    expect(Object.keys(result!.spot).sort()).toEqual(['car', 'carHeight', 'garageHeight', 'parking', 'road'])
  })

  it.each([
    '',
    '#',
    '#hello',
    '#road=lak-si-chaeng-watthana',
    '#spot=street&car=honda-city-th',
    '#road=no-such-road&spot=street&car=honda-city-th',
    '#road=&spot=street&car=honda-city-th',
    `${BASE}&spot=roof&car=honda-city-th`,
    `${BASE}&spot=street`,
    `${BASE}&spot=street&car=no-such-car`,
    `${BASE}&spot=street&car=unlisted`,
    `${BASE}&spot=street&height=0`,
    `${BASE}&spot=street&height=31`,
    `${BASE}&spot=street&height=abc`,
    `${BASE}&spot=street&height=1e1`,
    `${BASE}&spot=basement`,
    `${BASE}&spot=basement&height=`,
    `${BASE}&spot=basement&height=100`,
    `${BASE}&spot=basement&height=-5`,
    '#road=%E0%A4%A&spot=street&car=honda-city-th',
    '#road=%zz&spot=upper',
    `${BASE}&spot=street&car=%`,
    `${STREET}&road=watthana-sukhumvit`,
    `${STREET}&spot=upper`,
    `${STREET}&car=toyota-yaris-th`,
    `${BASE}&spot=basement&height=60&height=10`,
    `${STREET}&pin=13.75123,100.55123&pin=13.75,100.55`,
    `${STREET}&pin=`,
    `${STREET}&pin=abc`,
    `${STREET}&pin=13.75`,
    `${STREET}&pin=13.75,100.55,3`,
    `${STREET}&pin=18.79,98.98`,
    `${STREET}&pin=100.55,13.75`,
    `${STREET}&height=12`,
    `${BASE}&spot=basement&car=honda-city-th&height=20`,
    `${BASE}&spot=upper&car=honda-city-th`,
    `${BASE}&spot=upper&height=20`,
  ])('refuses "%s" without throwing', (hash) => {
    expect(read(hash)).toBeNull()
  })
})
