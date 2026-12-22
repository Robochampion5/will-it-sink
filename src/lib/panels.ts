import { daysReached, reaches } from '@/lib/assess'
import { loadRoads } from '@/lib/data'
import { floodChance } from '@/lib/floodChance'
import type { PlaceReports, ReportDepth } from '@/lib/floodReports'
import type { RainDay } from '@/lib/forecast'
import { cutDecimals, formatCm } from '@/lib/height'
import { outlookFromRain } from '@/lib/outlook'
import { carName, heightOf, placeName, type Conditions, type Spot } from '@/lib/result'
import type { RoadRecord, Status } from '@/lib/types'

// Reads "2025-11-13" in UTC, so the visitor's own timezone can't move it to another day.
function dateParts(date: string) {
  const [weekday, day, month, year] = new Date(date).toUTCString().split(' ')
  return { weekday: weekday.slice(0, 3), shown: `${Number(day)} ${month} ${year}` }
}

const listedRoad = ({ road }: Spot): RoadRecord | null => (road === 'unlisted' ? null : road)

export function historyText(spot: Spot): { title: string; subtitle: string; limitCm: number | null } | null {
  const road = listedRoad(spot)
  if (!road) return null
  const { limitCm } = heightOf(spot)
  const days = road.floodDays === 1 ? 'day' : 'days'
  const mine = spot.parking === 'basement' ? 'garage entrance' : carName(spot.car)
  return {
    title:
      limitCm === null
        ? `${placeName(road)} has flooded on ${road.floodDays} ${days} since ${RECORDS.from.slice(0, 4)}`
        : `${daysReached(road, limitCm)} of ${road.floodDays} past flood ${days} here reached your ${mine}'s height`,
    subtitle: `Last flood: ${dateParts(road.lastFlood).shown}. Deepest: ${formatCm(road.worstCm)}.`,
    limitCm,
  }
}

// The time the flood records cover, for every road.
const allDates = loadRoads().flatMap((road) => road.floods.map((flood) => flood.date)).sort()
export const RECORDS = { from: allDates[0], to: allDates[allDates.length - 1] }

// Newest first.
export const depthRows = (road: RoadRecord): { date: string; depth: string }[] =>
  [...road.floods]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(({ date, depthCm }) => ({ date: dateParts(date).shown, depth: formatCm(depthCm) }))

export function drawingKey(spot: Spot): { flood: string | null; limit: string | null; variesByVersion: boolean } {
  const road = listedRoad(spot)
  const { limitCm } = heightOf(spot)
  const { parking, car } = spot
  return {
    flood: road && formatCm(road.worstCm),
    limit: limitCm === null ? null : formatCm(limitCm),
    variesByVersion: parking === 'street' && car !== null && car !== 'unlisted' && car.note !== null,
  }
}

// Says only what the forecast says: an official warning doesn't change it.
export function rainText(c: Conditions, loading: boolean): { title: string; subtitle: string } {
  const subtitle = 'Rain forecast for Bangkok, in mm'
  if (loading) return { title: 'Checking the rain forecast', subtitle }
  switch (outlookFromRain(c.forecast?.rainMm ?? null, false)) {
    case 'LOW': return { title: 'Little or no rain today and tomorrow', subtitle }
    case 'WATCH': return { title: 'Some rain today or tomorrow', subtitle }
    case 'HIGH': return { title: 'Heavy rain today or tomorrow', subtitle }
    case 'UNKNOWN':
      return { title: 'Forecast unavailable', subtitle: 'What does your weather app say for today and tomorrow?' }
  }
}

// Hidden with water present or an official warning: a percentage there could sound like reassurance.
export function chanceText(c: Conditions): string | null {
  if (c.waterPresent || c.officialWarning) return null
  const chance = floodChance(c.forecast?.rainMm ?? null)
  if (chance === null) return null
  return `On days with a forecast like this, a main road somewhere in Bangkok flooded about ${chance}% of the time. This is for all of Bangkok, not your street.`
}

const depthWords: Record<ReportDepth, string> = {
  ankle: 'up to the ankle',
  shin: 'up to the shin',
  knee: 'up to the knee',
  waist: 'up to the waist or higher',
}

