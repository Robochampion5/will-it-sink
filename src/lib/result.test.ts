import { describe, expect, it, vi } from 'vitest'
import { assess } from '@/lib/assess'
import { loadCars, loadRoads } from '@/lib/data'
import type { PlaceReports } from '@/lib/floodReports'
import type { Forecast } from '@/lib/forecast'
import {
  carName,
  checkSpot,
  DISCLAIMER,
  EMPTY_SPOT,
  exampleSpot,
  FEW_RECORDS,
  heightOf,
  outlookNow,
  type Conditions,
  type Spot,
} from '@/lib/result'
import type { Car, Outlook, ParkingType, RoadRecord } from '@/lib/types'

const roads = loadRoads()
const cars = loadCars()
const carById = (id: string) => cars.find((car) => car.id === id) as Car
const city = carById('honda-city-th') // 13.5 cm

// A made-up road, so each case of the reasons table has exact numbers.
function road(depths: number[], planWorstCm = Math.max(...depths)): RoadRecord {
  const floods = depths.map((depthCm, i) => ({ date: `2025-09-0${i + 1}`, depthCm }))
  const base = roads.find((r) => r.id === 'bangkok-lak-si|แจ้งวัฒนะ') as RoadRecord
  return { ...base, roadEn: 'Test Road', districtEn: 'Test District', floodDays: depths.length, worstCm: Math.max(...depths), planWorstCm, floods }
}

const forecast = (rainMm: number | null): Forecast => ({ rainMm, days: [], fetchedAt: '2026-12-22T03:00:00.000Z' })
const dry: Conditions = { forecast: forecast(0), rainAnswer: null, officialWarning: false, waterPresent: false }
const heavy: Conditions = { ...dry, forecast: forecast(30) }
const warned: Conditions = { ...dry, officialWarning: true }
const answeredHeavy: Conditions = { ...dry, forecast: forecast(null), rainAnswer: 'HIGH' }
const wet: Conditions = { ...dry, waterPresent: true }

const street = (r: Spot['road'], car: Spot['car'] = city, carHeight = ''): Spot => ({ ...EMPTY_SPOT, road: r, car, carHeight })
const basement = (r: Spot['road'], garageHeight: string): Spot => ({ ...EMPTY_SPOT, road: r, parking: 'basement', garageHeight })
const upper = (r: Spot['road']): Spot => ({ ...EMPTY_SPOT, road: r, parking: 'upper' })

const AT_RISK_COPY = 'Roads here can also flood on days with little rain in the forecast.'

const result = (
  status: string,
  title: string,
  reason: string,
  details: string[],
  needsHeight = false,
) => ({ status, title, reason, details, needsHeight })

describe('fixed copy', () => {
  it('is exactly as written', () => {
    expect(DISCLAIMER).toBe('Based on past floods. This is not a guarantee. Follow official warnings first.')
    expect(FEW_RECORDS).toBe("We have few records here, so we're being extra careful.")
  })
})

describe('checkSpot waits for a choice', () => {
  it.each([
    ['nothing chosen', EMPTY_SPOT],
    ['no road', street(null)],
    ['no road in a basement', basement(null, '20')],
    ['no road upstairs', upper(null)],
  ])('gives null with %s, even with water', (_name, spot) => {
    expect(checkSpot(spot, dry)).toBeNull()
    expect(checkSpot(spot, wet)).toBeNull()
  })

  it('gives null with no car on a dry street', () => {
    expect(checkSpot({ ...EMPTY_SPOT, road: road([10]) }, dry)).toBeNull()
  })

  it('needs no car in a basement or upstairs', () => {
    expect(checkSpot(basement(road([10]), '20'), dry)).not.toBeNull()
    expect(checkSpot(upper(road([10])), dry)).not.toBeNull()
  })
})

