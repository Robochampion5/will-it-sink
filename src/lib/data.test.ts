import { describe, expect, it } from 'vitest'
import { checkCars, checkParking, checkRoads, loadCars, loadParking, loadRoads } from '@/lib/data'

const uniqueIds = (rows: { id: string }[]) => new Set(rows.map((row) => row.id)).size

describe('roads', () => {
  it('loads 185 unique roads, 105 of them with 3 or more flood days', () => {
    const roads = loadRoads()
    expect(roads).toHaveLength(185)
    expect(uniqueIds(roads)).toBe(185)
    expect(roads.filter((road) => road.floodDays >= 3)).toHaveLength(105)
  })

  it('has 41 flood days on Chaeng Watthana in Lak Si, 30 of them at 13.4 cm or more', () => {
    const road = loadRoads().find((r) => r.id === 'bangkok-lak-si|แจ้งวัฒนะ')
    expect(road?.floodDays).toBe(41)
    expect(road?.floods.filter((flood) => flood.depthCm >= 13.4)).toHaveLength(30)
  })
})

describe('English only', () => {
  const thai = /[\u0e00-\u0e7f]/

  it('gives every road an English name, different from the others in its district', () => {
    const roads = loadRoads()
    expect(roads.filter((road) => !road.roadEn || thai.test(road.roadEn))).toEqual([])
    expect(new Set(roads.map((road) => `${road.districtSlug}|${road.roadEn}`)).size).toBe(185)
  })

  it.each([
    ['Asok Montri', 'Sukhumvit 21 (Asok)', ['Khlong Toei', 'Watthana']],
    ['New Phetchaburi', 'Phetchaburi', ['Huai Khwang', 'Ratchathewi']],
    ['Udom Suk', 'Sukhumvit 103 (Udom Suk)', ['Bang Na', 'Prawet']],
  ])('finds a merged road by its old name, %s', (oldName, roadEn, districts) => {
    const found = loadRoads().filter((road) => road.searchNames.includes(oldName))
    expect([...new Set(found.map((road) => road.roadEn))]).toEqual([roadEn])
    expect(found.map((road) => road.districtEn).sort()).toEqual(districts)
  })

  it('has no Thai letters in a car park nameEn or nearRoadEn', () => {
    expect(loadParking().filter((place) => thai.test(`${place.nameEn}${place.nearRoadEn}`))).toEqual([])
  })
})

describe('safety', () => {
  it('plans for 30 cm on Vibhavadi Rangsit in Don Mueang, where only 10 cm is on record', () => {
    const road = loadRoads().find((r) => r.id === 'bangkok-don-mueang|วิภาวดีรังสิต')
    expect([road?.worstCm, road?.planWorstCm]).toEqual([10, 30])
  })

  it('has no street with 3 or more flood days where a listed car clears the plan-for depth', () => {
    const tallestCm = Math.max(...loadCars().map((car) => car.clearanceMm)) / 10
    const roads = loadRoads().filter((road) => road.floodDays >= 3)
    expect(roads).toHaveLength(105)
    expect(roads.filter((road) => !(road.planWorstCm + 10 >= tallestCm))).toEqual([])
  })
})

describe('cars', () => {
  it('loads cars with unique ids, at least 25 of them sold in Thailand', () => {
    const cars = loadCars()
    expect(uniqueIds(cars)).toBe(cars.length)
    expect(cars.filter((car) => car.market === 'TH').length).toBeGreaterThanOrEqual(25)
  })

  it('has an https source and a clearance of 100 to 300 mm for every car', () => {
    const wrong = loadCars().filter(
      (car) => !car.sourceUrl.startsWith('https://') || !(car.clearanceMm >= 100 && car.clearanceMm <= 300),
    )
    expect(wrong).toEqual([])
  })
})

describe('parking', () => {
  it('loads places with unique ids, some of them multi-storey', () => {
    const places = loadParking()
    expect(uniqueIds(places)).toBe(places.length)
    expect(places.some((place) => place.multistorey)).toBe(true)
  })
})

