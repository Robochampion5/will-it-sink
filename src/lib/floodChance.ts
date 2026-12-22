import { outlookFromRain } from '@/lib/outlook'
import rainTable from '../../public/data/rain-table.json'

// How often a main road somewhere in Bangkok flooded on days with a forecast like this, in whole percent.
// For information only: it never chooses a status. No forecast gives null, never 0.
export function floodChance(rainMm: number | null): number | null {
  const outlook = outlookFromRain(rainMm, false)
  if (outlook === 'UNKNOWN') return null
  const { days, floodDays } = rainTable[outlook]
  return Math.round((floodDays / days) * 100)
}
