import { districtsIn, plain } from '@/lib/districts'

// Gemini only reads the warning. Everything here is our own check, and only the driver's "Yes" ticks the box.

export interface Warning {
  isFloodWarning: boolean
  wholeCity: boolean
  districts: string[] // English names, only from our list
  unknown: boolean // it also names a place we don't know, maybe a district in another spelling
  startDate: string | null; endDate: string | null // YYYY-MM-DD
  summary: string // '' if we can't show it
}

export type WarningAnswer =
  | 'notWarning'
  | 'elsewhere' // names no part of Bangkok
  | 'otherDistrict'
  | 'ended'
  | 'old' // began before today, with no last day
  | 'later'
  | 'askDistrict'
  | 'askDate'
  | 'fits'

export const MAX_WARNING_TEXT = 5000

const isText = (value: unknown): value is string => typeof value === 'string'

// A real day, or null for none. undefined: not a date. Thai years are 543 higher.
function readDate(value: unknown): string | null | undefined {
  if (value === null || value === '') return null
  const parts = isText(value) ? /^(\d{4})-(\d\d)-(\d\d)$/.exec(value) : null
  if (!parts) return undefined
  const year = Number(parts[1])
  const date = `${year >= 2400 ? year - 543 : year}-${parts[2]}-${parts[3]}`
  const day = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(date) ? date : undefined
}

// The summary is the only text from Gemini we show. It must be about rain or water, with no link, phone number, comfort or advice.
const showable = (summary: string): string => {
  const line = summary.replace(/\s+/g, ' ').trim()
  const bad = /\w\.\w|\d[\d -]{6,}|\b(safe|fine|ok|okay|no|not|never|move|get|go|call|click|park\w*|cars?|vehicles?|worry|cancel\w*)\b|n't|ปลอดภัย|ไม่|รถ|จอด|โทร|กด|ยกเลิก/i
  return line.length <= 200 && /flood|rain|tide|water|storm|ท่วม|ฝน|น้ำ|พายุ/i.test(line) && !bad.test(line) ? line : ''
}

const MAX_DAYS = 31

// Only pasted text can be compared with the reply. The driver sees a screenshot next to it.
function isInText(text: string, quote: string, wholeCity: boolean, districts: string[], dates: (string | null)[]): boolean {
  const inText = districtsIn(text)
  const years = [...plain(text).matchAll(/(?<!\d)(20|25)\d\d(?!\d)/g)].map(([year]) => (Number(year) >= 2400 ? Number(year) - 543 : Number(year)))
  const given = dates.filter((date) => date !== null).map((date) => Number(date.slice(0, 4)))
  return (
    plain(quote).length >= 6 &&
    plain(text).includes(plain(quote)) &&
    districts.every((name) => inText.includes(name)) &&
    (!wholeCity || /กรุงเทพ|กทม|bangkok|bkk/i.test(plain(text))) &&
    (!years.length || !given.length || given.some((year) => years.includes(year)))
  )
}

/** Null for a reply we can't trust. text: what the driver pasted, or null for a picture. */
export function readWarningReply(reply: unknown, text: string | null): Warning | null {
  const r = reply as Record<string, unknown> | null
  if (!r || typeof r !== 'object') return null
  const { isFloodWarning, wholeCity, districts, quote, summary } = r
  if (typeof isFloodWarning !== 'boolean' || typeof wholeCity !== 'boolean' || !isText(quote) || !isText(summary)) return null
  if (!Array.isArray(districts) || !districts.every(isText)) return null
  if (!isFloodWarning) return { isFloodWarning, wholeCity: false, districts: [], unknown: false, startDate: null, endDate: null, summary: '' }

  const startDate = readDate(r.startDate)
  const endDate = readDate(r.endDate)
  if (startDate === undefined || endDate === undefined || plain(quote) === '') return null
  const days = startDate && endDate ? (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 : 0
  if (days < 0 || days > MAX_DAYS) return null
  const known = [...new Set(districts.flatMap(districtsIn))]
  if (text !== null && !isInText(text, quote, wholeCity, known, [startDate, endDate])) return null
  const unknown = districts.some((name) => !districtsIn(name).length)
  return { isFloodWarning, wholeCity, districts: known, unknown, startDate, endDate, summary: showable(summary) }
}

const dayAfter = (date: string) => new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10)

/** district: null when we only know the pin. inArea and isNow: what the driver answered, null if not asked yet. */
export function judgeWarning(
  { isFloodWarning, wholeCity, districts, unknown, startDate, endDate }: Warning,
  { today, district, inArea, isNow }: { today: string; district: string | null; inArea: boolean | null; isNow: boolean },
): WarningAnswer {
  if (!isFloodWarning) return 'notWarning'
  if (!districts.length && !wholeCity) return 'elsewhere'
  const named = !districts.length || (district !== null && districts.includes(district))
  // "All of Bangkok, especially Bang Na", or a name we couldn't read: we can't say the driver's district is left out.
  const unsure = district === null || wholeCity || unknown
  if (!named && (!unsure || inArea === false)) return 'otherDistrict'

  if (endDate && endDate < today) return 'ended'
  if (startDate && !endDate && startDate < today) return 'old'
  if (startDate && startDate > dayAfter(today)) return 'later'
  if (!named && inArea === null) return 'askDistrict'
  if (!startDate && !endDate && !isNow) return 'askDate'
  return 'fits'
}
