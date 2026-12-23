'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { bangkokDate } from '@/lib/bangkokDate'
import { dateText } from '@/lib/panels'
import { shrinkPicture } from '@/lib/picture'
import { DISTRICTS } from '@/lib/districts'
import { TEXT, type Lang } from '@/lib/text'
import { judgeWarning, MAX_WARNING_TEXT, type Warning, type WarningAnswer } from '@/lib/warning'
import { useLang } from './LangContext'
import { useAsk } from './useAsk'
import './ai.css'

// A warning that was read, and what the driver answered about it. The page keeps it, so it is judged again for a new road.
export interface Notice {
  warning: Warning
  lang: Lang // of the summary
  sample: boolean
  today: string
  isNow: boolean
  inArea: { spot: string; yes: boolean } | null // the answer counts only for the spot it was given for
  used: boolean // "Yes" to "Use this warning?"
}

/** spot: any text that changes with the road or the pin. district: null for a road we have no record of. */
export const judgeNotice = ({ warning, today, isNow, inArea }: Notice, district: string | null, spot: string): WarningAnswer =>
  judgeWarning(warning, { today, district, isNow, inArea: inArea?.spot === spot ? inArea.yes : null })

// The page may have been open since yesterday, so the day is checked again.
function tickNow(notice: Notice, district: string | null, spot: string): Notice {
  const today = bangkokDate(Date.now())
  const next = { ...notice, today, isNow: notice.isNow && today === notice.today }
  return { ...next, used: judgeNotice(next, district, spot) === 'fits' }
}

function districtList(names: string[], lang: Lang, wholeCity = false): string {
  const districts = names.map((name) => TEXT[lang].districtName(lang === 'th' ? DISTRICTS[name] : name))
  return [...(wholeCity ? [TEXT[lang].ai.wholeCity] : []), ...districts].join(lang === 'th' ? ' ' : ', ')
}

function daysText({ startDate, endDate }: Warning, lang: Lang): string | null {
  const t = TEXT[lang].ai
  if (startDate && endDate)
    return startDate === endDate ? t.oneDay(dateText(startDate, lang)) : t.days(dateText(startDate, lang), dateText(endDate, lang))
  if (startDate) return t.fromDay(dateText(startDate, lang))
  return endDate ? t.untilDay(dateText(endDate, lang)) : null
}

