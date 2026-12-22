import { describe, expect, it } from 'vitest'
import { loadCars, loadRoads } from '@/lib/data'
import type { Forecast } from '@/lib/forecast'
import { chanceText, depthRows, drawingKey, historyText, parkingText, rainBars, rainText } from '@/lib/panels'
import { EMPTY_SPOT, type Conditions, type Spot } from '@/lib/result'
import type { Status } from '@/lib/types'

const roads = loadRoads()
const cars = loadCars()
const roadById = (id: string) => roads.find((road) => road.id === id)!
const carById = (id: string) => cars.find((car) => car.id === id)!

const lakSi = roadById('bangkok-lak-si|แจ้งวัฒนะ')
const city = carById('honda-city-th') // 13.5 cm
const onStreet: Spot = { ...EMPTY_SPOT, road: lakSi, car: city }

// "2026-10-01" -> "1 Oct 2026"
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const day = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return `${d} ${months[m - 1]} ${y}`
}

describe('historyText', () => {
  it.each([
    [city, 30, 'Honda City', 13.5],
    [carById('ford-ranger-xlt-4x4-th'), 1, 'Ford Ranger XLT 4x4', 23.5],
  ])('counts the Chaeng Watthana days that reached car %#', (car, reached, name, limitCm) => {
    expect(historyText({ ...onStreet, car })).toEqual({
      title: `${reached} of 41 past flood days here reached your ${name}'s height`,
      subtitle: 'Last flood: 1 Oct 2026. Deepest: 30 cm.',
      limitCm,
    })
  })

  it('uses the typed car height', () => {
    const reached = lakSi.floods.filter((flood) => flood.depthCm >= 16.3).length
    expect(historyText({ ...onStreet, car: 'unlisted', carHeight: '16.3' })?.title).toBe(
      `${reached} of 41 past flood days here reached your car's height`,
    )
  })

  it('uses the garage entrance in a basement', () => {
    const reached = lakSi.floods.filter((flood) => flood.depthCm >= 20).length
    const got = historyText({ ...onStreet, parking: 'basement', garageHeight: '20' })
    expect(got?.title).toBe(`${reached} of 41 past flood days here reached your garage entrance's height`)
    expect(got?.limitCm).toBe(20)
  })

  const once = roadById('bangkok-din-daeng|อโศก-ดินแดง') // one flood, 30 cm

  it('speaks of 1 day on a road with 1 flood', () => {
    expect(historyText({ ...onStreet, road: once })).toEqual({
      title: "1 of 1 past flood day here reached your Honda City's height",
      subtitle: `Last flood: ${day(once.lastFlood)}. Deepest: 30 cm.`,
      limitCm: 13.5,
    })
    expect(historyText({ ...onStreet, road: once, parking: 'upper' })?.title).toBe('Asok-Din Daeng in Din Daeng has flooded on 1 day since 2021')
  })

  it.each<[string, Partial<Spot>]>([
    ['upper floor', { parking: 'upper' }],
    ['garage height not typed', { parking: 'basement' }],
    ['garage height too high', { parking: 'basement', garageHeight: '200' }],
    ['unlisted car with no height', { car: 'unlisted' }],
    ['no car yet', { car: null }],
  ])('only counts the days: %s', (_name, change) => {
    expect(historyText({ ...onStreet, road: roadById('bangkok-watthana|สุขุมวิท'), ...change })).toMatchObject({
      title: 'Sukhumvit in Watthana has flooded on 28 days since 2021',
      limitCm: null,
    })
  })

  it('has nothing for an unlisted or unchosen road', () => {
    expect(historyText({ ...onStreet, road: 'unlisted' })).toBeNull()
    expect(historyText(EMPTY_SPOT)).toBeNull()
  })
})

const forecast = (rainMm: number | null): Forecast => ({ rainMm, days: [], fetchedAt: '2026-12-22T03:00:00.000Z' })
const base: Conditions = { forecast: forecast(0), rainAnswer: null, officialWarning: false, waterPresent: false }

