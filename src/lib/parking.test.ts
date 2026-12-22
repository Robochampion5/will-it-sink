import { describe, expect, it } from 'vitest'
import { loadParking, loadRoads } from '@/lib/data'
import { findSafeParking } from '@/lib/parking'
import type { ParkingPlace } from '@/lib/types'

const from = { lat: 13.75, lon: 100.55 }
const METRES_PER_DEGREE = 111_195

const place = (id: string, north: number, change: Partial<ParkingPlace> = {}): ParkingPlace => ({
  id,
  name: null,
  nameEn: null,
  nearRoadEn: null,
  lat: from.lat + north / METRES_PER_DEGREE,
  lon: from.lon,
  multistorey: false,
  metresFromFloodRoad: null,
  ...change,
})
const garage = (id: string, north: number, change: Partial<ParkingPlace> = {}) =>
  place(id, north, { multistorey: true, ...change })

const ids = (places: ParkingPlace[], limit?: number) => findSafeParking(from, places, limit).map((p) => p.id)

describe('how many', () => {
  const places = [500, 100, 400, 200, 300].map((m) => place(`${m}`, m))

  it('gives 3 by default', () => {
    expect(ids(places)).toEqual(['100', '200', '300'])
  })

  it('takes a custom limit', () => {
    expect(ids(places, 1)).toEqual(['100'])
    expect(ids(places, 5)).toEqual(['100', '200', '300', '400', '500'])
  })

  it('gives fewer when there are fewer', () => {
    expect(ids([place('only', 100)])).toEqual(['only'])
  })

  it('gives nothing for an empty list', () => {
    expect(findSafeParking(from, [])).toEqual([])
  })
})

describe('order', () => {
  it('puts a multi-storey 2 km away before an open car park 200 m away', () => {
    expect(ids([place('open', 200), garage('garage', 2000)])).toEqual(['garage', 'open'])
  })

  it('puts the nearest first within each kind', () => {
    const places = [place('o2', 600), garage('g2', 3000), place('o1', 100), garage('g1', 1000)]
    expect(ids(places, 4)).toEqual(['g1', 'g2', 'o1', 'o2'])
  })

  it('keeps every detail of the car park', () => {
    const named = garage('garage', 100, { nameEn: 'Central Garage', nearRoadEn: 'Silom' })
    expect(findSafeParking(from, [named])[0]).toMatchObject(named)
  })

  it('leaves the list it was given as it was', () => {
    const places = [place('open', 200), garage('far', 2000), garage('near', 1000), place('out', 6000)]
    const before = structuredClone(places)
    findSafeParking(from, places)
    expect(places).toEqual(before)
  })
})

describe('flood roads', () => {
  it.each([
    [0, []],
    [50, []],
    [100, []],
    [101, ['open']],
    [null, ['open']],
  ])('an open car park %s m from a flood road gives %j', (metresFromFloodRoad, expected) => {
    expect(ids([place('open', 200, { metresFromFloodRoad })])).toEqual(expected)
  })

  it('keeps a multi-storey 50 m from one', () => {
    expect(ids([garage('garage', 200, { metresFromFloodRoad: 50 })])).toEqual(['garage'])
  })
})

describe('distance', () => {
  it('leaves out anything beyond 5 km, even a multi-storey', () => {
    const places = [garage('far garage', 5100), place('far open', 5100), garage('in', 4900)]
    expect(ids(places)).toEqual(['in'])
  })

  it.each([
    ['latitude', { lat: from.lat + 0.01, lon: from.lon }, 1112],
    ['longitude', { lat: from.lat, lon: from.lon + 0.01 }, 1081],
  ])('is right within 1%% for 0.01 degrees of %s', (_, at, metres) => {
    const [found] = findSafeParking(from, [place('p', 0, at)])
    expect(Math.abs(found.distanceM - metres)).toBeLessThan(metres * 0.01)
  })

  it.each([
    { lat: NaN, lon: from.lon },
    { lat: from.lat, lon: NaN },
  ])('gives nothing from %o', (at) => {
    expect(findSafeParking(at, [place('open', 100), garage('garage', 100)])).toEqual([])
  })
})

describe('real car parks', () => {
  it('keeps the rules from every road', () => {
    const places = loadParking()
    const violations: string[] = []
    let results = 0
    for (const road of loadRoads()) {
      const found = findSafeParking(road, places)
      results += found.length
      found.forEach((p, i) => {
        const previous = found[i - 1]
        const broken =
          !(p.distanceM <= 5000) ||
          (!p.multistorey && p.metresFromFloodRoad !== null && p.metresFromFloodRoad <= 100) ||
          (previous && p.multistorey && !previous.multistorey) ||
          (previous && p.multistorey === previous.multistorey && p.distanceM < previous.distanceM)
        if (broken) violations.push(`${road.id} ${p.id}`)
      })
      if (found.length > 3) violations.push(`${road.id} has ${found.length}`)
    }
    expect(violations).toEqual([])
    expect(results).toBeGreaterThan(0)
  })
})
