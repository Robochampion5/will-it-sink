'use client'

import { useRef } from 'react'
import type { Spot } from '@/lib/result'
import { SITE_NAME } from '@/lib/site'
import type { Car, ParkingType, RoadRecord } from '@/lib/types'
import { CarPicker } from './CarPicker'
import { HeightBox } from './HeightBox'
import { RoadPicker } from './RoadPicker'

const SPOTS: [ParkingType, string][] = [['street', 'Street'], ['basement', 'Basement'], ['upper', 'Upper floor']]

export function TopBar({ roads, cars, spot, onChange, onPickCar, onForget }: {
  roads: RoadRecord[]
  cars: Car[]
  spot: Spot
  onChange: (spot: Spot) => void
  onPickCar?: (car: Spot['car']) => void // also when it is the car already shown
  onForget?: (() => void) | null // given only while a car is remembered
}) {
  const carField = useRef<HTMLDivElement>(null)
  const change = (part: Partial<Spot>) => onChange({ ...spot, ...part })

  return (
    <header className="top">
      <div>
        <h1 className="brand">{SITE_NAME}</h1>
        <form className="ask" onSubmit={(e) => e.preventDefault()}>
          <RoadPicker roads={roads} road={spot.road} onSelect={(road) => change({ road })} />
          <fieldset className="fld" role="radiogroup">
            <legend>What kind of spot?</legend>
            <div className="seg">
              {SPOTS.map(([value, label]) => (
                <label key={value}>
                  <input type="radio" name="parking" value={value} checked={spot.parking === value} onChange={() => change({ parking: value })} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {spot.parking === 'basement' ? (
            <HeightBox
              label="How high is your garage entrance? (cm)"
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
                  Forget my car
                </button>
              )}
            </div>
          )}
          {spot.parking === 'street' && spot.car === 'unlisted' && (
            <HeightBox label="How high is its underside? (cm)" kind="car" value={spot.carHeight} onChange={(carHeight) => change({ carHeight })} />
          )}
        </form>
      </div>
    </header>
  )
}