describe('the reasons table', () => {
  it.each([
    ['street with a car', street(road([30, 30, 30]))],
    ['unlisted road and car, no height', street('unlisted', 'unlisted')],
    ['basement with no height', basement(road([10]), '')],
    ['basement with a bad height', basement('unlisted', '200')],
    ['upper floor', upper(road([10]))],
  ])('water means stay away: %s', (_name, spot) => {
    const conditions = { ...wet, forecast: null }
    expect(checkSpot(spot, conditions)).toEqual(
      result('STAY_AWAY', 'Stay away', 'Water is already there. Do not go to your car.', ["A car can be replaced. You can't."]),
    )
  })

  it('upper floor', () => {
    expect(checkSpot(upper(road([30], 50)), dry)).toEqual(
      result('SAFE', 'Safe', "Street floods can't reach an upper floor.", [
        'Leave it there. The roads around it can still flood, so check before you drive.',
      ]),
    )
  })

  it('Safe never says to leave the car there against an official warning', () => {
    expect(checkSpot(upper(road([30], 50)), warned)?.details).toEqual([
      'The roads around it can still flood, so check before you drive.',
    ])
    const safe = checkSpot(basement(road([10, 10, 10, 10, 10]), '50'), warned)
    expect(safe).toMatchObject({ status: 'SAFE', details: [] })
  })

  const cannot = "We can't check entrances of 1 metre or higher."

  it.each([
    ['', 'Enter the height of your garage entrance', "Measure from the road to the top of the hump or barrier. If it's flat, enter 0.", []],
    ['abc', 'Check the height', 'Enter a number in centimetres, such as 20.', []],
    ['200', 'Check the height', "That's over 1 metre. Did you mean 20 cm?", [cannot]],
  ])('garage height "%s" is needed', (text, title, reason, details) => {
    expect(checkSpot(basement(road([30, 30, 30]), text), heavy)).toEqual(result('NOT_ENOUGH_DATA', title, reason, details, true))
  })

  it.each([
    ['', "Enter the height of your car's underside", 'Your handbook calls it ground clearance.'],
    ['0', 'Check the height', 'Enter a number in centimetres, such as 16.3.'],
    ['163', 'Check the height', "That's over 1 metre. Did you mean 16.3 cm?"],
    [
      '45',
      'Check the height',
      "That's higher than the cars we know. Measure from the road to the lowest part under the car, not the door.",
    ],
  ])('car height "%s" is needed', (text, title, reason) => {
    expect(checkSpot(street('unlisted', 'unlisted', text), dry)).toEqual(
      result('NOT_ENOUGH_DATA', title, reason, [], true),
    )
  })

  it('no record, rain not heavy', () => {
    expect(checkSpot(street('unlisted'), dry)).toEqual(
      result('NOT_ENOUGH_DATA', 'Not enough data', "We have no flood record for this road, so we can't judge it.", [
        'If water gathers here when it rains, park somewhere higher.',
      ]),
    )
  })

  it.each([
    ['There is an official flood warning.', warned],
    ['Heavy rain is forecast.', heavy],
    ['Heavy rain is expected.', answeredHeavy],
    ['There is an official flood warning.', { ...heavy, officialWarning: true }],
  ])('no record, high: %s', (why, conditions) => {
    expect(checkSpot(street('unlisted'), conditions)).toEqual(
      result('AT_RISK', 'At risk', `${why} We have no flood record for this road.`, [
        'If the road is still dry, park somewhere higher to be careful.',
        AT_RISK_COPY,
      ]),
    )
  })

  it('safe', () => {
    expect(checkSpot(basement(road([10, 10, 10]), '30'), dry)).toEqual(
      result('SAFE', 'Safe', "The worst flood on Test Road in Test District was 10 cm. That doesn't reach your basement.", [
        'You can leave it where it is.',
      ]),
    )
    expect(checkSpot(street(road([5, 5, 5]), carById('ford-ranger-xlt-4x4-th')), dry)?.reason).toBe(
      "The worst flood on Test Road in Test District was 5 cm. That doesn't reach your Ford Ranger XLT 4x4.",
    )
    expect(checkSpot(street(road([5, 5, 5]), 'unlisted', '30'), dry)?.reason).toBe(
      "The worst flood on Test Road in Test District was 5 cm. That doesn't reach your car.",
    )
  })

  it.each([
    ['worst above the limit', street(road([10, 10, 30])), 'your Honda City', 30],
    ['worst exactly at the limit', basement(road([10, 10, 10]), '10'), 'your basement', 10],
    ['one flood that reaches', street(road([30]), 'unlisted', '16.3'), 'your car', 30],
  ])('at risk, %s', (_name, spot, car, worst) => {
    expect(checkSpot(spot, dry)).toEqual(
      result('AT_RISK', 'At risk', `Test Road in Test District has flooded up to ${worst} cm. That's deep enough to reach ${car}.`, [AT_RISK_COPY]),
    )
  })

  it.each([
    [[10], 'once'],
    [[10, 10], 'twice'],
  ])('at risk, too few floods to call safe (%j)', (depths, times) => {
    expect(checkSpot(basement(road(depths), '50'), dry)).toEqual(
      result('AT_RISK', 'At risk', `Test Road in Test District has flooded only ${times} on record, so we can't call it safe.`, [AT_RISK_COPY]),
    )
  })

  it.each([
    ['inside the margin', [10, 10, 10]],
    ['one flood, inside the margin', [10]],
  ])('at risk, a deeper flood could reach: %s', (_name, depths) => {
    expect(checkSpot(street(road(depths), 'unlisted', '16.3'), dry)).toEqual(
      result('AT_RISK', 'At risk', 'Test Road in Test District has flooded up to 10 cm. A deeper flood could reach your car.', [AT_RISK_COPY]),
    )
  })

  it.each([
    ['There is an official flood warning.', warned],
    ['Heavy rain is forecast.', heavy],
    ['Heavy rain is expected.', answeredHeavy],
  ])('remove now: %s', (why, conditions) => {
    expect(checkSpot(street(road([10, 10, 30])), conditions)).toEqual(
      result('REMOVE_NOW', 'Remove now', 'If the road is still dry, move your car now.', [`${why} Test Road in Test District has flooded up to 30 cm.`]),
    )
  })
})

