'use client'

import { useId, useRef } from 'react'
import { formatCm, heightMessages, readHeight, type HeightKind } from '@/lib/height'
import { useLang } from './LangContext'

export function HeightBox({ label, kind, value, onChange }: { label: string; kind: HeightKind; value: string; onChange: (text: string) => void }) {
  const { lang, t } = useLang()
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const reading = readHeight(value, kind)
  const { problem, suggestCm } = reading
  const wrong = problem === 'invalid' || problem === 'too-high'

  return (
    <div className="fld height">
      <label htmlFor={id}>{label}</label>
      <div className="unit">
        <input
          ref={input}
          id={id}
          className="box"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          aria-invalid={wrong}
          aria-describedby={`${id}say`}
          onChange={(e) => onChange(e.target.value)}
        />
        <span aria-hidden="true">{t.cm}</span>
      </div>
      <div id={`${id}say`} className={wrong ? 'msg wrong' : 'msg'} aria-live="polite">
        {heightMessages(reading, kind, value, lang).map((message) => (
          <p key={message}>{message}</p>
        ))}
      </div>
      {suggestCm !== null && (
        <button
          type="button"
          className="btn"
          onClick={() => {
            onChange(String(suggestCm))
            input.current?.focus() // this button goes away
          }}
        >
          {t.height.use(formatCm(suggestCm, lang))}
        </button>
      )}
    </div>
  )
}
