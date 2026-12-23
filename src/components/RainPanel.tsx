import type { ReactNode } from 'react'
import { chanceText, rainBars, rainText } from '@/lib/panels'
import type { Conditions, RainAnswer } from '@/lib/result'
import { useLang } from './LangContext'
import './panels.css'

const ANSWERS = [
  ['LOW', 'answerLow'],
  ['WATCH', 'answerWatch'],
  ['HIGH', 'answerHigh'],
] as const

interface Props {
  conditions: Conditions
  loading: boolean
  onRainAnswer: (answer: RainAnswer) => void
  onWarning: (ticked: boolean) => void
  children?: ReactNode // under the warning box
}

export function RainPanel({ conditions, loading, onRainAnswer, onWarning, children }: Props) {
  const { lang, t } = useLang()
  const { title, subtitle } = rainText(conditions, loading, lang)
  const chance = loading ? null : chanceText(conditions, lang)
  const bars = rainBars(conditions.forecast?.days ?? [], lang)
  const dry = bars.every((bar) => bar.share < 0.25) // only stubs to draw, so the chart can be short

  return (
    <section className="panel rainp" aria-busy={loading}>
      <h2>{title}</h2>
      <p className="sub">{subtitle}</p>
      {loading ? (
        <div className="rain-wait" />
      ) : bars.length ? (
        <ul className="rain" data-dry={dry || undefined}>
          {bars.map((bar, i) => (
            <li key={i}>
              <b>{bar.text}</b>
              <div aria-hidden="true">
                <i style={{ height: bar.isDry || !bar.share ? 0 : `max(3px, ${bar.share * 100}%)` }} />
              </div>
              {bar.label}
            </li>
          ))}
        </ul>
      ) : (
        <div className="ch">
          {ANSWERS.map(([answer, label]) => (
            <button
              key={answer}
              type="button"
              aria-pressed={conditions.rainAnswer === answer}
              onClick={() => onRainAnswer(answer)}
            >
              {t.rain[label]}
            </button>
          ))}
        </div>
      )}
      {chance && <p className="sub mb-3">{chance}</p>}
      <label className="tick">
        <input type="checkbox" checked={conditions.officialWarning} onChange={(e) => onWarning(e.target.checked)} />
        <span>{t.rain.warning}</span>
      </label>
      {children}
    </section>
  )
}