describe('few records', () => {
  it('shows the worst flood here, never the planning depth, and says why', () => {
    const got = checkSpot(street(road([20, 20, 20, 20], 50)), dry)
    expect(got?.reason).toBe("Test Road in Test District has flooded up to 20 cm. That's deep enough to reach your Honda City.")
    expect(got?.details).toContain(FEW_RECORDS)
    expect(JSON.stringify(got)).not.toContain('50 cm')
  })

  it('is added to safe and remove now too', () => {
    const safe = checkSpot(basement(road([10, 10, 10], 30), '50'), dry)
    expect(safe?.status).toBe('SAFE')
    expect(safe?.details).toContain(FEW_RECORDS)
    const move = checkSpot(street(road([20], 50)), heavy)
    expect(move?.details).toContain(FEW_RECORDS)
    expect(move?.details).toContain('Heavy rain is forecast. Test Road in Test District has flooded up to 20 cm.')
  })

  it.each([
    ['the planning depth is the worst flood', street(road([20, 20, 20])), dry],
    ['water is there', street(road([20], 50)), wet],
    ['it is an upper floor', upper(road([20], 50)), dry],
    ['a height is missing', basement(road([20], 50), ''), dry],
  ])('is left out when %s', (_name, spot, conditions) => {
    expect(checkSpot(spot, conditions)?.details).not.toContain(FEW_RECORDS)
  })
})

describe('outlookNow', () => {
  it.each<[string, Partial<Conditions>, Outlook]>([
    ['a warning over a low forecast', { officialWarning: true }, 'HIGH'],
    ['a warning with nothing else', { officialWarning: true, forecast: null }, 'HIGH'],
    ['a forecast over the answer', { forecast: forecast(0), rainAnswer: 'HIGH' }, 'LOW'],
    ['a wet forecast over the answer', { forecast: forecast(30), rainAnswer: 'LOW' }, 'HIGH'],
    ['a failed forecast and an answer', { forecast: forecast(null), rainAnswer: 'WATCH' }, 'WATCH'],
    ['no forecast yet and an answer', { forecast: null, rainAnswer: 'HIGH' }, 'HIGH'],
    ['a failed forecast and no answer', { forecast: forecast(null) }, 'UNKNOWN'],
    ['nothing', { forecast: null }, 'UNKNOWN'],
  ])('uses %s', (_name, change, outlook) => {
    expect(outlookNow({ ...dry, ...change })).toBe(outlook)
  })
})

describe('the empty and example spots', () => {
  const example = exampleSpot(roads, cars)

  it('starts on the street with nothing chosen', () => {
    expect(EMPTY_SPOT).toEqual({ road: null, parking: 'street', car: null, carHeight: '', garageHeight: '' })
  })

  it('is Sukhumvit in Watthana, on the street, with a Honda City', () => {
    expect(example).toEqual({ ...EMPTY_SPOT, road: roads.find((r) => r.id === 'bangkok-watthana|สุขุมวิท'), car: city })
  })
})

describe('carName', () => {
  it('drops what is in brackets', () => {
    expect(carName(city)).toBe('Honda City')
    expect(carName(carById('toyota-yaris-ativ-th'))).toBe('Toyota Yaris Ativ')
    expect(carName(carById('mitsubishi-triton-2wd-2016-2022-th'))).toBe('Mitsubishi Triton 2WD')
  })

  it('says "car" when we do not know it', () => {
    expect(carName('unlisted')).toBe('car')
    expect(carName(null)).toBe('car')
  })
})