describe('rainText', () => {
  const subtitle = 'Rain forecast for Bangkok, in mm'

  it.each([
    [0, 'Little or no rain today and tomorrow'],
    [4.9, 'Little or no rain today and tomorrow'],
    [5, 'Some rain today or tomorrow'],
    [19.9, 'Some rain today or tomorrow'],
    [20, 'Heavy rain today or tomorrow'],
  ])('describes %s mm', (mm, title) => {
    expect(rainText({ ...base, forecast: forecast(mm) }, false)).toEqual({ title, subtitle })
  })

  it('says it is still checking', () => {
    expect(rainText({ ...base, forecast: null }, true).title).toBe('Checking the rain forecast')
  })

  it.each([
    ['failed', forecast(null)],
    ['missing', null],
  ])('asks about the weather app when the forecast %s', (_name, value) => {
    expect(rainText({ ...base, forecast: value }, false)).toEqual({
      title: 'Forecast unavailable',
      subtitle: 'What does your weather app say for today and tomorrow?',
    })
  })

  it('does not turn an official warning into forecast rain', () => {
    expect(rainText({ ...base, officialWarning: true }, false).title).toBe('Little or no rain today and tomorrow')
  })
})

describe('chanceText', () => {
  const line = (percent: number) =>
    `On days with a forecast like this, a main road somewhere in Bangkok flooded about ${percent}% of the time. This is for all of Bangkok, not your street.`

  it.each([
    [0, 5],
    [4.9, 5],
    [5, 27],
    [19.9, 27],
    [20, 54],
  ])('for %s mm says %s percent', (mm, percent) => {
    expect(chanceText({ ...base, forecast: forecast(mm) })).toBe(line(percent))
  })

  it.each<[string, Partial<Conditions>]>([
    ['there is no forecast yet', { forecast: null }],
    ['the forecast failed', { forecast: forecast(null) }],
    ['the forecast failed and the driver said heavy rain', { forecast: forecast(null), rainAnswer: 'HIGH' }],
    ['there is no forecast and the driver said little rain', { forecast: null, rainAnswer: 'LOW' }],
    ['water is there', { waterPresent: true }],
    ['the official warning is ticked', { officialWarning: true }],
  ])('says nothing when %s', (_name, change) => {
    expect(chanceText({ ...base, ...change })).toBeNull()
  })
})

describe('parkingText', () => {
  const note = "In a multi-storey car park, use an upper floor. We don't know if spaces are free. Call or check before you go."

  it.each<[Status, string]>([
    ['REMOVE_NOW', 'Move it to one of these'],
    ['AT_RISK', 'Safer parking nearby'],
    ['NOT_ENOUGH_DATA', 'Safer parking nearby'],
  ])('for %s', (status, title) => {
    expect(parkingText(status)).toEqual({ title, note })
  })

  it('does not sound like a warning when the answer is Safe', () => {
    const calm = "You don't need to move. These are here if you want them. "
    expect(parkingText('SAFE')).toEqual({ title: 'Other parking nearby', note: calm + note })
    expect(parkingText('SAFE', false).note).toBe(`${calm}We don't know if spaces are free. Call or check before you go.`)
  })

  it('points to the official warning when the answer is Safe', () => {
    expect(parkingText('SAFE', true, true)).toEqual({
      title: 'Other parking nearby',
      note: `Your spot is higher than the floods on record, but follow what the official warning tells you. ${note}`,
    })
    expect(parkingText('AT_RISK', true, true)).toEqual({ title: 'Safer parking nearby', note })
  })

  it('claims nothing about flood records on a road without any', () => {
    expect(parkingText('SAFE', true, true, false).note).toBe(`Follow what the official warning tells you. ${note}`)
  })

  it('does not mention an upper floor when every place is an open car park', () => {
    expect(parkingText('AT_RISK', false).note).toBe("We don't know if spaces are free. Call or check before you go.")
  })

  it('sends nobody to their car when water is there', () => {
    const text = parkingText('STAY_AWAY')
    expect(text).toEqual({
      title: 'Leave the car where it is',
      note: "Stay on higher ground and wait for the water to go down. Don't start the engine afterwards. Call a mechanic or your insurer first.",
    })
    expect(`${text.title} ${text.note}`).not.toMatch(/park|spaces|nearby|direction/i)
  })
})

