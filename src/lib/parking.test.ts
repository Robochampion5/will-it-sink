import { describe, expect, it } from 'vitest'
import { loadParking, loadRoads } from '@/lib/data'
import { loadRoadLines } from '@/lib/roadLines'
import { distanceText, findSafeParking } from '@/lib/parking'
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
  const places = [1500, 300, 1200, 600, 900].map((m) => place(`${m}`, m))

  it('gives 3 by default', () => {
    expect(ids(places)).toEqual(['300', '600', '900'])
  })

  it('takes a custom limit', () => {
    expect(ids(places, 1)).toEqual(['300'])
    expect(ids(places, 5)).toEqual(['300', '600', '900', '1200', '1500'])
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

describe('the same place twice', () => {
  it.each([
    [199, ['a']],
    [201, ['a', 'b']],
  ])('car parks %s m apart give %j', (apart, expected) => {
    expect(ids([garage('a', 1000), garage('b', 1000 + apart)])).toEqual(expected)
  })

  it('compares with the car parks already chosen, not with the skipped ones', () => {
    expect(ids([garage('a', 1000), garage('skipped', 1150), garage('b', 1300)])).toEqual(['a', 'b'])
  })

  it('keeps the multi-storey, not a nearer open car park beside it', () => {
    expect(ids([place('open', 900), garage('garage', 1000)])).toEqual(['garage'])
  })

  it('fills the free place with the next one, or gives fewer', () => {
    const places = [garage('a', 1000), garage('b', 1050), garage('c', 1100), place('d', 2000)]
    expect(ids(places)).toEqual(['a', 'd'])
    expect(ids([...places, place('e', 3000)])).toEqual(['a', 'd', 'e'])
  })
})

describe('shown name', () => {
  const names = (places: ParkingPlace[]) => findSafeParking(from, places).map((p) => p.shownName)

  it('is the English name, or the kind and the road', () => {
    expect(
      names([
        garage('1', 300, { nameEn: 'Central Garage', nearRoadEn: 'Si Lom' }),
        garage('2', 600, { name: 'ที่จอดรถ', nearRoadEn: 'Si Lom' }),
        place('3', 900),
      ]),
    ).toEqual(['Central Garage', 'Multi-storey car park near Si Lom', 'Open car park'])
  })

  it('has the distance when two places would look the same', () => {
    const places = [garage('1', 300), garage('2', 600), garage('3', 900, { nearRoadEn: 'Si Lom' })]
    expect(names(places)).toEqual([
      'Multi-storey car park (300 m away)',
      'Multi-storey car park (600 m away)',
      'Multi-storey car park near Si Lom',
    ])
  })

  it('has no distance when the other place with that name is not suggested', () => {
    expect(names([garage('1', 300), garage('skipped', 350)])).toEqual(['Multi-storey car park'])
  })
})

describe('distance text', () => {
  const texts = (places: ParkingPlace[]) => findSafeParking(from, places).map((place) => distanceText(place))

  it.each([
    [20, 'about 100 m away'],
    [366, 'about 400 m away'],
    [949, 'about 900 m away'],
    [951, 'about 1.0 km away'],
    [1234, 'about 1.2 km away'],
  ])('for %s m is "%s"', (metres, text) => {
    expect(texts([garage('g', metres)])).toEqual([text])
  })

  it('is left out only under a name that already has the distance', () => {
    const places = [garage('1', 300), garage('2', 600), garage('3', 900, { nearRoadEn: 'Si Lom' })]
    expect(texts(places)).toEqual([null, null, 'about 900 m away'])
  })

  it('stays when the real name only looks like it has one', () => {
    expect(texts([garage('g', 400, { nameEn: 'Garage (50 m away)' })])).toEqual(['about 400 m away'])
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

// Flat-map distance, worked out separately from the code under test.
const metresApart = (a: ParkingPlace, b: ParkingPlace) =>
  Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((13.75 * Math.PI) / 180)) * METRES_PER_DEGREE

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
      if (new Set(found.map((p) => p.shownName)).size < found.length) violations.push(`${road.id} repeats a name`)
      if (found.some((p) => /[\u0e00-\u0e7f]/.test(p.shownName))) violations.push(`${road.id} shows Thai`)
      found.forEach((p, i) => {
        if (found.slice(i + 1).some((other) => metresApart(p, other) <= 200)) violations.push(`${road.id} repeats ${p.id}`)
      })
    }
    expect(violations).toEqual([])
    expect(results).toBeGreaterThan(0)
  })
})

// Works out the distance again from the lines on our map.
it('never suggests an open car park within 100 m of a road that has flooded, even once', () => {
  const metresTo = (p: ParkingPlace, [a, b]: [[number, number], [number, number]]) => {
    const [ax, ay, bx, by] = [a, b].flatMap(([lat, lon]) => [
      (lon - p.lon) * Math.cos((13.75 * Math.PI) / 180) * METRES_PER_DEGREE,
      (lat - p.lat) * METRES_PER_DEGREE,
    ])
    const [dx, dy] = [bx - ax, by - ay]
    const along = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)))
    return Math.hypot(ax + along * dx, ay + along * dy)
  }
  const segments = Object.values(loadRoadLines()).flat().flatMap((line) => line.slice(1).map((b, i): [[number, number], [number, number]] => [line[i], b]))
  const places = loadParking()
  const suggested = new Map(loadRoads().flatMap((road) => findSafeParking(road, places)).filter((p) => !p.multistorey).map((p) => [p.id, p]))
  expect(suggested.size).toBeGreaterThan(0)
  // The lines on the map may be 3 m off, plus 1 m of rounding.
  expect([...suggested.values()].filter((p) => segments.some((s) => metresTo(p, s) < 96)).map((p) => p.id)).toEqual([])
})
