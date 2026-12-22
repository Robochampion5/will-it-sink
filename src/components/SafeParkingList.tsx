import { parkingText } from '@/lib/panels'
import { distanceText, MAX_PARKING_KM, type SaferPlace } from '@/lib/parking'
import type { Status } from '@/lib/types'
import { useLang } from './LangContext'

type Props = { status: Status; places: SaferPlace[]; needsPin: boolean; mapBroken?: boolean; officialWarning?: boolean; hasRecord?: boolean }

export function SafeParkingList({ status, places, needsPin, mapBroken, officialWarning, hasRecord }: Props) {
  const { lang, t } = useLang()
  const { title, note } = parkingText(status, places.some((place) => place.multistorey), officialWarning, hasRecord, lang)
  // Nobody is sent to their car when water is there.
  const stay = status === 'STAY_AWAY'
  const missing = needsPin
    ? mapBroken
      ? t.parking.needMap
      : t.map.tapToShow
    : places.length === 0 && t.parking.none(MAX_PARKING_KM)

  return (
    <section className="panel">
      <h2>{title}</h2>
      {stay || !missing ? <p className="mt-1 text-(--color-sub)">{note}</p> : <p className="mt-2">{missing}</p>}
      {!stay && !missing && (
        <ol className="mt-3">
          {places.map((place, i) => {
            const distance = distanceText(place, lang)
            return (
              <li
                key={place.id}
                className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 border-t border-(--color-line) py-3.5"
              >
                <span className="grid size-7 place-items-center rounded-full bg-[#176442] text-[15px] font-bold text-white">
                  {i + 1}
                </span>
                <div>
                  <b className="block font-semibold leading-snug text-pretty wrap-break-word">{place.shownName}</b>
                  {distance && <span className="text-(--color-sub)">{distance}</span>}
                </div>
                <a
                  className="grid min-h-11 place-items-center rounded-lg border-[1.5px] border-(--color-line) px-3 text-[15px] font-semibold hover:border-(--color-ink)"
                  href={`https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lon}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t.parking.directionsTo(place.shownName)}
                >
                  {t.parking.directions}
                </a>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
