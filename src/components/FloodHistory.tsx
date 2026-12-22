'use client'

import { useCallback, useState } from 'react'
import { reaches } from '@/lib/assess'
import { formatCm } from '@/lib/height'
import { depthRows, historyText, RECORDS } from '@/lib/panels'
import type { Spot } from '@/lib/result'
import { joinSentences } from '@/lib/text'
import type { RoadRecord } from '@/lib/types'
import { useLang } from './LangContext'
import './panels.css'

// The time axis is the same for every road.
const FIRST_DAY = Date.parse(RECORDS.from)
const LAST_DAY = Date.parse(RECORDS.to)
const firstYear = Number(RECORDS.from.slice(0, 4)) + 1
const YEARS = Array.from({ length: Number(RECORDS.to.slice(0, 4)) - firstYear + 1 }, (_, i) => firstYear + i)

const HEIGHT = 210
const LEFT = 50
const RIGHT = 8
const TOP = 14
const BOTTOM = 28
const STEP_CM = 20

// Drawn at its real pixel width, so the axis text is the same size on a phone and a desktop.
function Chart({ road, limitCm, label }: { road: RoadRecord; limitCm: number | null; label: string }) {
  const { lang } = useLang()
  const [width, setWidth] = useState(300)
  const measure = useCallback((box: HTMLDivElement) => {
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width || 300))
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  const max = Math.max(2 * STEP_CM, Math.ceil((Math.max(road.worstCm, limitCm ?? 0) + 4) / STEP_CM) * STEP_CM)
  const x = (date: string) => LEFT + ((Date.parse(date) - FIRST_DAY) / (LAST_DAY - FIRST_DAY)) * (width - LEFT - RIGHT)
  const y = (cm: number) => TOP + (1 - cm / max) * (HEIGHT - TOP - BOTTOM)
  const ticks = Array.from({ length: max / STEP_CM + 1 }, (_, i) => i * STEP_CM)

  return (
    <div ref={measure}>
      <svg viewBox={`0 0 ${width} ${HEIGHT}`} width="100%" height={HEIGHT} role="img" aria-label={label}>
        {ticks.map((cm) => (
          <g key={cm}>
            <path className={cm ? 'grid-line' : 'base-line'} d={`M${LEFT} ${y(cm)}H${width - RIGHT}`} />
            <text x={LEFT - 8} y={y(cm) + 4} textAnchor="end">
              {cm === max ? formatCm(cm, lang) : cm}
            </text>
          </g>
        ))}
        {YEARS.map((year) => (
          <text key={year} x={x(`${year}-01-01`)} y={HEIGHT - 6} textAnchor="middle">
            {year}
          </text>
        ))}
        {road.floods.map((flood) => {
          const reached = limitCm !== null && reaches(flood.depthCm, limitCm)
          return (
            <g
              key={flood.date}
              className={limitCm === null || reached ? 'flood' : 'flood below'}
              data-testid="flood"
              data-reached={reached}
            >
              <path d={`M${x(flood.date)} ${y(0)}V${y(flood.depthCm)}`} />
              <circle cx={x(flood.date)} cy={y(flood.depthCm)} r={3} />
            </g>
          )
        })}
        {limitCm !== null && (
          <path className="limit" data-testid="limit-line" d={`M${LEFT} ${y(limitCm)}H${width - RIGHT}`} />
        )}
      </svg>
    </div>
  )
}

export function FloodHistory({ spot }: { spot: Spot }) {
  const { lang, t } = useLang()
  if (spot.road === null) return null
  const text = historyText(spot, lang)

  if (spot.road === 'unlisted' || !text)
    return (
      <section className="panel hist">
        <h2>{t.history.none}</h2>
        <p className="sub">{t.history.noneNote}</p>
      </section>
    )

  return (
    <section className="panel hist">
      <h2>{text.title}</h2>
      <p className="sub">{text.subtitle}</p>
      <Chart road={spot.road} limitCm={text.limitCm} label={joinSentences([text.title, text.subtitle], lang)} />
      {/* The key closes the list again when the road changes. */}
      <details key={spot.road.id}>
        <summary>{t.history.showDates}</summary>
        {/* Focusable so a keyboard can scroll it. */}
        <ul tabIndex={0} aria-label={t.history.allDates}>
          {depthRows(spot.road, lang).map((row) => (
            <li key={row.date}>
              <span>{row.date}</span> <span>{row.depth}</span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  )
}
