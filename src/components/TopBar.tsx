'use client'

import { useRef, type ReactNode } from 'react'
import type { Spot } from '@/lib/result'
import { SITE_NAME } from '@/lib/site'
import type { Car, ParkingType, RoadRecord } from '@/lib/types'
import { CarPicker } from './CarPicker'
import { HeightBox } from './HeightBox'
import { useLang } from './LangContext'
import { RoadPicker } from './RoadPicker'

const SPOTS: ParkingType[] = ['street', 'basement', 'upper']
const LANGS = ['th', 'en'] as const

export function TopBar({ roads, cars, spot, onChange, onPickCar, onForget, children }: {
  roads: RoadRecord[]
  cars: Car[]
  spot: Spot
  onChange: (spot: Spot) => void
  onPickCar?: (car: Spot['car']) => void // also when it is the car already shown
  onForget?: (() => void) | null // given only while a car is remembered
  children?: ReactNode // above the questions
}) {
  const { lang, setLang, t } = useLang()
  const carField = useRef<HTMLDivElement>(null)
  const change = (part: Partial<Spot>) => onChange({ ...spot, ...part })

  return (
    <header className="top">
      <div>
        <div className="brandrow">
          <h1 className="brand">{SITE_NAME}</h1>
          {setLang && (
            <div className="lang" role="group" aria-label={t.language.label}>
              {LANGS.map((value) => (
                <button key={value} type="button" lang={value} aria-pressed={lang === value} onClick={() => setLang(value)}>
                  {t.language[value]}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="asks">
          {children}
          <form className="ask" onSubmit={(e) => e.preventDefault()}>
            <RoadPicker roads={roads} road={spot.road} onSelect={(road) => change({ road })} />
            <fieldset className="fld" role="radiogroup">
              <legend>{t.ask.spot}</legend>
              <div className="seg">
                {SPOTS.map((value) => (
                  <label key={value}>
                    <input type="radio" name="parking" value={value} checked={spot.parking === value} onChange={() => change({ parking: value })} />
                    <span>{t.ask[value]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {spot.parking === 'basement' ? (
              <HeightBox
                label={t.height.garageLabel}
                kind="garage"
                value={spot.garageHeight}
                onChange={(garageHeight) => change({ garageHeight })}
              />
            ) : (
              <div className="car" ref={carField}>
                <CarPicker
                  cars={cars}
                  car={spot.car}
                  onSelect={(car) => {
                    onPickCar?.(car)
                    change({ car })
                  }}
                />
                {onForget && (
                  <button
                    type="button"
                    className="forget"
                    onClick={() => {
                      onForget()
                      carField.current?.querySelector('input')?.focus() // this button goes away
                    }}
                  >
                    {t.ask.forgetCar}
                  </button>
                )}
              </div>
            )}
            {spot.parking === 'street' && spot.car === 'unlisted' && (
              <HeightBox label={t.height.carLabel} kind="car" value={spot.carHeight} onChange={(carHeight) => change({ carHeight })} />
            )}
          </form>
        </div>
      </div>
    </header>
  )
}
