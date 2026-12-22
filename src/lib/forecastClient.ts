import { bangkokDate } from '@/lib/bangkokDate'
import type { Forecast } from '@/lib/forecast'

const failed = (): Forecast => ({ rainMm: null, days: [], fetchedAt: '' })

const isRain = (mm: unknown) => typeof mm === 'number' && Number.isFinite(mm) && mm >= 0

function isForecast(value: Forecast | null): value is Forecast {
  return (
    isRain(value?.rainMm) &&
    Array.isArray(value?.days) &&
    value.days.length > 0 &&
    value.days.every((day) => !Number.isNaN(Date.parse(day?.date)) && (day.rainMm === null || isRain(day.rainMm)))
  )
}

// Asks our own server. Never throws: any failure gives rainMm null, never low rain.
export async function fetchForecast(): Promise<Forecast> {
  try {
    // Longer than the 4 seconds the server gives Open-Meteo.
    const response = await fetch('/api/forecast', { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    const body = response.ok ? await response.json() : null
    return isForecast(body) ? body : failed()
  } catch {
    return failed()
  }
}

const MAX_AGE_MS = 30 * 60_000
const RETRY_MS = 2 * 60_000

// Yesterday's rain is never used as today's, and a failure is tried again soon. null: the first answer is on its way.
export function needsRefresh(forecast: Forecast | null, askedAt: number, now: number): boolean {
  const age = now - askedAt
  const failed = forecast !== null && forecast.rainMm === null
  return age < 0 || age >= (failed ? RETRY_MS : MAX_AGE_MS) || bangkokDate(now) !== bangkokDate(askedAt)
}
