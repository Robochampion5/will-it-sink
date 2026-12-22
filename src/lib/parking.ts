import type { ParkingPlace } from '@/lib/types'

type Point = { lat: number; lon: number }

const EARTH_RADIUS_M = 6_371_000
const MAX_DISTANCE_M = 5000
const FLOOD_ROAD_M = 100

// Haversine distance.
function metresBetween(a: Point, b: Point): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h))
}

// Callers must not show this list for STAY_AWAY: nobody should go to move a car when water is present.
export function findSafeParking(from: Point, places: ParkingPlace[], limit = 3): (ParkingPlace & { distanceM: number })[] {
  return places
    .map((place) => ({ ...place, distanceM: metresBetween(from, place) }))
    .filter((p) => p.distanceM <= MAX_DISTANCE_M) // also drops NaN, so a bad position gives an empty list
    .filter((p) => p.multistorey || p.metresFromFloodRoad === null || p.metresFromFloodRoad > FLOOD_ROAD_M)
    .sort((a, b) => Number(b.multistorey) - Number(a.multistorey) || a.distanceM - b.distanceM)
    .slice(0, limit)
}
