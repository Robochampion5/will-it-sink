import { describe, expect, it } from 'vitest'
import { loadCars, loadParking, loadRoads } from '@/lib/data'
import type { PlaceReports } from '@/lib/floodReports'
import type { Forecast } from '@/lib/forecast'
import { heightMessages, readHeight } from '@/lib/height'
import { chanceText, depthRows, drawingKey, historyText, parkingText, placeText, rainBars, rainText, roadsReachedText } from '@/lib/panels'
import { distanceText, findSafeParking } from '@/lib/parking'
import { carName, checkSpot, EMPTY_SPOT, placeName, type Conditions, type Spot } from '@/lib/result'
import type { ParkingPlace, Status } from '@/lib/types'
import { stripAllowed } from '../../tests/latin'

const THAI = /[\u0e00-\u0e7f]/
const roads = loadRoads()
const cars = loadCars()
const road = (find: (r: (typeof roads)[number]) => boolean) => {
  const found = roads.find(find)
  if (!found) throw new Error('no such road')
  return found
}
const listed = [
  road((r) => r.id === 'bangkok-watthana|สุขุมวิท'),
  road((r) => r.id === 'bangkok-lak-si|แจ้งวัฒนะ'),
  road((r) => r.floodDays === 1),
  road((r) => r.floodDays === 2),
  road((r) => r.planWorstCm > r.worstCm),
  road((r) => r.floodDays >= 3 && r.planWorstCm <= 15), // Safe for a 35 cm garage
]
const city = cars.find((c) => c.id === 'honda-city-th')!
const noted = cars.find((c) => c.note !== null)!
const heights = ['', 'abc', '10', '16.3', '35', '100', '150', '9999']

const spots: Spot[] = [...listed, 'unlisted' as const].flatMap((r): Spot[] => [
  ...[null, city, noted].map((car): Spot => ({ ...EMPTY_SPOT, road: r, car })),
  ...heights.map((carHeight): Spot => ({ ...EMPTY_SPOT, road: r, car: 'unlisted', carHeight })),
  ...heights.map((garageHeight): Spot => ({ ...EMPTY_SPOT, road: r, parking: 'basement', garageHeight })),
  { ...EMPTY_SPOT, road: r, parking: 'upper' },
])

const forecast = (rainMm: number): Forecast => ({ rainMm, days: [], fetchedAt: '2026-12-22T03:00:00.000Z' })
const conditions: Conditions[] = [null, forecast(0), forecast(12), forecast(60)].flatMap((f) =>
  [false, true].flatMap((officialWarning) =>
    [false, true].map((waterPresent): Conditions => ({ forecast: f, rainAnswer: null, officialWarning, waterPresent })),
  ),
)
conditions.push({ forecast: null, rainAnswer: 'HIGH', officialWarning: false, waterPresent: false })

const places: (PlaceReports | null)[] = [
  null,
  { level: 'higher', count: 0, years: [], depth: null },
  { level: 'higher', count: 7, years: [2022, 2024, 2025], depth: 'knee' },
  { level: 'average', count: 1, years: [2023], depth: 'ankle' },
  { level: 'lower', count: 2, years: [2022, 2026], depth: 'shin' },
  { level: null, count: 4, years: [2024], depth: 'waist' },
]

const digits = (lines: string[]) => (lines.join(' ').match(/\d+(\.\d+)?/g) ?? []).sort()
const nameless = (text: string, spot: Spot) => {
  if (!spot.road || spot.road === 'unlisted') return text
  const { roadEn, roadTh, districtEn, districtTh } = spot.road
  return [roadTh, districtTh, roadEn, districtEn].reduce((left, name) => left.split(name).join(' '), text)
}

// What is wrong with a Thai version of some lines. Empty when it is fine.
function wrong(en: string[], th: string[], spot: Spot = EMPTY_SPOT): string[] {
  const found: string[] = []
  if (en.length !== th.length) found.push(`${en.length} lines in en, ${th.length} in th`)
  for (const line of th) {
    if (!THAI.test(line)) found.push(`no Thai: ${line}`)
    if (/[A-Za-z]/.test(stripAllowed(line))) found.push(`English left: ${line}`)
  }
  const [a, b] = [en, th].map((lines) => digits(lines.map((line) => nameless(line, spot))))
  if (a.join() !== b.join()) found.push(`numbers ${a} in en, ${b} in th: ${th.join(' | ')}`)
  if (spot.road && spot.road !== 'unlisted') {
    const [all, thai] = [en.join(' '), th.join(' ')]
    const { roadEn, roadTh, districtEn, districtTh } = spot.road
    if (all.includes(roadEn) && !thai.includes(roadTh)) found.push(`no ${roadTh}: ${thai}`)
    if (all.includes(`in ${districtEn}`) && !thai.includes(districtTh)) found.push(`no ${districtTh}: ${thai}`)
  }
  return found
}
const none = (found: string[]) => expect([...new Set(found)].slice(0, 8)).toEqual([])

