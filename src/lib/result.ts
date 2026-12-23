import { assess, daysReached, limitFromCar } from '@/lib/assess'
import { loadRoads } from '@/lib/data'
import type { PlaceReports } from '@/lib/floodReports'
import type { Forecast } from '@/lib/forecast'
import { formatCm, heightMessages, readHeight, type HeightReading } from '@/lib/height'
import { outlookFromRain } from '@/lib/outlook'
import { cleanThai, TEXT, type Lang } from '@/lib/text'
import type { Car, Outlook, ParkingType, RoadRecord, Status } from '@/lib/types'

export interface Spot {
  road: RoadRecord | 'unlisted' | null // null = not chosen yet
  parking: ParkingType
  car: Car | 'unlisted' | null
  carHeight: string; garageHeight: string // as typed
}
export type RainAnswer = 'LOW' | 'WATCH' | 'HIGH'
export interface Conditions { forecast: Forecast | null; rainAnswer: RainAnswer | null; officialWarning: boolean; waterPresent: boolean }
export interface Result { status: Status; title: string; reason: string; details: string[]; needsHeight: boolean }

export const DISCLAIMER = TEXT.en.answer.disclaimer
export const FEW_RECORDS = TEXT.en.answer.fewRecords

export const EMPTY_SPOT: Spot = { road: null, parking: 'street', car: null, carHeight: '', garageHeight: '' }

export const exampleSpot = (roads: RoadRecord[], cars: Car[]): Spot => ({
  ...EMPTY_SPOT,
  road: roads.find((road) => road.id === 'bangkok-watthana|สุขุมวิท') ?? null,
  car: cars.find((car) => car.id === 'honda-city-th') ?? null,
})

export const roadName = (road: RoadRecord, lang: Lang = 'en'): string =>
  TEXT[lang].roadName(lang === 'th' ? cleanThai(road.roadTh) : road.roadEn)

export const districtName = (road: RoadRecord, lang: Lang = 'en'): string =>
  TEXT[lang].districtName(lang === 'th' ? road.districtTh : road.districtEn)

// The district matters: the same road can have a deeper flood in another one.
export const placeName = (road: RoadRecord, lang: Lang = 'en'): string =>
  TEXT[lang].place(roadName(road, lang), districtName(road, lang))

export const carName = (car: Spot['car'], lang: Lang = 'en'): string =>
  car && car !== 'unlisted' ? `${car.make} ${car.model}`.replace(/\s*\([^)]*\)/g, '') : TEXT[lang].car

export function heightOf({ parking, car, carHeight, garageHeight }: Spot): HeightReading {
  if (parking === 'basement') return readHeight(garageHeight, 'garage')
  if (parking === 'street' && car === 'unlisted') return readHeight(carHeight, 'car')
  const limitCm = parking === 'street' && car && car !== 'unlisted' ? limitFromCar(car) : null
  return { limitCm, problem: null, suggestCm: null }
}

const cityWorstCm = Math.max(...loadRoads().map((road) => road.worstCm))

const forecastOutlook = (c: Conditions): Outlook => outlookFromRain(c.forecast?.rainMm ?? null, false)

export function outlookNow(c: Conditions): Outlook {
  if (c.officialWarning) return 'HIGH'
  const outlook = forecastOutlook(c)
  return outlook === 'UNKNOWN' ? (c.rainAnswer ?? 'UNKNOWN') : outlook
}

function whyHigh(c: Conditions, lang: Lang): string {
  const t = TEXT[lang].answer
  if (c.officialWarning) return t.officialWarning
  return forecastOutlook(c) === 'HIGH' ? t.rainForecast : t.rainExpected
}

// Puts the status from assess() into words. It never picks one itself.
export function checkSpot(spot: Spot, c: Conditions, place?: PlaceReports | null, lang: Lang = 'en'): Result | null {
  const { parking, car } = spot
  if (spot.road === null) return null
  // Water comes first: Stay away must not wait for a car to be chosen.
  if (parking === 'street' && car === null && !c.waterPresent) return null

  const road = spot.road === 'unlisted' ? null : spot.road
  const height = heightOf(spot)
  const { limitCm } = height
  const { status, planForCm } = assess({
    parking,
    limitCm,
    road,
    outlook: outlookNow(c),
    waterPresent: c.waterPresent,
    placeLevel: place?.level,
    cityWorstCm,
  })
  const t = TEXT[lang].answer
  const say = (reason: string, details: string[]): Result =>
    ({ status, title: TEXT[lang].status[status], reason, details, needsHeight: false })

  if (status === 'STAY_AWAY') return say(t.stayAway, [t.lifeFirst])
  if (parking === 'upper') return say(t.upperFloor, [c.officialWarning ? t.roadsAround : `${t.leaveIt} ${t.roadsAround}`])

  if (limitCm === null) {
    const kind = parking === 'basement' ? 'garage' : 'car'
    const [reason, ...details] = heightMessages(height, kind, kind === 'garage' ? spot.garageHeight : spot.carHeight, lang)
    const { enterGarage, enterCar, check } = TEXT[lang].height
    const title = height.problem !== 'missing' ? check : kind === 'garage' ? enterGarage : enterCar
    return { status, title, reason, details, needsHeight: true }
  }

  if (!road && place?.level === 'higher')
    return status === 'REMOVE_NOW'
      ? say(t.moveNow, [`${whyHigh(c, lang)} ${t.moreLikelySentence}`])
      : say(t.noRecordBut(t.moreLikely), [t.parkHigherInRain, t.floodsWithoutRain])

  if (!road || planForCm === null)
    return status === 'AT_RISK'
      ? say(`${whyHigh(c, lang)} ${t.noRecord}`, [t.parkHigherIfDry, t.floodsWithoutRain])
      : say(t.cannotJudge, [t.parkHigherIfWater])

  const mine = parking === 'basement' ? TEXT[lang].yourBasement : TEXT[lang].yourCar(carName(car, lang))
  const where = placeName(road, lang)
  const worst = formatCm(road.worstCm, lang)
  const floodedTo = t.flooded(where, worst)
  const few = road.planWorstCm > road.worstCm ? [t.fewRecords] : []

  // With 1 or 2 flood days, only a garage entrance above the deepest flood in the city is safe.
  const whySafe =
    road.floodDays < 3 ? t.safeInCity(formatCm(cityWorstCm, lang), formatCm(limitCm, lang)) : t.safe(where, worst, mine)
  if (status === 'SAFE') return say(whySafe, [...(c.officialWarning ? [] : [t.canLeaveIt]), ...few])
  if (status === 'REMOVE_NOW') return say(t.moveNow, [`${whyHigh(c, lang)} ${floodedTo}`, ...few])

  const atRisk = (reason: string) => say(reason, [t.floodsWithoutRain, ...few])
  if (daysReached(road, limitCm) > 0) return atRisk(`${floodedTo} ${t.deepEnough(mine)}`)
  if (limitCm > planForCm) return atRisk(road.floodDays === 1 ? t.floodedOnce(where) : t.floodedTwice(where))
  return atRisk(`${floodedTo} ${t.deeperCould(mine)}`)
}
