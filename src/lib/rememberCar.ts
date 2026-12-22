import type { Spot } from '@/lib/result'
import type { Car } from '@/lib/types'

const KEY = 'will-it-sink-car'

// Storage can be off or full. Then nothing is remembered and the app works as before.
export function quietly<T>(action: () => T): T | null {
  try {
    return action()
  } catch {
    return null
  }
}

export const forgetCar = (): void => void quietly(() => localStorage.removeItem(KEY))

// Keeps the id of a listed car only. Never a road, a height, water or a warning.
export function rememberCar(car: Spot['car']): void {
  forgetCar() // first, so a full storage can't keep the old car
  if (car !== null && car !== 'unlisted') quietly(() => localStorage.setItem(KEY, car.id))
}

export const rememberedCar = (cars: Car[]): Car | null =>
  quietly(() => cars.find((car) => car.id === localStorage.getItem(KEY)) ?? null)
