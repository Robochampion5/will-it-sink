export interface Forecast { rainMm: number | null; fetchedAt: string }

const url =
  'https://api.open-meteo.com/v1/forecast?latitude=13.75&longitude=100.5&daily=precipitation_sum&forecast_days=2&timezone=Asia/Bangkok'
const maxAgeMs = 30 * 60_000

// Not Next's fetch revalidate or 'use cache': they can serve an old forecast while refreshing, or keep a failure.
let lastGood: Forecast | null = null

// Bangkok is 7 hours ahead of UTC all year.
const bangkokDate = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10)

const isRain = (mm: unknown): mm is number => typeof mm === 'number' && Number.isFinite(mm) && mm >= 0

// The higher of today's and tomorrow's rain. Never throws: any failure gives rainMm null.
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
    if (time[0] !== bangkokDate(now) || time[1] !== bangkokDate(now + 86_400_000)) throw new Error('Open-Meteo sent the wrong days')
    const [today, tomorrow] = precipitation_sum
    if (!isRain(today) || !isRain(tomorrow)) throw new Error('Open-Meteo sent no usable rain')
    lastGood = { rainMm: Math.max(today, tomorrow), fetchedAt }
    return lastGood
  } catch (error) {
    console.error('Forecast failed:', error)
    return { rainMm: null, fetchedAt }
  }
}
