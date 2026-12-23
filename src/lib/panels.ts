import { daysReached, reaches } from '@/lib/assess'
import { loadRoads } from '@/lib/data'
import { floodChance } from '@/lib/floodChance'
import type { PlaceReports } from '@/lib/floodReports'
import type { RainDay } from '@/lib/forecast'
import { cutDecimals, formatCm } from '@/lib/height'
import { outlookFromRain } from '@/lib/outlook'
import { carName, heightOf, placeName, type Conditions, type Spot } from '@/lib/result'
import { TEXT, type Lang } from '@/lib/text'
import type { RoadRecord, Status } from '@/lib/types'

// Reads "2025-11-13" in UTC, so the visitor's own timezone can't move it to another day.
function dateParts(date: string, lang: Lang) {
  const t = TEXT[lang]
  const day = new Date(date)
  return { weekday: t.weekdays[day.getUTCDay()], shown: `${day.getUTCDate()} ${t.months[day.getUTCMonth()]} ${day.getUTCFullYear()}` }
}

export const dateText = (date: string, lang: Lang = 'en'): string => dateParts(date, lang).shown

const listedRoad = ({ road }: Spot): RoadRecord | null => (road === 'unlisted' ? null : road)

// The driver's car or garage entrance, as something a flood can reach.
const yours = ({ parking, car }: Spot, lang: Lang): string =>
  parking === 'basement' ? TEXT[lang].yourGarage : TEXT[lang].yourCar(carName(car, lang))

export function historyText(spot: Spot, lang: Lang = 'en'): { title: string; subtitle: string; limitCm: number | null } | null {
  const road = listedRoad(spot)
  if (!road) return null
  const { limitCm } = heightOf(spot)
  const t = TEXT[lang].history
  return {
    title:
      limitCm === null
        ? t.days(placeName(road, lang), road.floodDays, RECORDS.from.slice(0, 4))
        : t.reached(daysReached(road, limitCm), road.floodDays, yours(spot, lang)),
    subtitle: t.last(dateParts(road.lastFlood, lang).shown, formatCm(road.worstCm, lang)),
    limitCm,
  }
}

// The time the flood records cover, for every road.
const allDates = loadRoads().flatMap((road) => road.floods.map((flood) => flood.date)).sort()
export const RECORDS = { from: allDates[0], to: allDates[allDates.length - 1] }

// Newest first.
export const depthRows = (road: RoadRecord, lang: Lang = 'en'): { date: string; depth: string }[] =>
  [...road.floods]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(({ date, depthCm }) => ({ date: dateParts(date, lang).shown, depth: formatCm(depthCm, lang) }))

export function drawingKey(spot: Spot, lang: Lang = 'en'): { flood: string | null; limit: string | null; variesByVersion: boolean } {
  const road = listedRoad(spot)
  const { limitCm } = heightOf(spot)
  const { parking, car } = spot
  return {
    flood: road && formatCm(road.worstCm, lang),
    limit: limitCm === null ? null : formatCm(limitCm, lang),
    variesByVersion: parking === 'street' && car !== null && car !== 'unlisted' && car.note !== null,
  }
}

// Says only what the forecast says: an official warning doesn't change it.
export function rainText(c: Conditions, loading: boolean, lang: Lang = 'en'): { title: string; subtitle: string } {
  const t = TEXT[lang].rain
  const { subtitle } = t
  if (loading) return { title: t.loading, subtitle }
  switch (outlookFromRain(c.forecast?.rainMm ?? null, false)) {
    case 'LOW': return { title: t.low, subtitle }
    case 'WATCH': return { title: t.watch, subtitle }
    case 'HIGH': return { title: t.high, subtitle }
    case 'UNKNOWN': return { title: t.unavailable, subtitle: t.askDriver }
  }
}

// Hidden with water present or an official warning: a percentage there could sound like reassurance.
export function chanceText(c: Conditions, lang: Lang = 'en'): string | null {
  if (c.waterPresent || c.officialWarning) return null
  const chance = floodChance(c.forecast?.rainMm ?? null)
  return chance === null ? null : TEXT[lang].rain.chance(chance)
}

const joinYears = (years: number[], lang: Lang) =>
  years.length > 1 ? TEXT[lang].and(years.slice(0, -1).join(', '), years[years.length - 1]) : `${years[0]}`

// Flood reports from the public near the pin. Call it only when the reports file was read:
// place null means we have no report there, not that we couldn't look.
export function placeText(spot: Spot, c: Conditions, place: PlaceReports | null, hasPin: boolean, lang: Lang = 'en'): { title: string; lines: string[] } | null {
  if (c.waterPresent || spot.road === null) return null
  const listed = spot.road !== 'unlisted'
  const t = TEXT[lang].reports

  if (!listed && !hasPin) return { title: t.tapTitle, lines: [t.tapNote] }
  if (!place) return listed ? null : { title: t.noneTitle, lines: [t.noneNote] }

  const { level, count, years, depth } = place
  if (listed && count === 0) return null
  const none = level === 'higher' ? t.noneNearButClose : t.noneNear
  const facts = [count === 0 ? none : t.near(count, joinYears(years, lang)), ...(depth ? [t.deepest(t.depth[depth])] : [])]
  if (listed) return { title: t.nearPin, lines: [...facts, t.extra] }

  const few = count < 3 ? t.few : t.notAll
  if (level === null) return { title: t.nearSpot, lines: [...facts, few] }
  return { title: t[level], lines: [t.compared, ...facts, ...(level === 'higher' ? [] : [few])] }
}

// Says something about the car, or the garage entrance, where the road itself has no record.
export function roadsReachedText(spot: Spot, lang: Lang = 'en'): string | null {
  const { limitCm } = heightOf(spot)
  if (spot.road !== 'unlisted' || limitCm === null) return null
  const roads = loadRoads()
  const reached = roads.filter((road) => reaches(road.worstCm, limitCm)).length
  return TEXT[lang].reports.roadsReached(yours(spot, lang), reached, roads.length)
}

const MIN_SCALE_MM = 20

// A day with no number shows a dash. It is never dry and never 0.
export function rainBars(days: RainDay[], lang: Lang = 'en'): { label: string; text: string; share: number; isDry: boolean }[] {
  const tallest = Math.max(MIN_SCALE_MM, ...days.map((day) => day.rainMm ?? 0))
  return days.map(({ date, rainMm }, i) => ({
    label: i === 0 ? TEXT[lang].today : dateParts(date, lang).weekday,
    text: rainMm === null ? '–' : rainMm > 0 && rainMm < 0.1 ? '<0.1' : `${cutDecimals(rainMm)}`,
    share: (rainMm ?? 0) / tallest,
    isDry: rainMm !== null && rainMm < 0.5,
  }))
}

// An open car park has no upper floor to use.
export function parkingText(status: Status, hasMultistorey = true, officialWarning = false, hasRecord = true, lang: Lang = 'en'): { title: string; note: string } {
  const t = TEXT[lang].parking
  if (status === 'STAY_AWAY') return { title: t.stayTitle, note: t.stayNote }
  const title = status === 'REMOVE_NOW' ? t.moveTitle : status === 'SAFE' ? t.otherTitle : t.saferTitle
  const note = [
    status === 'SAFE' && (officialWarning ? (hasRecord ? t.higherButFollow : t.followWarning) : t.noNeed),
    hasMultistorey && t.useUpper,
    t.callFirst,
  ]
  return { title, note: note.filter(Boolean).join(' ') }
}
