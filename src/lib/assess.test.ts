import { describe, expect, it } from 'vitest'
import cases from '../../tests/fixtures/risk-cases.json'
import { assess, daysReached, limitFromCar, marginFor } from '@/lib/assess'
import { loadCars, loadRoads } from '@/lib/data'
import type { AssessInput, Car, Outlook, ParkingType, PlaceLevel, RoadRecord } from '@/lib/types'

const parkings: ParkingType[] = ['street', 'basement', 'upper']
const outlooks: Outlook[] = ['LOW', 'WATCH', 'HIGH', 'UNKNOWN']

const input = (change: Partial<AssessInput>): AssessInput => ({
  parking: 'basement',
  limitCm: 50,
  road: { floodDays: 5, planWorstCm: 20 },
  outlook: 'LOW',
  waterPresent: false,
  ...change,
})

const road = (id: string) => {
  const found = loadRoads().find((r) => r.id === id)
  if (!found) throw new Error(`no road ${id}`)
  return found
}

describe('fixture cases', () => {
  it('has all 17', () => {
    expect(cases).toHaveLength(17)
  })

  it.each(cases)('$name', (c) => {
    const result = assess({
      parking: c.parking as ParkingType,
      limitCm: c.limitCm,
      road: c.floodDays === 0 ? null : { floodDays: c.floodDays, planWorstCm: c.worstCm as number },
      outlook: c.outlook as Outlook,
      waterPresent: c.waterPresent,
    })
    expect([result.status, result.planForCm]).toEqual([c.status, c.planForCm])
  })
})

describe('limit', () => {
  it('turns a car clearance of 163 mm into 16.3 cm', () => {
    expect(limitFromCar({ clearanceMm: 163 } as Car)).toBe(16.3)
  })

  it.each([NaN, Infinity, -Infinity, 300, -0.1])('is not enough data at %s cm', (limitCm) => {
    expect(assess(input({ limitCm })).status).toBe('NOT_ENOUGH_DATA')
  })
})

describe('height typed in millimetres', () => {
  it('is never safe on the street, for any listed car', () => {
    const answers = loadCars().map((car) => assess(input({ parking: 'street', limitCm: car.clearanceMm })).status)
    expect(new Set(answers)).toEqual(new Set(['NOT_ENOUGH_DATA']))
  })

  it.each([
    ['street', 99.9, 'SAFE'],
    ['street', 100, 'NOT_ENOUGH_DATA'],
    ['basement', 99.9, 'SAFE'],
    ['basement', 100, 'NOT_ENOUGH_DATA'],
    ['basement', 200, 'NOT_ENOUGH_DATA'],
  ] as const)('treats a %s height of %s cm as %s', (parking, limitCm, status) => {
    expect(assess(input({ parking, limitCm })).status).toBe(status)
  })
})

describe('bad or missing input', () => {
  it.each([null, NaN, 0, -5])('treats a planWorstCm of %s as no record', (planWorstCm) => {
    const road = { floodDays: 5, planWorstCm: planWorstCm as number }
    expect(assess(input({ road })).status).toBe('NOT_ENOUGH_DATA')
  })

  it('stays away when it is unclear if there is water', () => {
    expect(assess(input({ waterPresent: undefined })).status).toBe('STAY_AWAY')
  })

  it('has no answer for a road with no record when the forecast is unavailable', () => {
    expect(assess(input({ road: null, outlook: 'UNKNOWN' })).status).toBe('NOT_ENOUGH_DATA')
  })
})

describe('margin', () => {
  it.each([
    [0, null],
    [1, 15],
    [2, 15],
    [3, 10],
    [41, 10],
  ])('for %i flood days is %s', (floodDays, margin) => {
    expect(marginFor(floodDays)).toBe(margin)
  })

  it('is reported in the answer', () => {
    expect(assess(input({ road: { floodDays: 2, planWorstCm: 20 } }))).toEqual({
      status: 'AT_RISK',
      planForCm: 35,
      marginCm: 15,
    })
    expect(assess(input({}))).toEqual({ status: 'SAFE', planForCm: 30, marginCm: 10 })
    expect(assess(input({ road: null }))).toEqual({ status: 'NOT_ENOUGH_DATA', planForCm: null, marginCm: null })
  })
})

describe('days reached', () => {
  const made = { floods: [10, 15, 15, 30].map((depthCm) => ({ depthCm })) } as RoadRecord

  it.each([
    [10, 4],
    [13.4, 3],
    [15, 3],
    [23.7, 1],
    [30.1, 0],
  ])('at a limit of %s cm is %i', (limitCm, days) => {
    expect(daysReached(made, limitCm)).toBe(days)
  })

  it.each([
    [13.5, 30],
    [18.7, 8],
    [23.5, 1],
  ])('on Chaeng Watthana in Lak Si at %s cm is %i', (limitCm, days) => {
    expect(daysReached(road('bangkok-lak-si|แจ้งวัฒนะ'), limitCm)).toBe(days)
  })
})

