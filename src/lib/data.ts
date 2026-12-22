import { MAX_CAR_CM } from '@/lib/height'
import type { Car, ParkingPlace, RoadRecord } from '@/lib/types'
import carsJson from '../../public/data/cars.json'
import parkingJson from '../../public/data/parking.json'
import roadsJson from '../../public/data/roads.json'

// Only what could make a safety answer wrong is checked. Bad data throws; it is never skipped or filled in.

const isBetween = (value: unknown, min: number, max: number) => typeof value === 'number' && value >= min && value <= max

// The English screen is all in English, so an English name is never empty and has no Thai letters.
const isEnglish = (value: unknown) => typeof value === 'string' && value !== '' && !/[\u0e00-\u0e7f]/.test(value)

function checkIds<T extends { id: string }>(file: string, rows: unknown): T[] {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error(`${file}: expected a list with records in it`)
  const seen = new Set<string>()
  rows.forEach((row, index) => {
    const id = row?.id
    if (typeof id !== 'string' || id === '') throw new Error(`${file}: record ${index} has no id`)
    if (seen.has(id)) throw new Error(`${file}: duplicate id "${id}"`)
    seen.add(id)
  })
  return rows
}

export const isInBangkok = (lat: unknown, lon: unknown) => isBetween(lat, 13.4, 14.1) && isBetween(lon, 100.3, 101)

function checkPosition(file: string, { id, lat, lon }: { id: string; lat: number; lon: number }) {
  if (!isInBangkok(lat, lon)) throw new Error(`${file}: "${id}" needs a lat and lon in Bangkok`)
}

export function checkRoads(rows: unknown): RoadRecord[] {
  const roads = checkIds<RoadRecord>('roads.json', rows)
  for (const road of roads) {
    const fail = (problem: string) => new Error(`roads.json: "${road.id}" ${problem}`)
    if (!Array.isArray(road.floods) || road.floods.length === 0 || road.floodDays !== road.floods.length)
      throw fail('has a floodDays that does not match its list of floods')
    if (!road.floods.every((flood) => isBetween(flood?.depthCm, 1, 300))) throw fail('has a flood depth outside 1 to 300 cm')
    if (new Set(road.floods.map((flood) => flood.date)).size !== road.floodDays) throw fail('lists the same flood date twice')
    if (road.worstCm !== Math.max(...road.floods.map((flood) => flood.depthCm)))
      throw fail('has a worstCm that is not its deepest flood')
    if (!Array.isArray(road.searchNames)) throw fail('has no searchNames list')
    if (!isEnglish(road.roadEn)) throw fail('has no English name, or one with Thai letters')
    if (!isBetween(road.planWorstCm, road.worstCm, 300)) throw fail('has a planWorstCm below its deepest flood')
    checkPosition('roads.json', road)
  }
  return roads
}

export function checkCars(rows: unknown): Car[] {
  const cars = checkIds<Car>('cars.json', rows)
  for (const car of cars) {
    if (!isBetween(car.clearanceMm, 100, MAX_CAR_CM * 10)) throw new Error(`cars.json: "${car.id}" has a clearanceMm outside 100 to 300`)
    if (typeof car.sourceUrl !== 'string' || !car.sourceUrl.startsWith('https://'))
      throw new Error(`cars.json: "${car.id}" has no https source`)
  }
  return cars
}

export function checkParking(rows: unknown): ParkingPlace[] {
  const places = checkIds<ParkingPlace>('parking.json', rows)
  for (const place of places) {
    const { id, multistorey, metresFromFloodRoad: metres } = place
    if (typeof multistorey !== 'boolean') throw new Error(`parking.json: "${id}" has a multistorey that is not true or false`)
    if (![place.nameEn, place.nearRoadEn].every((name) => name === null || isEnglish(name)))
      throw new Error(`parking.json: "${id}" has an English name that is empty, missing or has Thai letters`)
    // null means no flood road was found nearby; a missing value must not pass for that.
    if (metres !== null && !(Number.isFinite(metres) && metres >= 0))
      throw new Error(`parking.json: "${id}" has a metresFromFloodRoad that is not a distance or null`)
    checkPosition('parking.json', place)
  }
  return places
}

export const loadRoads = (): RoadRecord[] => checkRoads(roadsJson)
export const loadCars = (): Car[] => checkCars(carsJson)
export const loadParking = (): ParkingPlace[] => checkParking(parkingJson)