export function WarningReader({ notice, onNotice, district, spot }: {
  notice: Notice | null
  onNotice: (notice: Notice | null) => void
  district: string | null
  spot: string
}) {
  const { lang, t } = useLang()
  const id = useId()
  const [open, setOpen] = useState(notice !== null)
  const [text, setText] = useState('')
  const [picture, setPicture] = useState<File | null>(null)
  const [sampleText, setSampleText] = useState<string | null>(null)
  const { state, ask, cancel, clear } = useAsk<Warning>('/api/warning')
  const box = useRef<HTMLDivElement>(null)
  const answer = notice && judgeNotice(notice, district, spot)
  const busy = state === 'busy'

  // The button that was pressed is gone, so what came next takes the focus.
  const step = `${open} ${busy} ${notice !== null} ${answer} ${notice?.used} ${picture !== null}`
  const lastStep = useRef(step)
  useEffect(() => {
    if (lastStep.current === step) return
    lastStep.current = step
    if (document.activeElement === document.body) box.current?.focus()
  }, [step])

  if (!open)
    return (
      <div className="ai" ref={box} tabIndex={-1}>
        <button type="button" className="ai-open" aria-expanded={false} onClick={() => setOpen(true)}>
          {t.ai.openWarning}
        </button>
      </div>
    )

  const reset = () => {
    cancel()
    onNotice(null)
    setText('')
    setPicture(null)
    setSampleText(null)
  }
  const send = () => {
    const sample = !picture && sampleText !== null
    const body = picture ? shrinkPicture(picture).then((jpeg) => jpeg && { jpeg, lang }) : { text, lang }
    onNotice(null)
    void ask(body, (warning) =>
      onNotice({ warning, lang, sample, today: bangkokDate(Date.now()), isNow: false, inArea: null, used: false }),
    )
  }
  const yesNo = (yes: () => void, no: () => void) => (
    <div className="ai-row">
      <button type="button" className="btn" onClick={yes}>{t.ai.yes}</button>
      <button type="button" className="btn" onClick={no}>{t.ai.no}</button>
    </div>
  )

  const say = () => {
    if (!notice) return null
    const { warning } = notice
    const where = districtList(warning.districts, lang, warning.wholeCity)
    const day = (date: string | null) => dateText(date!, lang)
    const area = (yes: boolean) => () => onNotice({ ...notice, inArea: { spot, yes } })
    switch (answer) {
      case 'notWarning':
        return <p>{t.ai.notWarning}</p>
      case 'elsewhere':
        return <p>{t.ai.elsewhere}</p>
      case 'otherDistrict':
        return <p>{t.ai.otherDistrict(where, district ? districtList([district], lang) : t.ai.myArea)}</p>
      case 'ended':
        return <p>{t.ai.ended(day(warning.endDate))}</p>
      case 'old':
        return <p>{t.ai.old(day(warning.startDate))}</p>
      case 'later':
        return <p>{t.ai.later(day(warning.startDate))}</p>
      case 'askDistrict':
        return <><p>{t.ai.askDistrict(where)}</p>{yesNo(area(true), area(false))}</>
      case 'askDate':
        return <><p>{t.ai.askDate}</p>{yesNo(() => onNotice({ ...notice, isNow: true }), reset)}</>
      default: {
        const days = daysText(warning, lang)
        // The summary was written in one language, and an English screen shows no Thai.
        const summary = notice.lang === lang && !(lang === 'en' && /[\u0e00-\u0e7f]/.test(warning.summary)) && warning.summary
        return (
          <>
            {summary && <p>{summary}</p>}
            <p>{t.ai.warningFor(where)}</p>
            {days && <p>{days}</p>}
            {notice.used ? <p><b>{t.ai.used}</b></p> : (
              <>
                <p><b>{t.ai.useIt}</b></p>
                <p className="msg">{t.ai.cannotCheck}</p>
                {yesNo(() => onNotice(tickNow(notice, district, spot)), reset)}
              </>
            )}
          </>
        )
      }
    }
  }

  return (
    <div className="ai" ref={box} tabIndex={-1}>
      {!notice && !busy && (
        <>
          {picture ? (
            <div className="ai-row">
              <p>{t.ai.pictureAdded}</p>
              <button type="button" className="btn" onClick={() => setPicture(null)}>{t.ai.removePicture}</button>
            </div>
          ) : (
            <>
              <label htmlFor={id}>{t.ai.warningBox}</label>
              <textarea
                id={id}
                className="box"
                rows={4}
                maxLength={MAX_WARNING_TEXT}
                value={text}
                onChange={(e) => {
                  setText(e.target.value)
                  if (e.target.value === '') setSampleText(null) // an edited sample is still a sample
                  clear()
                }}
              />
              {sampleText !== null && <p className="example">{t.ai.isSample}</p>}
              <div className="ai-row">
                <label className="btn ai-file">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      setPicture(e.target.files?.[0] ?? null)
                      clear()
                    }}
                  />
                  {t.ai.addPicture}
                </label>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const sample = t.ai.sample(dateText(bangkokDate(Date.now()), lang))
                    setSampleText(sample)
                    setText(sample)
                    clear()
                  }}
                >
                  {t.ai.trySample}
                </button>
              </div>
            </>
          )}
          <p className="msg">{t.ai.privacy}</p>
        </>
      )}
      {notice?.sample && <p className="example">{t.ai.isSample}</p>}
      <div role="status">
        {busy && <p>{t.ai.readingWarning}</p>}
        {state === 'failed' && <p>{t.ai.warningFailed}</p>}
        {say()}
      </div>
      <div className="ai-row">
        {!notice && !busy && (
          <button type="button" className="btn ai-send" disabled={!picture && !text.trim()} onClick={send}>
            {t.ai.readWarning}
          </button>
        )}
        {busy ? (
          <button type="button" className="btn" onClick={cancel}>{t.ai.cancel}</button>
        ) : (
          !(notice?.used && answer !== 'otherDistrict') && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                reset()
                setOpen(false)
              }}
            >
              {t.ai.close}
            </button>
          )
        )}
      </div>
    </div>
  )
}
