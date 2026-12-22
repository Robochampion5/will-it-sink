import type { Outlook } from '@/lib/types'

// Missing or impossible rain is UNKNOWN, never LOW.
export function outlookFromRain(mm: number | null, officialWarning: boolean): Outlook {
  if (officialWarning) return 'HIGH'
  if (mm === null || !Number.isFinite(mm) || mm < 0) return 'UNKNOWN'
  if (mm < 5) return 'LOW'
  if (mm < 20) return 'WATCH'
  return 'HIGH'
}
