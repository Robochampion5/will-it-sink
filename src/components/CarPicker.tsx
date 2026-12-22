'use client'

import { formatCm } from '@/lib/height'
import { EMPTY_SPOT, heightOf } from '@/lib/result'
import { matchCars } from '@/lib/search'
import { TEXT, type Lang } from '@/lib/text'
import type { Car } from '@/lib/types'
import { Combobox } from './Combobox'
import { useLang } from './LangContext'

const name = (car: Car) => `${car.make} ${car.model}`

function detail(car: Car, lang: Lang) {
  const { limitCm } = heightOf({ ...EMPTY_SPOT, car })
  const body = TEXT[lang].body[car.body]
  return limitCm === null ? body : `${body}, ${formatCm(limitCm, lang)}`
}

export function CarPicker({ cars, car, onSelect }: { cars: Car[]; car: Car | 'unlisted' | null; onSelect: (car: Car | 'unlisted') => void }) {
  const { lang, t } = useLang()
  return (
    <Combobox
      label={t.ask.car}
      placeholder={t.ask.carHint}
      unlistedLabel={t.ask.carUnlisted}
      selected={car}
      match={(text) => matchCars(cars, text)}
      text={name}
      optionKey={(c) => c.id}
      row={(c) => (
        <>
          <b>{name(c)}</b> <span>{detail(c, lang)}</span>
        </>
      )}
      onSelect={onSelect}
    />
  )
}
