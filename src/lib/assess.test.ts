import { describe, expect, it } from 'vitest'
import cases from '../../tests/fixtures/risk-cases.json'
import { assess, daysReached, limitFromCar, marginFor } from '@/lib/assess'
import { loadCars, loadRoads } from '@/lib/data'
import type { AssessInput, Car, Outlook, ParkingType, RoadRecord } from '@/lib/types'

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