describe('bad data throws and names the record', () => {
  const road = {
    id: 'road-a', roadEn: 'Road A', searchNames: [], floodDays: 2, worstCm: 20, planWorstCm: 30, lat: 13.7, lon: 100.5,
    floods: [{ date: '2024-01-01', depthCm: 10 }, { date: '2024-01-02', depthCm: 20 }],
  }
  const car = { id: 'car-a', clearanceMm: 160, sourceUrl: 'https://example.com' }
  const place = { id: 'place-a', nameEn: null, nearRoadEn: 'Road A', lat: 13.7, lon: 100.5, multistorey: true, metresFromFloodRoad: null }

  it('accepts the good records the bad ones are made from', () => {
    expect(checkRoads([road])).toEqual([road])
    expect(checkCars([car])).toEqual([car])
    expect(checkParking([place])).toEqual([place])
  })

  it.each([
    ['floodDays differs from floods', { floodDays: 3 }, /road-a.*floodDays/],
    ['no floods', { floodDays: 0, floods: [] }, /road-a.*floodDays/],
    ['floods missing', { floods: undefined }, /road-a.*floodDays/],
    ['the same date twice', { floods: [road.floods[1], road.floods[1]] }, /road-a.*date/],
    ['zero depth', { floods: [{ date: '2024-01-01', depthCm: 0 }, road.floods[1]] }, /road-a.*depth/],
    ['depth as text', { floods: [{ date: '2024-01-01', depthCm: '10' }, road.floods[1]] }, /road-a.*depth/],
    ['worstCm too low', { worstCm: 10 }, /road-a.*worstCm/],
    ['worstCm missing', { worstCm: undefined }, /road-a.*worstCm/],
    ['depths in metres', { worstCm: 0.2, floods: [{ date: '2024-01-01', depthCm: 0.1 }, { date: '2024-01-02', depthCm: 0.2 }] }, /road-a.*depth/],
    ['searchNames missing', { searchNames: undefined }, /road-a.*searchNames/],
    ['English name missing', { roadEn: null }, /road-a.*English/],
    ['Thai letters in the English name', { roadEn: 'ถนน A' }, /road-a.*English/],
    ['planWorstCm missing', { planWorstCm: undefined }, /road-a.*planWorstCm/],
    ['planWorstCm below the worst flood', { planWorstCm: 10 }, /road-a.*planWorstCm/],
    ['no position', { lat: null }, /road-a.*lat/],
    ['lat and lon swapped', { lat: 100.5, lon: 13.7 }, /road-a.*lat/],
  ])('road: %s', (_name, change, message) => {
    expect(() => checkRoads([{ ...road, ...change }])).toThrow(message)
  })

  it.each([
    ['clearance NaN', { clearanceMm: NaN }, /car-a.*clearanceMm/],
    ['clearance Infinity', { clearanceMm: Infinity }, /car-a.*clearanceMm/],
    ['clearance negative', { clearanceMm: -160 }, /car-a.*clearanceMm/],
    ['clearance ten times too big', { clearanceMm: 1600 }, /car-a.*clearanceMm/],
    ['clearance in cm', { clearanceMm: 16 }, /car-a.*clearanceMm/],
    ['source not https', { sourceUrl: 'http://example.com' }, /car-a.*https/],
    ['source missing', { sourceUrl: undefined }, /car-a.*https/],
  ])('car: %s', (_name, change, message) => {
    expect(() => checkCars([{ ...car, ...change }])).toThrow(message)
  })

  it.each([
    ['Thai letters in nameEn', { nameEn: 'ลานจอดรถ' }, /place-a.*English/],
    ['empty nameEn', { nameEn: '' }, /place-a.*English/],
    ['nearRoadEn missing', { nearRoadEn: undefined }, /place-a.*English/],
    ['multistorey as text', { multistorey: 'false' }, /place-a.*multistorey/],
    ['flood road distance missing', { metresFromFloodRoad: undefined }, /place-a.*metresFromFloodRoad/],
    ['no position', { lon: NaN }, /place-a.*lon/],
  ])('parking: %s', (_name, change, message) => {
    expect(() => checkParking([{ ...place, ...change }])).toThrow(message)
  })

  it('duplicate id, missing id, empty file, not a list', () => {
    expect(() => checkRoads([road, road])).toThrow(/duplicate id.*road-a/)
    expect(() => checkCars([car, car])).toThrow(/duplicate id.*car-a/)
    expect(() => checkParking([place, place])).toThrow(/duplicate id.*place-a/)
    expect(() => checkCars([car, null])).toThrow(/cars\.json.*record 1/)
    expect(() => checkRoads([])).toThrow(/roads\.json/)
    expect(() => checkRoads({})).toThrow(/roads\.json/)
  })
})
