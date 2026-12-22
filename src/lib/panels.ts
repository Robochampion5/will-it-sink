import { daysReached } from '@/lib/assess'
import { loadRoads } from '@/lib/data'
import { floodChance } from '@/lib/floodChance'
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