describe('safety sweep', () => {
  it('never breaks a safety rule', () => {
    const limits = [null, NaN, ...Array.from({ length: 61 }, (_, cm) => cm)]
    const roads = [
      null,
      ...[1, 2, 3, 4, 5].flatMap((floodDays) =>
        [5, 10, 20, 30, 45].map((planWorstCm) => ({ floodDays, planWorstCm })),
      ),
      { floodDays: 0, planWorstCm: 0 },
    ]
    const violations: string[] = []
    for (const parking of parkings)
      for (const outlook of outlooks)
        for (const limitCm of limits)
          for (const record of roads)
            for (const waterPresent of [true, false]) {
              const { status } = assess({ parking, limitCm, road: record, outlook, waterPresent })
              const broken =
                (waterPresent && status !== 'STAY_AWAY') ||
                (status === 'REMOVE_NOW' && outlook !== 'HIGH') ||
                (status === 'SAFE' &&
                  parking !== 'upper' &&
                  (!record || record.floodDays < 3 || !(limitCm !== null && limitCm > record.planWorstCm + 10)))
              if (broken) {
                violations.push(`${parking} ${outlook} ${limitCm} ${JSON.stringify(record)} ${waterPresent} ${status}`)
              }
            }
    expect(violations).toEqual([])
  })
})

describe('real roads', () => {
  const vibhavadi = () => road('bangkok-don-mueang|วิภาวดีรังสิต')

  it('plans with planWorstCm, not worstCm, on Vibhavadi Rangsit in Don Mueang', () => {
    const record = vibhavadi()
    expect([record.floodDays, record.worstCm, record.planWorstCm]).toEqual([4, 10, 30])
    expect(assess(input({ limitCm: 25, road: record }))).toEqual({ status: 'AT_RISK', planForCm: 40, marginCm: 10 })
  })

  it('never calls a listed car safe on any street, at any outlook', () => {
    const safe: string[] = []
    for (const car of loadCars())
      for (const record of loadRoads())
        for (const outlook of outlooks) {
          const limitCm = limitFromCar(car)
          const { status } = assess({ parking: 'street', limitCm, road: record, outlook, waterPresent: false })
          if (status === 'SAFE') safe.push(`${car.id} ${record.id} ${outlook}`)
        }
    expect(safe).toEqual([])
  })
})

describe('a high basement entrance on a road with 1 or 2 flood days', () => {
  const cityWorstCm = Math.max(...loadRoads().map((r) => r.worstCm))
  const once = { floodDays: 1, planWorstCm: 20 }
  const at = (limitCm: number, change: Partial<AssessInput> = {}) => assess(input({ limitCm, road: once, cityWorstCm, ...change }))

  it('is safe only above the deepest flood on any road plus 15 cm', () => {
    expect(cityWorstCm).toBe(50)
    for (const outlook of outlooks)
      for (const floodDays of [1, 2]) {
        const change = { outlook, road: { floodDays, planWorstCm: 20 } }
        expect(at(66, change)).toEqual({ status: 'SAFE', planForCm: 65, marginCm: 15 })
        expect(at(99.9, change).status).toBe('SAFE')
        for (const cm of [35.1, 40, 60, 65]) expect(at(cm, change)).toEqual({ status: 'AT_RISK', planForCm: 35, marginCm: 15 })
      }
    expect(at(100).status).toBe('NOT_ENOUGH_DATA')
    expect(at(90, { waterPresent: true }).status).toBe('STAY_AWAY')
  })

  it('follows the data, not a fixed 65 cm', () => {
    expect(at(66, { cityWorstCm: 60 }).status).toBe('AT_RISK')
    expect(at(75, { cityWorstCm: 60 }).status).toBe('AT_RISK')
    expect(at(76, { cityWorstCm: 60 }).status).toBe('SAFE')
  })

  // A city figure below the road's own plan would be wrong too.
  it.each([undefined, null, NaN, 0, -50, Infinity, -Infinity, '50', 10])('is never safe with a deepest flood of %s', (bad) => {
    for (const cm of [36, 66, 90, 99.9]) expect(at(cm, { cityWorstCm: bad as number }).status).toBe('AT_RISK')
  })

  it('changes no answer for a street, 3 or more flood days or a road with no record', () => {
    const others: Partial<AssessInput>[] = [
      { parking: 'street' },
      { parking: 'upper' },
      { road: null },
      { road: { floodDays: 0, planWorstCm: 0 } },
      { road: { floodDays: 1, planWorstCm: NaN } },
      { road: { floodDays: NaN, planWorstCm: 20 } },
      ...[3, 4, 5, 41].map((floodDays) => ({ road: { floodDays, planWorstCm: 20 } })),
    ]
    for (const change of others)
      for (const outlook of outlooks)
        for (const placeLevel of [null, ...levels])
          for (let cm = 0; cm <= 100; cm++)
            expect(at(cm, { ...change, outlook, placeLevel })).toEqual(at(cm, { ...change, outlook, placeLevel, cityWorstCm: undefined }))
  })
})