describe('heightOf', () => {
  const none = { limitCm: null, problem: null, suggestCm: null }

  it('uses the car, the typed car height or the garage height', () => {
    expect(heightOf({ ...street('unlisted'), garageHeight: '40' })).toEqual({ ...none, limitCm: 13.5 })
    expect(heightOf(street('unlisted', 'unlisted', '16.3'))).toEqual({ ...none, limitCm: 16.3 })
    expect(heightOf({ ...basement('unlisted', '40'), car: city })).toEqual({ ...none, limitCm: 40 })
    expect(heightOf({ ...upper('unlisted'), car: city, garageHeight: '40' })).toEqual(none)
  })
})

describe('every road, listed car, spot and outlook', () => {
  const conditionsFor: Record<Outlook, Conditions> = {
    LOW: dry,
    WATCH: { ...dry, forecast: forecast(10) },
    HIGH: heavy,
    UNKNOWN: { ...dry, forecast: forecast(null) },
  }
  const allCars = [...cars.filter((car) => car.market === 'TH'), 'unlisted' as const]
  const parkings: ParkingType[] = ['street', 'basement', 'upper']

  it('gets the status assess() gives for planWorstCm, in clean English', () => {
    const wrong: string[] = []
    let checked = 0
    for (const r of [...roads, 'unlisted' as const]) {
      for (const car of allCars) {
        for (const parking of parkings) {
          const spot: Spot = { road: r, parking, car, carHeight: '16.3', garageHeight: '20' }
          const carCm = car === 'unlisted' ? 16.3 : car.clearanceMm / 10
          const limitCm = parking === 'street' ? carCm : parking === 'basement' ? 20 : null
          for (const [outlook, conditions] of Object.entries(conditionsFor) as [Outlook, Conditions][]) {
            const record = r === 'unlisted' ? null : { floodDays: r.floodDays, planWorstCm: r.planWorstCm }
            const expected = assess({ parking, limitCm, road: record, outlook, waterPresent: false }).status
            const got = checkSpot(spot, conditions)
            const text = got ? [got.title, got.reason, ...got.details].join(' ') : ''
            const where = `${r === 'unlisted' ? r : r.id} ${car === 'unlisted' ? car : car.id} ${parking} ${outlook}`
            checked++
            if (got?.status !== expected) wrong.push(`${where}: ${got?.status}, not ${expected}`)
            if (/[\u0e00-\u0e7f]|\b(undefined|NaN|null)\b/.test(text)) wrong.push(`${where}: ${text}`)
            if (got?.status === 'REMOVE_NOW' && !text.includes('If the road is still dry')) wrong.push(`${where}: ${text}`)
          }
        }
      }
    }
    expect(checked).toBe(186 * 32 * 3 * 4)
    expect(wrong.slice(0, 10)).toEqual([])
  })
})

describe('any typed car height on the street', () => {
  it('is safe only above the plan-for depth of a road with 3+ days, and never above 30 cm', () => {
    const wrong: string[] = []
    let safe = 0
    // Made-up shallow roads too: no real road is shallow enough to be safe for every height.
    const all = [...roads, road([1, 1, 1]), road([5, 5, 5]), road([5, 5, 5], 15), road([1, 1])]
    for (const r of all) {
      for (let tenths = 0; tenths <= 1100; tenths++) {
        const typed = tenths / 10
        for (const conditions of [dry, heavy]) {
          const status = checkSpot(street(r, 'unlisted', `${typed}`), conditions)?.status
          const maySafe = typed <= 30 && r.floodDays >= 3 && typed > r.planWorstCm + 10
          if (status === 'SAFE') safe++
          if ((status === 'SAFE') !== maySafe) wrong.push(`${r.id} ${typed}: ${status}`)
          if (typed > 30 && status !== 'NOT_ENOUGH_DATA') wrong.push(`${r.id} ${typed}: ${status}`)
        }
      }
    }
    expect(safe).toBeGreaterThan(0)
    expect(wrong.slice(0, 10)).toEqual([])
  })
})

describe('water comes first', () => {
  it.each(['street', 'basement', 'upper'] as const)('%s: says Stay away even before a car or height is given', (parking) => {
    const spot = { ...EMPTY_SPOT, road: roads[0], parking }
    expect(checkSpot(spot, { ...dry, waterPresent: true })?.status).toBe('STAY_AWAY')
  })
})

