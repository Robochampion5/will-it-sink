export interface RainDay { date: string; rainMm: number | null } // null = no usable number for that day, never 0 instead
// rainMm is the higher of today and tomorrow, the only days the answer uses. days: 7 on success, [] on failure.
export interface Forecast { rainMm: number | null; days: RainDay[]; fetchedAt: string }

const url =
  'https://api.open-meteo.com/v1/forecast?latitude=13.75&longitude=100.5&daily=precipitation_sum&forecast_days=7&timezone=Asia/Bangkok'
const maxAgeMs = 30 * 60_000
const DAYS = 7
const dayMs = 86_400_000

// Not Next's fetch revalidate or 'use cache': they can serve an old forecast while refreshing, or keep a failure.
let lastGood: Forecast | null = null

// Bangkok is 7 hours ahead of UTC all year.
const bangkokDate = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10)

const isRain = (mm: unknown): mm is number => typeof mm === 'number' && Number.isFinite(mm) && mm >= 0

// Never throws: any failure, or a bad today or tomorrow, gives rainMm null.
export async function getForecast(): Promise<Forecast> {
  const now = Date.now()
  if (lastGood) {
    const fetched = Date.parse(lastGood.fetchedAt)
    if (now >= fetched && now - fetched < maxAgeMs && bangkokDate(now) === bangkokDate(fetched)) return lastGood
  }

  const fetchedAt = new Date(now).toISOString()
  try {
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
    if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`)
    const { time, precipitation_sum } = (await response.json()).daily
    const days = Array.from({ length: DAYS }, (_, i): RainDay => {
      const date = bangkokDate(now + i * dayMs)
      return { date, rainMm: time[i] === date && isRain(precipitation_sum[i]) ? precipitation_sum[i] : null }
    })
    const [today, tomorrow] = days.map((day) => day.rainMm)
    if (today === null || tomorrow === null) throw new Error('Open-Meteo sent no usable rain for today and tomorrow')
    lastGood = { rainMm: Math.max(today, tomorrow), days, fetchedAt }
    return lastGood
  } catch (error) {
    console.error('Forecast failed:', error)
    return { rainMm: null, days: [], fetchedAt }
  }
}