const label = (spot: Spot, c: Conditions) =>
  `${spot.road === 'unlisted' ? 'unlisted' : spot.road?.id} ${spot.parking} ${carName(spot.car)} ${spot.carHeight || spot.garageHeight} ${JSON.stringify(c)}`

describe('the answer in Thai', () => {
  it('has the same status and numbers as in English, and Thai words', () => {
    const found: string[] = []
    const safeTitle = checkSpot({ ...EMPTY_SPOT, road: 'unlisted', parking: 'upper' }, conditions[0], null, 'th')!.title
    const statuses = new Set<Status>()
    for (const spot of spots)
      for (const c of conditions)
        for (const place of spot.road === 'unlisted' ? places : [null]) {
          const en = checkSpot(spot, c, place)
          const th = checkSpot(spot, c, place, 'th')
          if (!en || !th) {
            if (en !== th) found.push(`only one language answers: ${label(spot, c)}`)
            continue
          }
          statuses.add(en.status)
          if (th.status !== en.status) found.push(`${th.status} in th, ${en.status} in en: ${label(spot, c)}`)
          if (th.needsHeight !== en.needsHeight) found.push(`needsHeight differs: ${label(spot, c)}`)
          if ((th.title === safeTitle) !== (en.status === 'SAFE')) found.push(`Safe title in th for ${en.status}: ${label(spot, c)}`)
          found.push(...wrong([en.title, en.reason, ...en.details], [th.title, th.reason, ...th.details], spot))
        }
    expect(statuses.size).toBe(5)
    none(found)
  })
})

describe('the other sentences in Thai', () => {
  it('height messages', () =>
    none(
      (['car', 'garage'] as const).flatMap((kind) =>
        heights.flatMap((text) => {
          const reading = readHeight(text, kind)
          return wrong(heightMessages(reading, kind, text), heightMessages(reading, kind, text, 'th'))
        }),
      ),
    ))

  it('flood history, the dates and the drawing', () =>
    none(
      spots.flatMap((spot) => {
        const [en, th] = [historyText(spot), historyText(spot, 'th')]
        const found = en && th ? wrong([en.title, en.subtitle], [th.title, th.subtitle], spot) : en === th ? [] : ['history only in one language']
        if (en && th && en.limitCm !== th.limitCm) found.push('limit differs')
        const [a, b] = [drawingKey(spot), drawingKey(spot, 'th')]
        if (a.variesByVersion !== b.variesByVersion) found.push('variesByVersion differs')
        for (const key of ['flood', 'limit'] as const)
          if (a[key] === null || b[key] === null) {
            if (a[key] !== b[key]) found.push(`${key} only in one language`)
          } else found.push(...wrong([a[key]], [b[key]]))
        const [c, d] = [roadsReachedText(spot), roadsReachedText(spot, 'th')]
        found.push(...(c && d ? wrong([c], [d]) : c === d ? [] : ['roads reached only in one language']))
        return found
      }),
    ))

  it('shows cm as ซม.', () => {
    const key = drawingKey({ ...EMPTY_SPOT, road: listed[0], car: city }, 'th')
    expect(key.flood).toMatch(/^30\s?ซม\.$/)
    expect(key.limit).toMatch(/^13\.5\s?ซม\.$/)
  })

  it('flood dates keep their years', () => {
    for (const r of listed) {
      const [en, th] = [depthRows(r), depthRows(r, 'th')]
      none(wrong(en.map((row) => `${row.date} ${row.depth}`), th.map((row) => `${row.date} ${row.depth}`)))
    }
  })

  it('names the road and district in Thai', () => {
    const sukhumvit = listed[0]
    expect(placeName(sukhumvit, 'th')).toContain(sukhumvit.roadTh)
    expect(placeName(sukhumvit, 'th')).toContain(sukhumvit.districtTh)
    expect(sukhumvit.districtTh).toMatch(THAI)
    none(wrong([placeName(sukhumvit)], [placeName(sukhumvit, 'th')], sukhumvit && { ...EMPTY_SPOT, road: sukhumvit }))
  })

  it('keeps car names, and says "car" in Thai', () => {
    expect(carName(city, 'th')).toBe('Honda City')
    expect(carName(null, 'th')).toMatch(THAI)
    expect(carName('unlisted', 'th')).toMatch(THAI)
  })

  it('rain titles, chance and bars', () => {
    const found: string[] = []
    for (const c of conditions)
      for (const loading of [true, false]) {
        const [en, th] = [rainText(c, loading), rainText(c, loading, 'th')]
        found.push(...wrong([en.title, en.subtitle], [th.title, th.subtitle]))
      }
    for (const rainMm of [null, 0, 3, 12, 30, 60, 150])
      for (const c of conditions) {
        const at = { ...c, forecast: rainMm === null ? null : forecast(rainMm) }
        const [en, th] = [chanceText(at), chanceText(at, 'th')]
        found.push(...(en && th ? wrong([en], [th]) : en === th ? [] : ['chance only in one language']))
      }
    const days = [0, 0.05, 1.25, null, 40, 2, 0].map((rainMm, i) => ({ date: `2026-12-${22 + i}`, rainMm }))
    const [en, th] = [rainBars(days), rainBars(days, 'th')]
    found.push(...wrong(en.map((bar) => bar.label), th.map((bar) => bar.label)))
    expect(th.map(({ text, share, isDry }) => ({ text, share, isDry }))).toEqual(en.map(({ text, share, isDry }) => ({ text, share, isDry })))
    none(found)
  })

  it('flood reports near the pin', () => {
    const found: string[] = []
    for (const spot of spots)
      for (const c of conditions.slice(0, 4))
        for (const place of places)
          for (const hasPin of [false, true]) {
            const [en, th] = [placeText(spot, c, place, hasPin), placeText(spot, c, place, hasPin, 'th')]
            found.push(...(en && th ? wrong([en.title, ...en.lines], [th.title, ...th.lines]) : en === th ? [] : ['place text only in one language']))
          }
    none(found)
  })

  it('parking titles and notes', () => {
    const found: string[] = []
    for (const status of ['SAFE', 'AT_RISK', 'REMOVE_NOW', 'STAY_AWAY', 'NOT_ENOUGH_DATA'] as Status[])
      for (const [multi, warning, record] of [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [!!(n & 1), !!(n & 2), !!(n & 4)])) {
        const [en, th] = [parkingText(status, multi, warning, record), parkingText(status, multi, warning, record, 'th')]
        found.push(...wrong([en.title, en.note], [th.title, th.note]))
      }
    none(found)
  })
})

