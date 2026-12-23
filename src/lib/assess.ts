import type { AssessInput, Assessment, Car, RoadRecord, Status } from '@/lib/types'

// The only place that chooses a status. Comparisons are written so that bad data (such as NaN) never leads to SAFE.

export const limitFromCar = (car: Car): number => car.clearanceMm / 10

export function marginFor(floodDays: number): 10 | 15 | null {
  if (floodDays >= 3) return 10
  if (floodDays >= 1) return 15
  return null
}

// Roads we draw on the map and call "floods often".
export const floodsOften = (road: RoadRecord): boolean => road.floodDays >= 3

// Equal counts as reached. A limit that is not a number counts as reached.
export const reaches = (depthCm: number, limitCm: number): boolean => !(depthCm < limitCm)

// No margin here: this count explains the status and never changes it.
export const daysReached = (road: RoadRecord, limitCm: number): number =>
  road.floods.filter((flood) => reaches(flood.depthCm, limitCm)).length

// The order matters: the first rule that matches wins.
export function assess({ parking, limitCm, road, outlook, waterPresent, placeLevel, cityWorstCm }: AssessInput): Assessment {
  const withoutPlan = (status: Status): Assessment => ({ status, planForCm: null, marginCm: null })

  // Anything but a clear "no water" counts as water.
  if (waterPresent !== false) return withoutPlan('STAY_AWAY')

  if (parking === 'upper') return withoutPlan('SAFE')

  // 0 is valid: a flat basement entrance.
  // 100 or more is treated as a height typed in millimetres.
  if (typeof limitCm !== 'number' || !(limitCm >= 0 && limitCm < 100)) return withoutPlan('NOT_ENOUGH_DATA')

  // The flood report model can only add caution, and only where we have no record.
  if (!road && placeLevel === 'higher') return withoutPlan(outlook === 'HIGH' ? 'REMOVE_NOW' : 'AT_RISK')

  // A record without a real count and depth is treated as no record.
  const marginCm = road && road.planWorstCm > 0 ? marginFor(road.floodDays) : null
  if (!road || marginCm === null) return withoutPlan(outlook === 'HIGH' ? 'AT_RISK' : 'NOT_ENOUGH_DATA')

  const planForCm = road.planWorstCm + marginCm
  if (limitCm > planForCm) {
    if (road.floodDays >= 3) return { status: 'SAFE', planForCm, marginCm }
    // 1 or 2 flood days say too little about this road. A garage entrance is safe only above the deepest flood on any
    // road plus the margin. A missing or impossible figure fails the first comparison, so it never leads to SAFE.
    if (parking === 'basement' && cityWorstCm && cityWorstCm >= road.planWorstCm && limitCm > cityWorstCm + marginCm)
      return { status: 'SAFE', planForCm: cityWorstCm + marginCm, marginCm }
    return { status: 'AT_RISK', planForCm, marginCm }
  }

  return { status: outlook === 'HIGH' ? 'REMOVE_NOW' : 'AT_RISK', planForCm, marginCm }
}
