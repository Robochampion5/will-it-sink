import type { ReactNode } from 'react'
import type { Result } from '@/lib/result'
import type { ParkingType, Status } from '@/lib/types'
import { useLang } from './LangContext'

const icons: Record<Status, string> = {
  SAFE: 'M4 13l5 5L20 6',
  AT_RISK: 'M12 3L22 20.5H2ZM12 10v4.5M12 17.4v.1',
  REMOVE_NOW: 'M4 12h15M13 5l7 7-7 7',
  STAY_AWAY: 'M5 5l14 14M19 5L5 19',
  NOT_ENOUGH_DATA: 'M8 8a4 4 0 1 1 5.5 3.7C12.3 12.3 12 13 12 14.5M12 18.5v.5',
}
// A height prompt is not a verdict, so it gets a measuring arrow instead of the question mark.
const MEASURE = 'M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4'

export function StatusCard({ result, parking, waterPresent, onWaterChange, children }: {
  result: Result
  parking: ParkingType
  waterPresent: boolean
  onWaterChange: (waterPresent: boolean) => void
  children?: ReactNode
}) {
  const { t } = useLang()
  const { status, title, reason, details, needsHeight } = result
  return (
    <div className="say" data-status={status}>
      <h2 className={needsHeight ? 'ask-height' : undefined}>
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={status === 'AT_RISK' ? 2.3 : 3.4} strokeLinecap="round" strokeLinejoin="round">
          <path d={needsHeight ? MEASURE : icons[status]} />
        </svg>
        {title}
      </h2>
      <p className="why">{reason}</p>
      {details.map((line) => (
        <p key={line}>{line}</p>
      ))}
      <label className="tick">
        <input type="checkbox" checked={waterPresent} onChange={(e) => onWaterChange(e.target.checked)} />
        <span>{parking === 'basement' ? t.answer.waterBasement : t.answer.waterStreet}</span>
      </label>
      <p className="fine">{t.answer.disclaimer}</p>
      {children}
    </div>
  )
}