const joinYears = (years: number[]) =>
  years.length > 1 ? `${years.slice(0, -1).join(', ')} and ${years[years.length - 1]}` : `${years[0]}`

// Flood reports from the public near the pin. Call it only when the reports file was read:
// place null means we have no report there, not that we couldn't look.
export function placeText(spot: Spot, c: Conditions, place: PlaceReports | null, hasPin: boolean): { title: string; lines: string[] } | null {
  if (c.waterPresent || spot.road === null) return null
  const listed = spot.road !== 'unlisted'

  if (!listed && !hasPin)
    return { title: "Tap the map where you're parked", lines: ["We'll check flood reports from the public near that spot."] }
  if (!place)
    return listed
      ? null
      : {
          title: 'No reports for this spot',
          lines: ["We have no reports for this spot, so we can't compare it. We only have reports from Bangkok. That doesn't mean it stays dry."],
        }

  const { level, count, years, depth } = place
  if (listed && count === 0) return null
  const facts = [
    count === 0
      ? `No flood reports within about 100 m since 2022${level === 'higher' ? ', but there are some a little further away' : ''}.`
      : `${count} flood ${count === 1 ? 'report' : 'reports'} within about 100 m, in ${joinYears(years)}.`,
    ...(depth ? [`Deepest level people reported: ${depthWords[depth]}.`] : []),
  ]
  if (listed) return { title: 'Flood reports near the pin', lines: [...facts, "This is extra information. It doesn't change the answer."] }

  const few = count < 3 ? "Few reports doesn't mean it stays dry." : "People don't report every flood. This doesn't mean it stays dry."
  if (level === null) return { title: 'Flood reports near this spot', lines: [...facts, few] }
  return {
    title: `Chance of a flood report: ${level === 'average' ? 'about average' : `${level} than usual`}`,
    lines: ['Compared with other places in Bangkok where people report problems.', ...facts, ...(level === 'higher' ? [] : [few])],
  }
}

// Says something about the car, or the garage entrance, where the road itself has no record.
export function roadsReachedText(spot: Spot): string | null {
  const { limitCm } = heightOf(spot)
  if (spot.road !== 'unlisted' || limitCm === null) return null
  const roads = loadRoads()
  const reached = roads.filter((road) => reaches(road.worstCm, limitCm)).length
  const mine = spot.parking === 'basement' ? 'garage entrance' : carName(spot.car)
  return `On Bangkok roads with records, the worst flood reached your ${mine}'s height on ${reached} of ${roads.length}.`
}

const MIN_SCALE_MM = 20

// A day with no number shows a dash. It is never dry and never 0.
export function rainBars(days: RainDay[]): { label: string; text: string; share: number; isDry: boolean }[] {
  const tallest = Math.max(MIN_SCALE_MM, ...days.map((day) => day.rainMm ?? 0))
  return days.map(({ date, rainMm }, i) => ({
    label: i === 0 ? 'Today' : dateParts(date).weekday,
    text: rainMm === null ? '–' : rainMm > 0 && rainMm < 0.1 ? '<0.1' : `${cutDecimals(rainMm)}`,
    share: (rainMm ?? 0) / tallest,
    isDry: rainMm !== null && rainMm < 0.5,
  }))
}

// An open car park has no upper floor to use.
export function parkingText(status: Status, hasMultistorey = true, officialWarning = false, hasRecord = true): { title: string; note: string } {
  if (status === 'STAY_AWAY')
    return {
      title: 'Leave the car where it is',
      note: "Stay on higher ground and wait for the water to go down. Don't start the engine afterwards. Call a mechanic or your insurer first.",
    }
  const title =
    status === 'REMOVE_NOW' ? 'Move it to one of these' : status === 'SAFE' ? 'Other parking nearby' : 'Safer parking nearby'
  const note = [
    status === 'SAFE' &&
      (officialWarning
        ? hasRecord
          ? 'Your spot is higher than the floods on record, but follow what the official warning tells you.'
          : 'Follow what the official warning tells you.'
        : "You don't need to move. These are here if you want them."),
    hasMultistorey && 'In a multi-storey car park, use an upper floor.',
    "We don't know if spaces are free. Call or check before you go.",
  ]
  return { title, note: note.filter(Boolean).join(' ') }
}
