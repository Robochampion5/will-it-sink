import { isInBangkok } from '@/lib/data'
import { heightOf, type Spot } from '@/lib/result'
import type { Car, ParkingType, RoadRecord } from '@/lib/types'

export interface Pin { lat: number; lon: number }

const PARKING: ParkingType[] = ['street', 'basement', 'upper']
const KEYS = ['road', 'spot', 'car', 'height', 'pin'] // in the order shareHash writes them

export const roadKey = ({ districtEn, roadEn }: RoadRecord): string =>
  `${districtEn} ${roadEn}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// Holds the spot only, never the answer, water, a warning or the forecast. Null when the spot isn't complete.
export function shareHash(spot: Spot, pin?: Pin | null): string | null {
  const { road, parking, car } = spot
  const { limitCm } = heightOf(spot)
  if (road === null || (parking !== 'upper' && limitCm === null)) return null

  const parts = [`road=${road === 'unlisted' ? 'other' : roadKey(road)}`, `spot=${parking}`]
  if (parking === 'street' && car && car !== 'unlisted') parts.push(`car=${car.id}`)
  else if (parking !== 'upper') parts.push(`height=${limitCm}`)
  if (pin && isInBangkok(pin.lat, pin.lon)) parts.push(`pin=${pin.lat.toFixed(5)},${pin.lon.toFixed(5)}`)
  return `#${parts.join('&')}`
}

// Null for any link that isn't exactly what shareHash writes. Unknown keys are ignored.
export function readShare(hash: string, roads: RoadRecord[], cars: Car[]): { spot: Spot; pin: Pin | null } | null {
  const query = new URLSearchParams(hash.replace(/^#/, ''))
  const parking = PARKING.find((type) => type === query.get('spot'))
  if (!parking) return null

  const key = query.get('road')
  const carId = query.get('car')
  const height = query.get('height') ?? ''
  const spot: Spot = {
    road: key === 'other' ? 'unlisted' : (roads.find((road) => roadKey(road) === key) ?? null),
    parking,
    car: parking !== 'street' ? null : carId === null ? 'unlisted' : (cars.find((car) => car.id === carId) ?? null),
    carHeight: parking === 'street' ? height : '',
    garageHeight: parking === 'basement' ? height : '',
  }

  const point = query.get('pin')?.split(',').map(Number)
  const pin = point ? { lat: point[0], lon: point[1] } : null

  // Writing the link again catches duplicates, extra values, badly written numbers and pins outside Bangkok.
  const given = KEYS.flatMap((name) => query.getAll(name).map((value) => `${name}=${value}`)).join('&')
  return shareHash(spot, pin) === `#${given}` ? { spot, pin } : null
}
