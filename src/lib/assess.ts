import type { AssessInput, Assessment, Car, RoadRecord, Status } from '@/lib/types'

// The only place that chooses a status. Comparisons are written so that bad data (such as NaN) never leads to SAFE.

export const limitFromCar = (car: Car): number => car.clearanceMm / 10

export function marginFor(floodDays: number): 10 | 15 | null {
  if (floodDays >= 3) return 10
  if (floodDays >= 1) return 15
  return null
}

// No margin here: this count explains the status and never changes it. A limit that is not a number counts every flood.
export const daysReached = (road: RoadRecord, limitCm: number): number =>
  road.floods.filter((flood) => !(flood.depthCm < limitCm)).length

// The order matters: the first rule that matches wins.
export function assess({ parking, limitCm, road, outlook, waterPresent }: AssessInput): Assessment {
  const withoutPlan = (status: Status): Assessment => ({ status, planForCm: null, marginCm: null })

  // Anything but a clear "no water" counts as water.
  if (waterPresent !== false) return withoutPlan('STAY_AWAY')

  if (parking === 'upper') return withoutPlan('SAFE')

  // 0 is valid: a flat basement entrance.
  // On a street, 100 or more is a height typed in millimetres: no car sits 1 m off the ground.
  const possible = typeof limitCm === 'number' && limitCm >= 0 && limitCm <= 300 && !(parking === 'street' && limitCm >= 100)
  if (!possible) return withoutPlan('NOT_ENOUGH_DATA')

  // A record without a real count and depth is treated as no record.
  const marginCm = road && road.planWorstCm > 0 ? marginFor(road.floodDays) : null
  if (!road || marginCm === null) return withoutPlan(outlook === 'HIGH' ? 'AT_RISK' : 'NOT_ENOUGH_DATA')

  const planForCm = road.planWorstCm + marginCm
  if (limitCm > planForCm) return { status: road.floodDays >= 3 ? 'SAFE' : 'AT_RISK', planForCm, marginCm }

  return { status: outlook === 'HIGH' ? 'REMOVE_NOW' : 'AT_RISK', planForCm, marginCm }
}