describe('checkSpot with flood reports near the pin', () => {
  const place = (level: PlaceReports['level']): PlaceReports => ({ level, count: 3, years: [2022, 2024], depth: 'knee' })
  const unlisted = [
    ['street', street('unlisted')],
    ['basement', basement('unlisted', '20')],
  ] as const

  it.each(unlisted)('%s, higher than usual, rain not heavy: At risk', (_name, spot) => {
    for (const conditions of [dry, { ...dry, forecast: forecast(10) }, { ...dry, forecast: forecast(null) }]) {
      const got = checkSpot(spot, conditions, place('higher'))
      expect(got).toMatchObject({
        status: 'AT_RISK',
        title: 'At risk',
        reason: 'We have no flood record for this road, but this spot is more likely than most to get a flood report.',
        needsHeight: false,
      })
      expect([...got!.details].sort()).toEqual(['Park somewhere higher when rain is coming.', AT_RISK_COPY])
    }
  })

  it.each([
    ['There is an official flood warning.', warned],
    ['Heavy rain is forecast.', heavy],
    ['Heavy rain is expected.', answeredHeavy],
  ])('higher than usual and HIGH: Remove now (%s)', (why, conditions) => {
    for (const [, spot] of unlisted) {
      const got = checkSpot(spot, conditions, place('higher'))
      expect(got).toMatchObject({ status: 'REMOVE_NOW', title: 'Remove now', reason: 'If the road is still dry, move your car now.', needsHeight: false })
      expect(got?.details[0]).toBe(`${why} This spot is more likely than most to get a flood report.`)
    }
  })

  const all = [
    ...unlisted,
    ['unlisted road, no height', street('unlisted', 'unlisted')],
    ['basement, bad height', basement('unlisted', '200')],
    ['upper floor', upper('unlisted')],
    ['listed road', street(road([30, 30, 30]))],
    ['listed road, safe', basement(road([10, 10, 10]), '30')],
  ] as const

  it.each(all)('%s: lower, average, no level or no file give the same answer as before', (_name, spot) => {
    for (const conditions of [dry, heavy, warned, wet])
      for (const near of [place('lower'), place('average'), place(null), null, undefined])
        expect(checkSpot(spot, conditions, near)).toEqual(checkSpot(spot, conditions))
  })

  it.each(all.filter(([name]) => !['street', 'basement'].includes(name)))(
    '%s: higher than usual changes nothing either',
    (_name, spot) => {
      for (const conditions of [dry, heavy, warned, wet])
        expect(checkSpot(spot, conditions, place('higher'))).toEqual(checkSpot(spot, conditions))
    },
  )

  it('higher than usual never overrides water', () => {
    expect(checkSpot(street('unlisted'), wet, place('higher'))?.status).toBe('STAY_AWAY')
  })
})

describe('a high garage entrance on Pracha Uthit in Thung Khru, which flooded once', () => {
  const pracha = roads.find((r) => r.id === 'bangkok-thung-khru|ประชาอุทิศ') as RoadRecord
  const reason = 'The deepest flood in our Bangkok road records was 50 cm. Your garage entrance is 90 cm high.'

  it('is safe at 90 cm and says why, in both languages', () => {
    expect(checkSpot(basement(pracha, '90'), dry)).toEqual(result('SAFE', 'Safe', reason, ['You can leave it where it is.']))
    expect(checkSpot(basement(pracha, '90'), dry, null, 'th')?.reason).toBe(
      'น้ำท่วมสูงสุดในบันทึกถนนกรุงเทพฯ ของเราคือ 50 ซม. ทางเข้าที่จอดรถของคุณสูง 90 ซม.',
    )
  })

  it('does not say to leave the car there with an official warning', () => {
    expect(checkSpot(basement(pracha, '90'), warned)).toEqual(result('SAFE', 'Safe', reason, []))
  })

  it('takes the deepest flood from the data', async () => {
    const deeper = { ...roads[0], worstCm: 60 }
    vi.resetModules()
    vi.doMock('@/lib/data', () => ({ loadRoads: () => [...roads, deeper] }))
    const fresh = await import('@/lib/result')
    vi.doUnmock('@/lib/data')
    expect(fresh.checkSpot(basement(pracha, '75'), dry)?.status).toBe('AT_RISK')
    expect(fresh.checkSpot(basement(pracha, '76'), dry)?.reason).toContain('was 60 cm. Your garage entrance is 76 cm high.')
  })

  it.each([['40', 'AT_RISK'], ['65', 'AT_RISK'], ['66', 'SAFE'], ['99.9', 'SAFE'], ['100', 'NOT_ENOUGH_DATA']])('%s cm is %s', (height, status) => {
    expect(checkSpot(basement(pracha, height), dry)?.status).toBe(status)
  })
})