const levels: PlaceLevel[] = ['lower', 'average', 'higher']

describe('a road with no record, and the place level', () => {
  it.each(['street', 'basement'] as const)('%s: higher than usual adds caution', (parking) => {
    const answer = (outlook: Outlook) => assess(input({ parking, road: null, outlook, placeLevel: 'higher' }))
    expect(answer('HIGH')).toEqual({ status: 'REMOVE_NOW', planForCm: null, marginCm: null })
    for (const outlook of ['LOW', 'WATCH', 'UNKNOWN'] as const)
      expect(answer(outlook)).toEqual({ status: 'AT_RISK', planForCm: null, marginCm: null })
  })

  it.each(['lower', 'average', null, undefined] as const)('%s changes nothing', (placeLevel) => {
    for (const outlook of outlooks)
      expect(assess(input({ road: null, outlook, placeLevel })).status).toBe(outlook === 'HIGH' ? 'AT_RISK' : 'NOT_ENOUGH_DATA')
  })

  it('keeps water, upper floor and a bad height first', () => {
    const higher = { road: null, outlook: 'HIGH', placeLevel: 'higher' } as const
    expect(assess(input({ ...higher, waterPresent: true })).status).toBe('STAY_AWAY')
    expect(assess(input({ ...higher, parking: 'upper' })).status).toBe('SAFE')
    for (const limitCm of [null, NaN, -1, 100])
      expect(assess(input({ ...higher, limitCm })).status).toBe('NOT_ENOUGH_DATA')
  })

  it.each([
    { floodDays: 0, planWorstCm: 0 },
    { floodDays: 5, planWorstCm: NaN },
  ])('is ignored for a road that was passed in, even with bad counts %j', (road) => {
    expect(assess(input({ road, placeLevel: 'higher' })).status).toBe('NOT_ENOUGH_DATA')
    expect(assess(input({ road, placeLevel: 'higher', outlook: 'HIGH' })).status).toBe('AT_RISK')
  })

  it.each(cases)('leaves the fixture "$name" alone when there is no level', (c) => {
    for (const placeLevel of [undefined, null]) {
      const result = assess({
        parking: c.parking as ParkingType,
        limitCm: c.limitCm,
        road: c.floodDays === 0 ? null : { floodDays: c.floodDays, planWorstCm: c.worstCm as number },
        outlook: c.outlook as Outlook,
        waterPresent: c.waterPresent,
        placeLevel,
      })
      expect([result.status, result.planForCm]).toEqual([c.status, c.planForCm])
    }
  })
})

describe('safety sweep with place levels', () => {
  it('a level only ever adds caution, and only without a road record', () => {
    const limits = [null, NaN, Infinity, -Infinity, -1e9, -5, -0.1, 99.9, 100, 163, 1e9, ...Array.from({ length: 61 }, (_, cm) => cm)]
    const roads = [
      null,
      { floodDays: 0, planWorstCm: 0 },
      { floodDays: 5, planWorstCm: NaN },
      ...[1, 3, 5].flatMap((floodDays) => [5, 20, 45].map((planWorstCm) => ({ floodDays, planWorstCm }))),
    ]
    const violations: string[] = []
    for (const parking of parkings)
      for (const outlook of outlooks)
        for (const limitCm of limits)
          for (const record of roads)
            for (const waterPresent of [true, false]) {
              const base = { parking, limitCm, road: record, outlook, waterPresent }
              const without = assess(base).status
              for (const placeLevel of levels) {
                const { status } = assess({ ...base, placeLevel })
                const moved =
                  record === null &&
                  ((without === 'NOT_ENOUGH_DATA' && status === 'AT_RISK') || (without === 'AT_RISK' && status === 'REMOVE_NOW'))
                const broken =
                  (status !== without && !moved) ||
                  (status === 'SAFE' && without !== 'SAFE') ||
                  (waterPresent && status !== 'STAY_AWAY') ||
                  (status === 'REMOVE_NOW' && outlook !== 'HIGH')
                if (broken) violations.push(`${parking} ${outlook} ${limitCm} ${JSON.stringify(record)} ${waterPresent} ${placeLevel} ${status}`)
              }
            }
    expect(violations.slice(0, 10)).toEqual([])
  })
})
