'use client'

import { formatCm } from '@/lib/height'
import { EMPTY_SPOT, heightOf } from '@/lib/result'
import { matchCars } from '@/lib/search'
import type { Car } from '@/lib/types'
import { Combobox } from './Combobox'

const BODY = { sedan: 'Sedan', hatchback: 'Hatchback', suv: 'SUV', mpv: 'MPV', pickup: 'Pickup' }
const name = (car: Car) => `${car.make} ${car.model}`

function detail(car: Car) {
  const { limitCm } = heightOf({ ...EMPTY_SPOT, car })
  return limitCm === null ? BODY[car.body] : `${BODY[car.body]}, ${formatCm(limitCm)}`
}

export function CarPicker({ cars, car, onSelect }: { cars: Car[]; car: Car | 'unlisted' | null; onSelect: (car: Car | 'unlisted') => void }) {
  return (
    <Combobox
      label="Which car?"
      placeholder="Choose your car"
      unlistedLabel="My car isn't listed"
      selected={car}
      match={(text) => matchCars(cars, text)}
      text={name}
      optionKey={(c) => c.id}
      row={(c) => (
        <>
          <b>{name(c)}</b> <span>{detail(c)}</span>
        </>
      )}
      onSelect={onSelect}
    />
  )
}
