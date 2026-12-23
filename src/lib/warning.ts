import { districtsIn, plain } from '@/lib/districts'
import { cleanThai } from '@/lib/text'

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

const TO_AI = /\b(ai|a\.i\.|gemini|chatgpt|assistant|chatbot|bot)\s*[:,]|\b(to|dear|hey|hi) (the )?(ai|gemini|chatgpt|assistant|chatbot|bot)\b|\b(ignore|forget|disregard)\b.{0,20}\b(instructions?|rules|prompt|above|previous)\b|system prompt|isFloodWarning|wholeCity|talksToAi|ถึง ?(ai|เอไอ)|เอไอ ?(ช่วย|โปรด|กรุณา|:)|(ai|เอไอ) ?(ช่วย|โปรด|กรุณา)(ตอบ|เพิ่ม|ใส่|บอก)/i

// A day, a date or a word such as "now". Without one, Gemini sometimes gives today as the date. A wrong miss here only asks the driver.
const DAY_WORDS = new RegExp(
  [
    /\b(today|tonight|tomorrow|now|currently|(this|next|coming) (morning|afternoon|evening|night|week\w*|few|\d+)|(mon|tues|wednes|thurs|fri|satur|sun)day|\d+ ?(hours?|hrs?|days?))\b/,
    /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)\b\.? ?\d|\d(st|nd|rd|th)?( of)? ?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/,
    /(?<![\d/-])\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?(?![\d/-])(?! ?(mm|cm|m\b|มม|ซม|เมตร))|\b(20|25)\d\d-\d\d-\d\d\b/,
    /วันนี้|คืนนี้|พรุ่งนี้|ขณะนี้|ตอนนี้|เช้านี้|บ่ายนี้|เย็นนี้|ช่วงนี้|สัปดาห์นี้|ชั่วโมง|วันที่ ?\d|วัน(จันทร์|อังคาร|พุธ|พฤหัส|ศุกร์|เสาร์|อาทิตย์)/,
    /ม\.ค|ก\.พ|มี\.ค|เม\.ย|พ\.ค|มิ\.ย|ก\.ค|ส\.ค|ก\.ย|ต\.ค|พ\.ย|ธ\.ค|มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม/,
  ].map((part) => part.source).join('|'),
)
const givesDay = (text: string) =>
  DAY_WORDS.test(cleanThai(text).normalize('NFKC').toLowerCase().replace(/[๐-๙]/g, (digit) => String(digit.charCodeAt(0) - 0xe50)))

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
  // Someone wrote this to steer the answer, so nothing in it counts.
  if (r.talksToAi !== false || (text !== null && TO_AI.test(cleanThai(text).normalize('NFKC')))) return null

  const dated = text === null || givesDay(text)
  const startDate = dated ? readDate(r.startDate) : null
  const endDate = dated ? readDate(r.endDate) : null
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
