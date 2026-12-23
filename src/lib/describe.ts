import { DISTRICTS } from '@/lib/districts'
import { cleanThai } from '@/lib/text'
import { EMPTY_SPOT, type Spot } from '@/lib/result'
import { matchCars, matchRoads } from '@/lib/search'
import type { Car, ParkingType, RoadRecord } from '@/lib/types'

// Gemini only picks out the driver's words. Our lists decide which road and car they mean, and our rules give the answer.

export interface Described {
  road: string | null; car: string | null // as written, not matched yet
  spot: ParkingType | null
  entranceCm: number | null
  waterPresent: boolean // true only when the driver said so
}

export interface Filled {
  spot: Spot
  roads: RoadRecord[]; cars: Car[] // no exact match, or several: the driver chooses
  asked: { road: boolean; car: boolean } // true: the driver named one
  noSpot: boolean
  needsYes: boolean // only a basement or an upper floor can lead to Safe, so the driver confirms those
  waterPresent: boolean
}

export const MAX_DESCRIPTION = 500
const SPOTS: ParkingType[] = ['street', 'basement', 'upper']

const normal = (text: string) => cleanThai(text).normalize('NFKC').toLowerCase()

// Every number in the text as cm. A number with a unit that isn't metric doesn't count.
function heightsIn(text: string): number[] {
  const found = normal(text).matchAll(/(?<![\d.,])(\d+(?:\.\d+)?)(?![\d,]*\d)[\s-]*(millimet\w*|centimet\w*|met(?:er|re)s?|mm|cm|m(?![a-z])|มิลลิเมตร|เซนติเมตร|เซน|เมตร|มม|มิล|ซม|ม(?=[.\s]|$)|in(?:ch\w*)?(?![a-z])|f(?:t|oot|eet)(?![a-z])|["'”’′″]|นิ้ว|ฟุต)?/g)
  return [...found].flatMap(([, number, unit = '']) => {
    const value = Number(number)
    if (/^(in|f|["'”’′″]|นิ้ว|ฟุต)/.test(unit)) return []
    if (/^(mm|millimet|มม|มิล)/.test(unit)) return [value / 10]
    if (/^(m|เมตร|ม)/.test(unit)) return [value * 100]
    return [value]
  })
}

// Words that say the car is at street level. Next to them we don't believe a reply that could lead to Safe.
const OUTSIDE = /\b(outside|outdoors|street parking|(on|in|beside|by) the (street|road|soi|kerb|curb)|roadside|in front of)\b|ริมถนน|ข้างถนน|ข้างทาง|ริมทาง|ข้างนอก|หน้าบ้าน|หน้าตึก|หน้าคอนโด|หน้าอาคาร/
const GROUND = /\b(ground (floor|level)|(1st|first) (floor|level)|(floor|level) 1)\b|ชั้น ?(1|๑|หนึ่ง|ล่าง)(?!\d)/

/** Null for a reply we can't trust. */
export function readDescribeReply(reply: unknown, text: string): Described | null {
  const r = reply as Record<string, unknown> | null
  if (!r || typeof r !== 'object') return null
  const { entranceCm, waterPresent } = r
  const words = [r.road, r.car, r.spot]
  if (!words.every((value) => value === null || typeof value === 'string')) return null
  if (entranceCm !== null && !(typeof entranceCm === 'number' && Number.isFinite(entranceCm))) return null
  if (waterPresent !== null && typeof waterPresent !== 'boolean') return null
  const [road, car, spot] = words.map((value) => (value as string | null)?.trim() || null)
  if (spot && !SPOTS.includes(spot as ParkingType)) return null
  const isWritten = road !== null && normal(text).replace(/\s+/g, '').includes(normal(road).replace(/\s+/g, ''))
  const said = normal(text)
  // Water always gives Stay away, so there is nothing to guard then.
  const notBelieved = waterPresent !== true && ((spot !== 'street' && OUTSIDE.test(said)) || (spot === 'upper' && GROUND.test(said)))
  return {
    road: isWritten ? road : null,
    car,
    spot: notBelieved ? null : (spot as ParkingType | null),
    entranceCm: entranceCm !== null && heightsIn(text).some((cm) => Math.abs(cm - entranceCm) < 0.01) ? entranceCm : null,
    waterPresent: waterPresent === true,
  }
}

interface Found<T> { sure: T | null; maybe: T[] }
const NONE = { sure: null, maybe: [] }
const found = <T>(list: T[], exact: boolean): Found<T> => (exact && list.length === 1 ? { sure: list[0], maybe: [] } : { sure: null, maybe: list })

function findRoads(roads: RoadRecord[], name: string | null, text: string): Found<RoadRecord> {
  const bare = normal(name ?? '').replace(/\b(road|rd|soi)\b|ถนน|ซอย/g, '')
  if (!name || !/[a-z]{3}|[ก-๙]{2}/.test(bare)) return NONE // "Soi 4" could be anywhere
  const same = (value: string) => normal(value).replace(/^(ถนน|ถ\.|ซอย|ซ\.)|[\s-]|(road|rd\.?)$/g, '')
  // Sukhumvit 6 is not Sukhumvit 62, and not the main road. "Sukhumvit 21 (Asok)" is also just "Asok".
  const numbers = (value: string) => (normal(value).match(/\d+/g) ?? []).join()
  const names = ({ roadEn, roadTh, searchNames }: RoadRecord) => [roadEn, roadTh, ...searchNames].flatMap((other) => [other, ...other.split(/[()]/)])
  const words = bare.match(/[a-z]{3,}|[ก-๙]{2,}/g) ?? []
  const matches = matchRoads(roads, name).filter((road) =>
    names(road).some((other) => numbers(other) === numbers(name) && words.some((word) => normal(other).includes(word))),
  )
  const exact = matches.filter((road) => names(road).some((other) => same(other) === same(name)))
  const named = exact.length ? exact : matches
  // Lat Phrao is a road and a district, so the road's own name doesn't count as the district.
  const rest = normal(text).replace(normal(name), ' ')
  const here = named.filter((road) => rest.includes(normal(road.districtEn)) || rest.includes(normal(road.districtTh)))
  // "In Bang Na" is a district, not its road. "Din Daeng road" is a road.
  const isArea = Object.entries(DISTRICTS).flat().some((district) => normal(district) === normal(name).trim()) && !new RegExp(`(ถนน|ถ\\.)\\s*${normal(name)}|${normal(name)}\\s*(road|rd)\\b`).test(normal(text))
  return found(here.length ? here : named, exact.length > 0 && !isArea)
}

function findCars(cars: Car[], name: string | null): Found<Car> {
  if (!name) return NONE
  const matches = matchCars(cars, name)
  const bare = (value: string) => normal(value).replace(/\([^)]*\)/g, '').trim()
  const exact = matches.filter((car) => bare(`${car.make} ${car.model}`) === bare(name))
  return found(exact.length ? exact : matches, exact.length > 0)
}

/** now: the car already chosen. It stays when the driver doesn't mention one. */
export function fillSpot(d: Described, text: string, roads: RoadRecord[], cars: Car[], now: Spot['car'] = null): Filled {
  const road = findRoads(roads, d.road, text)
  const car = findCars(cars, d.car)
  const parking = d.spot ?? 'street'
  const spot: Spot = {
    ...EMPTY_SPOT,
    road: road.sure,
    car: d.car === null ? now : car.sure,
    parking,
    garageHeight: parking === 'basement' && d.entranceCm !== null ? String(d.entranceCm) : '',
  }
  const filled: Filled = {
    spot,
    roads: road.maybe,
    cars: car.maybe,
    asked: { road: d.road !== null, car: d.car !== null },
    noSpot: d.spot === null,
    needsYes: parking === 'upper' || spot.garageHeight !== '',
    waterPresent: d.waterPresent,
  }
  if (!d.waterPresent) return filled
  // Stay away needs a road to show at once. Nothing that could lead to Safe is filled in, in case the water box is unticked later.
  const wet: Spot = { ...spot, road: spot.road ?? 'unlisted', parking: parking === 'basement' ? 'basement' : 'street', garageHeight: '' }
  return { ...filled, spot: wet, roads: [], cars: [], needsYes: false }
}
