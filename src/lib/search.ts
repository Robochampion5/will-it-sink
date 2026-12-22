import type { Car, RoadRecord } from '@/lib/types'

// Every typed word must be somewhere in the names. Nothing typed matches everything.
function hasWords(text: string, names: string[]): boolean {
  const all = names.join(' ').toLowerCase()
  return text.toLowerCase().split(/\s+/).every((word) => all.includes(word))
}

// People type "road" or "soi" where our names leave it out. Only whole words go, so "Railway" stays.
const withoutRoadWords = (text: string): string =>
  text
    .replaceAll('-', ' ')
    .split(/\s+/)
    .map((word) => word.replace(/^(ถนน|ถ\.|ซอย|ซ\.)/, '').replace(/^(road|rd\.?|soi)$/i, ''))
    .join(' ')

export function matchRoads(roads: RoadRecord[], text: string): RoadRecord[] {
  const typed = withoutRoadWords(text)
  return roads.filter((road) =>
    hasWords(typed, [road.roadEn, road.roadTh, road.districtEn, ...road.searchNames].map((name) => name.replaceAll('-', ' '))),
  )
}

// Only cars sold in Thailand.
export const matchCars = (cars: Car[], text: string): Car[] =>
  cars.filter((car) => car.market === 'TH' && hasWords(text, [car.make, car.model]))