describe('drawingKey', () => {
  const none = { flood: null, limit: null, variesByVersion: false }
  const noNote = cars.find((car) => car.note === null)!

  it('gives the worst flood here and the height of the car', () => {
    expect(city.note).not.toBeNull()
    expect(drawingKey(onStreet)).toEqual({ flood: '30 cm', limit: '13.5 cm', variesByVersion: true })
    expect(drawingKey({ ...onStreet, car: noNote }).variesByVersion).toBe(false)
  })

  it('shows the worst flood, not the planning depth', () => {
    const few = roads.find((road) => road.planWorstCm > road.worstCm)!
    expect(drawingKey({ ...onStreet, road: few }).flood).toBe(`${few.worstCm} cm`)
  })

  it.each<[string, Partial<Spot>, Partial<ReturnType<typeof drawingKey>>]>([
    ['nothing chosen', { road: null, car: null }, {}],
    ['an unlisted road and a typed height', { road: 'unlisted', car: 'unlisted', carHeight: '16.3' }, { limit: '16.3 cm' }],
    ['a flat garage, with the car still chosen', { parking: 'basement', garageHeight: '0' }, { flood: '30 cm', limit: '0 cm' }],
    ['a garage height that is too high', { parking: 'basement', garageHeight: '200' }, { flood: '30 cm' }],
    ['an upper floor', { parking: 'upper' }, { flood: '30 cm' }],
  ])('for %s', (_name, change, key) => {
    expect(drawingKey({ ...onStreet, ...change })).toEqual({ ...none, ...key })
  })
})

describe('rainBars', () => {
  // 22 Dec 2026 is a Tuesday.
  const bars = (...mm: (number | null)[]) => rainBars(mm.map((rainMm, i) => ({ date: `2026-12-${22 + i}`, rainMm })))

  it('labels the days from their dates', () => {
    const labels = bars(0, 0, 0, 0, 0, 0, 0).map((bar) => bar.label)
    expect(labels).toEqual(['Today', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon'])
  })

  it('cuts the rain to 1 decimal, and never shows a missing day as 0 or dry', () => {
    expect(bars(0, 0.04, 0.3, 4.6, 19.6, 19.96, null).map(({ text, isDry }) => [text, isDry])).toEqual([
      ['0', true],
      ['<0.1', true],
      ['0.3', true],
      ['4.6', false],
      ['19.6', false],
      ['19.9', false],
      ['–', false],
    ])
  })

  it('scales to the tallest bar, or to 20 mm in a drier week', () => {
    expect(bars(10, 40, null).map((bar) => bar.share)).toEqual([0.25, 1, 0])
    expect(bars(10, 0).map((bar) => bar.share)).toEqual([0.5, 0])
  })

  it('has no bars without a forecast', () => {
    expect(rainBars([])).toEqual([])
  })
})

describe('depthRows', () => {
  it('lists every flood, newest first, and leaves the road as it was', () => {
    const floods = [
      { date: '2024-09-05', depthCm: 10 },
      { date: '2025-11-13', depthCm: 12.5 },
    ]
    const road = { ...lakSi, floods }
    expect(depthRows(road)).toEqual([
      { date: '13 Nov 2025', depth: '12.5 cm' },
      { date: '5 Sep 2024', depth: '10 cm' },
    ])
    expect(road.floods.map((flood) => flood.date)).toEqual(['2024-09-05', '2025-11-13'])
    expect(depthRows(lakSi)).toHaveLength(41)
  })
})
