import { assess, daysReached, limitFromCar } from '@/lib/assess'
import type { PlaceReports } from '@/lib/floodReports'
import type { Forecast } from '@/lib/forecast'
import { formatCm, heightMessages, readHeight, type HeightReading } from '@/lib/height'
import { outlookFromRain } from '@/lib/outlook'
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

export const DISCLAIMER = 'Based on past floods. This is not a guarantee. Follow official warnings first.'
export const FEW_RECORDS = "We have few records here, so we're being extra careful."
const FLOODS_WITHOUT_RAIN = 'Roads here can also flood on days with little rain in the forecast.'
export const MORE_LIKELY = 'this spot is more likely than most to get a flood report'
const MOVE_NOW = 'If the road is still dry, move your car now.'

const labels: Record<Status, string> = {
  SAFE: 'Safe',
  AT_RISK: 'At risk',
  REMOVE_NOW: 'Remove now',
  STAY_AWAY: 'Stay away',
  NOT_ENOUGH_DATA: 'Not enough data',
}

export const EMPTY_SPOT: Spot = { road: null, parking: 'street', car: null, carHeight: '', garageHeight: '' }

export const exampleSpot = (roads: RoadRecord[], cars: Car[]): Spot => ({
  ...EMPTY_SPOT,
  road: roads.find((road) => road.id === 'bangkok-watthana|สุขุมวิท') ?? null,
  car: cars.find((car) => car.id === 'honda-city-th') ?? null,
})

// The district matters: the same road can have a deeper flood in another one.
export const placeName = (road: RoadRecord): string => `${road.roadEn} in ${road.districtEn}`

export const carName = (car: Spot['car']): string =>
  car && car !== 'unlisted' ? `${car.make} ${car.model}`.replace(/\s*\([^)]*\)/g, '') : 'car'

export function heightOf({ parking, car, carHeight, garageHeight }: Spot): HeightReading {
  if (parking === 'basement') return readHeight(garageHeight, 'garage')
  if (parking === 'street' && car === 'unlisted') return readHeight(carHeight, 'car')
  const limitCm = parking === 'street' && car && car !== 'unlisted' ? limitFromCar(car) : null
  return { limitCm, problem: null, suggestCm: null }
}

const forecastOutlook = (c: Conditions): Outlook => outlookFromRain(c.forecast?.rainMm ?? null, false)

export function outlookNow(c: Conditions): Outlook {
  if (c.officialWarning) return 'HIGH'
  const outlook = forecastOutlook(c)
  return outlook === 'UNKNOWN' ? (c.rainAnswer ?? 'UNKNOWN') : outlook
}

function whyHigh(c: Conditions): string {
  if (c.officialWarning) return 'There is an official flood warning.'
  return forecastOutlook(c) === 'HIGH' ? 'Heavy rain is forecast.' : 'Heavy rain is expected.'
}

// Puts the status from assess() into words. It never picks one itself.
export function checkSpot(spot: Spot, c: Conditions, place?: PlaceReports | null): Result | null {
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
  })
  const say = (reason: string, details: string[]): Result => ({ status, title: labels[status], reason, details, needsHeight: false })

  if (status === 'STAY_AWAY') return say('Water is already there. Do not go to your car.', ["A car can be replaced. You can't."])
  if (parking === 'upper')
    return say("Street floods can't reach an upper floor.", [
      `${c.officialWarning ? '' : 'Leave it there. '}The roads around it can still flood, so check before you drive.`,
    ])

  if (limitCm === null) {
    const kind = parking === 'basement' ? 'garage' : 'car'
    const [reason, ...details] = heightMessages(height, kind, kind === 'garage' ? spot.garageHeight : spot.carHeight)
    const wanted = kind === 'garage' ? 'your garage entrance' : "your car's underside"
    const title = height.problem === 'missing' ? `Enter the height of ${wanted}` : 'Check the height'
    return { status, title, reason, details, needsHeight: true }
  }

  if (!road && place?.level === 'higher')
    return status === 'REMOVE_NOW'
      ? say(MOVE_NOW, [`${whyHigh(c)} This spot is more likely than most to get a flood report.`])
      : say(`We have no flood record for this road, but ${MORE_LIKELY}.`, [
          'Park somewhere higher when rain is coming.',
          FLOODS_WITHOUT_RAIN,
        ])

  if (!road || planForCm === null)
    return status === 'AT_RISK'
      ? say(`${whyHigh(c)} We have no flood record for this road.`, ['If the road is still dry, park somewhere higher to be careful.', FLOODS_WITHOUT_RAIN])
      : say("We have no flood record for this road, so we can't judge it.", [
          'If water gathers here when it rains, park somewhere higher.',
        ])

  const mine = parking === 'basement' ? 'your basement' : `your ${carName(car)}`
  const worst = formatCm(road.worstCm)
  const floodedTo = `${placeName(road)} has flooded up to ${worst}.`
  const few = road.planWorstCm > road.worstCm ? [FEW_RECORDS] : []

  if (status === 'SAFE')
    return say(`The worst flood on ${placeName(road)} was ${worst}. That doesn't reach ${mine}.`, [...(c.officialWarning ? [] : ['You can leave it where it is.']), ...few])
  if (status === 'REMOVE_NOW') return say(MOVE_NOW, [`${whyHigh(c)} ${floodedTo}`, ...few])

  const atRisk = (reason: string) => say(reason, [FLOODS_WITHOUT_RAIN, ...few])
  if (daysReached(road, limitCm) > 0) return atRisk(`${floodedTo} That's deep enough to reach ${mine}.`)
  if (limitCm > planForCm)
    return atRisk(`${placeName(road)} has flooded only ${road.floodDays === 1 ? 'once' : 'twice'} on record, so we can't call it safe.`)
  return atRisk(`${floodedTo} A deeper flood could reach ${mine}.`)
}
