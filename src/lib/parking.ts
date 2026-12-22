import { cleanThai, TEXT, type Lang } from '@/lib/text'
import type { ParkingPlace } from '@/lib/types'

type Point = { lat: number; lon: number }

const EARTH_RADIUS_M = 6_371_000
export const MAX_PARKING_KM = 5
const MAX_DISTANCE_M = MAX_PARKING_KM * 1000
const FLOOD_ROAD_M = 100
const SAME_PLACE_M = 200

// Haversine distance.
function metresBetween(a: Point, b: Point): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h))
}

// OpenStreetMap often has no name for a car park, so we say what kind it is and the road beside it.
// In Thai, a name the map only has in English stays in English. A Thai name with no English one is often just
// "car park 2", so it gets the road too, and one that only says "car park" is not used.
const JUST_A_KIND = /^(ลานจอดรถ|ลาดจอดรถ|อาคารจอดรถ)$/
function nameOf(p: ParkingPlace, lang: Lang): string {
  const t = TEXT[lang].parking
  const isThai = lang === 'th'
  const thaiName = isThai && p.name && /[\u0e00-\u0e7f]/.test(p.name) ? cleanThai(p.name) : null
  if (p.nameEn) return thaiName ?? p.nameEn
  const what = thaiName && !JUST_A_KIND.test(thaiName) ? thaiName : p.multistorey ? t.multistorey : t.open
  const road = isThai && p.nearRoadTh ? cleanThai(p.nearRoadTh) : p.nearRoadEn
  return road ? t.near(what, road) : what
}

export type SaferPlace = ParkingPlace & { distanceM: number; shownName: string }

// Callers must not show this list for STAY_AWAY: nobody should go to move a car when water is present.
export function findSafeParking(from: Point, places: ParkingPlace[], limit = 3, lang: Lang = 'en'): SaferPlace[] {
  const ranked = places
    .map((place) => ({ ...place, distanceM: metresBetween(from, place) }))
    .filter((p) => p.distanceM <= MAX_DISTANCE_M) // also drops NaN, so a bad position gives an empty list
    .filter((p) => p.multistorey || p.metresFromFloodRoad === null || p.metresFromFloodRoad > FLOOD_ROAD_M)
    .sort((a, b) => Number(b.multistorey) - Number(a.multistorey) || a.distanceM - b.distanceM)

  const chosen: typeof ranked = []
  for (const place of ranked) {
    if (chosen.length >= limit) break
    if (chosen.every((other) => metresBetween(place, other) > SAME_PLACE_M)) chosen.push(place)
  }

  // Two different places with one name get their distance added, to tell them apart.
  // shortcut: two places exactly as far away still look the same, add a direction if users ever meet it.
  return chosen.map((place) => {
    const name = nameOf(place, lang)
    const shared = chosen.filter((other) => nameOf(other, lang) === name).length > 1
    return { ...place, shownName: shared ? TEXT[lang].parking.nameAndDistance(name, Math.round(place.distanceM)) : name }
  })
}

// The line under the name. null when findSafeParking() already put the distance in the name.
export function distanceText(place: SaferPlace, lang: Lang = 'en'): string | null {
  if (place.shownName !== nameOf(place, lang)) return null
  const metres = Math.max(100, Math.round(place.distanceM / 100) * 100)
  const t = TEXT[lang].parking
  return metres < 1000 ? t.metresAway(metres) : t.kilometresAway((place.distanceM / 1000).toFixed(1))
}
