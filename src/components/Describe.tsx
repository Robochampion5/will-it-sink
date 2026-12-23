'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { fillSpot, MAX_DESCRIPTION, type Described, type Filled } from '@/lib/describe'
import { formatCm } from '@/lib/height'
import { placeName, type Spot } from '@/lib/result'
import type { Car, RoadRecord } from '@/lib/types'
import { useLang } from './LangContext'
import { useAsk } from './useAsk'
import './ai.css'

/** Fills in the normal boxes from the driver's own words. It never picks an answer. */
export function Describe({ roads, cars, spot, pin, onFill, onWater }: {
  roads: RoadRecord[]
  cars: Car[]
  spot: Spot
  pin: unknown // moved by the driver
  onFill: (spot: Spot) => void
  onWater: () => void
}) {
  const { lang, t } = useLang()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [found, setFound] = useState<Filled | null>(null)
  const [waitingFor, setWaitingFor] = useState<Spot | null>(null) // the question is dropped once this spot changes
  const { state, ask, cancel, clear } = useAsk<Described>('/api/describe', spot, pin)
  const box = useRef<HTMLDivElement>(null)
  const busy = state === 'busy'
  const confirm = found !== null && waitingFor === spot
  const shown = confirm || waitingFor === null ? found : null

  const step = `${open} ${busy} ${found !== null} ${confirm} ${spot.road !== null} ${spot.car !== null}`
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
          {t.ai.openDescribe}
        </button>
      </div>
    )

  const close = () => {
    cancel()
    setOpen(false)
    setText('')
    setFound(null)
    setWaitingFor(null)
  }
  const fill = (next: Filled) => {
    setFound(next)
    setWaitingFor(null)
    onFill(next.spot)
  }
  const send = () => {
    setFound(null)
    void ask({ text }, (reply) => {
      const next = fillSpot(reply, text, roads, cars, spot.car)
      if (next.waterPresent) {
        onFill(next.spot)
        onWater() // Stay away. This box goes away with it.
      } else if (next.needsYes) {
        setFound(next)
        setWaitingFor(spot)
      } else fill(next)
    })
  }
  const choices = <T,>(title: string, list: T[], name: (item: T) => string, pick: (item: T) => Partial<Spot>) => (
    <>
      <p><b>{title}</b></p>
      <div className="ai-row">
        {list.slice(0, 3).map((item) => (
          <button key={name(item)} type="button" className="btn" onClick={() => onFill({ ...spot, ...pick(item) })}>{name(item)}</button>
        ))}
      </div>
      {list.length > 3 && <p className="msg">{t.ai.more}</p>}
    </>
  )

  const report = (f: Filled) => {
    const needsRoad = spot.road === null
    const needsCar = spot.car === null && spot.parking === 'street'
    return (
      <>
        <p>{t.ai.filled}</p>
        {needsRoad && (f.roads.length
          ? choices(t.ai.whichRoad, f.roads, (road) => placeName(road, lang), (road) => ({ road }))
          : <p>{f.asked.road ? t.ai.unknownRoad : t.ai.noRoad}</p>)}
        {needsCar && (f.cars.length
          ? choices(t.ai.whichCar, f.cars, (car) => `${car.make} ${car.model}`, (car) => ({ car }))
          : <p>{f.asked.car ? t.ai.unknownCar : t.ai.noCar}</p>)}
        {f.noSpot && <p>{t.ai.noSpot}</p>}
      </>
    )
  }

  return (
    <div className="ai" ref={box} tabIndex={-1}>
      {!busy && !shown && (
        <>
          <label htmlFor={id}>{t.ai.describeBox}</label>
          <textarea
            id={id}
            className="box"
            rows={3}
            maxLength={MAX_DESCRIPTION}
            placeholder={t.ai.describeHint}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              clear()
            }}
          />
          <p className="msg">{t.ai.privacy}</p>
        </>
      )}
      <div role="status">
        {busy && <p>{t.ai.describing}</p>}
        {state === 'failed' && <p>{t.ai.describeFailed}</p>}
        {confirm && found.spot.road && found.spot.road !== 'unlisted' && <p>{placeName(found.spot.road, lang)}</p>}
        {confirm && (
          <p>{found.spot.parking === 'upper' ? t.ai.isUpper : t.ai.isBasement(formatCm(Number(found.spot.garageHeight), lang))}</p>
        )}
        {shown && !confirm && report(shown)}
      </div>
      <div className="ai-row">
        {confirm && (
          <>
            <button type="button" className="btn" onClick={() => fill(found)}>{t.ai.yes}</button>
            {/* The rest is still filled in. The kind of spot goes back to the normal question. */}
            <button
              type="button"
              className="btn"
              onClick={() => fill({ ...found, noSpot: true, spot: { ...found.spot, parking: 'street', garageHeight: '' } })}
            >
              {t.ai.no}
            </button>
          </>
        )}
        {!busy && !shown && (
          <button type="button" className="btn ai-send" disabled={!text.trim()} onClick={send}>{t.ai.describe}</button>
        )}
        {busy
          ? <button type="button" className="btn" onClick={cancel}>{t.ai.cancel}</button>
          : <button type="button" className="btn" onClick={close}>{t.ai.close}</button>}
      </div>
    </div>
  )
}