describe('car park names in Thai', () => {
  const from = { lat: 13.75, lon: 100.55 }
  const place = (part: Partial<ParkingPlace>): ParkingPlace => ({
    id: 'p', name: null, nameEn: null, nearRoadEn: null, nearRoadTh: null, lat: 13.752, lon: 100.55, multistorey: true, metresFromFloodRoad: null, ...part,
  })
  const shown = (part: Partial<ParkingPlace>, lang: 'en' | 'th') => findSafeParking(from, [place(part)], 3, lang)[0].shownName

  it("uses the map's name when it is Thai", () => {
    expect(shown({ name: 'ที่จอดรถวัดโพธิ์', nameEn: 'Wat Pho Parking' }, 'th')).toBe('ที่จอดรถวัดโพธิ์')
    expect(shown({ name: 'ที่จอดรถวัดโพธิ์', nameEn: 'Wat Pho Parking' }, 'en')).toBe('Wat Pho Parking')
  })
  it('uses the English name when the map has no Thai one', () => {
    expect(shown({ name: 'Wat Pho Parking', nameEn: 'Wat Pho Parking' }, 'th')).toBe('Wat Pho Parking')
  })
  it('adds the road when the map has only a Thai name, and never says just "car park"', () => {
    const road = { nearRoadTh: 'ถนนอังรีดูนังต์', nearRoadEn: 'Henri Dunant' }
    expect(shown({ name: 'อาคารจอดรถ 2', ...road }, 'th')).toBe('อาคารจอดรถ 2 ใกล้ ถนนอังรีดูนังต์')
    expect(shown({ name: 'ลานจอดรถ', ...road }, 'th')).toBe('อาคารจอดรถ ใกล้ ถนนอังรีดูนังต์')
    expect(shown({ name: 'อาคารจอดรถ 2', ...road }, 'en')).toBe('Multi-storey car park near Henri Dunant')
  })
  it('names the road beside it in Thai, or in English when that is all we have', () => {
    const thai = shown({ nearRoadTh: 'ถนนสุขุมวิท', nearRoadEn: 'Sukhumvit Road' }, 'th')
    expect(thai).toContain('ถนนสุขุมวิท')
    expect(thai).not.toMatch(/[A-Za-z]/)
    const english = shown({ nearRoadEn: 'Sukhumvit Road' }, 'th')
    expect(english).toContain('Sukhumvit Road')
    expect(english).toMatch(THAI)
    expect(shown({ nearRoadTh: 'ถนนสุขุมวิท', nearRoadEn: 'Sukhumvit Road' }, 'en')).toBe('Multi-storey car park near Sukhumvit Road')
  })
  it('gives the same car parks in the same order, with the same distances', () => {
    const all = loadParking()
    for (const r of listed) {
      const [en, th] = [findSafeParking(r, all), findSafeParking(r, all, 3, 'th')]
      expect(th.map((p) => [p.id, p.distanceM])).toEqual(en.map((p) => [p.id, p.distanceM]))
      for (let i = 0; i < en.length; i++) {
        const [a, b] = [distanceText(en[i]), distanceText(th[i], 'th')]
        if (a && b) none(wrong([a], [b]))
        // Names can match in one language only, so the distance is either in the name or under it.
        else for (const [line, place] of [[a, en[i]], [b, th[i]]] as const) expect(line ?? place.shownName).toMatch(/\d+\s(m|ม\.|km|กม\.)/)
      }
    }
  })
})
