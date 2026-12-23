'use client'

import dynamic from 'next/dynamic'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { bangkokDate } from '@/lib/bangkokDate'
import { loadCars, loadParking, loadRoads } from '@/lib/data'
import type { Forecast } from '@/lib/forecast'
import { fetchForecast, needsRefresh } from '@/lib/forecastClient'
import { fetchFloodReports, type FloodReports } from '@/lib/floodReports'
import { drawingKey, placeText, roadsReachedText } from '@/lib/panels'
import { findSafeParking } from '@/lib/parking'
import { forgetCar, rememberCar, rememberedCar } from '@/lib/rememberCar'
import { carName, checkSpot, EMPTY_SPOT, exampleSpot, heightOf, type RainAnswer, type Spot } from '@/lib/result'
import { readShare, shareHash, type Pin } from '@/lib/share'
import { joinSentences } from '@/lib/text'
import { Describe } from './Describe'
import { FloodHistory } from './FloodHistory'
import { useLang } from './LangContext'
import { MapBoundary } from './MapBoundary'
import { PlaceReports } from './PlaceReports'
import { RainPanel } from './RainPanel'
import { SafeParkingList } from './SafeParkingList'
import { Share } from './Share'
import { SpotDrawing } from './SpotDrawing'
import { StatusCard } from './StatusCard'
import { TopBar } from './TopBar'
import { judgeNotice, WarningReader, type Notice } from './WarningReader'

const roads = loadRoads()
const cars = loadCars()
const parking = loadParking()
const noSubscribe = () => () => {}

const MapView = dynamic(() => import('./MapView').then((m) => m.MapView), {
  ssr: false,
  loading: () => <div className="panel map-wait" />,
})

// The rain, and what the driver told us when there was no forecast. Their answer ends with the day or a good forecast.
function useRain() {
  const [forecast, setForecast] = useState<Forecast | null>(null)
  const [rainAnswer, setRainAnswer] = useState<RainAnswer | null>(null)
  useEffect(() => {
    let gone = false
    let latest: Forecast | null = null
    let askedAt = 0
    let asks = 0
    const ask = async () => {
      if (bangkokDate(Date.now()) !== bangkokDate(askedAt)) {
        setRainAnswer(null)
        setForecast(null) // yesterday's rain must not show as today's
      }
      askedAt = Date.now()
      const mine = ++asks
      const next = await fetchForecast()
      if (gone || mine !== asks) return
      latest = next
      setForecast(next)
      if (next.rainMm !== null) setRainAnswer(null)
    }
    const askIfOld = () => {
      if (needsRefresh(latest, askedAt, Date.now())) void ask()
    }
    askIfOld()
    const timer = setInterval(askIfOld, 60_000)
    document.addEventListener('visibilitychange', askIfOld)
    window.addEventListener('online', askIfOld)
    return () => {
      gone = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', askIfOld)
      window.removeEventListener('online', askIfOld)
    }
  }, [])
  return { forecast, rainAnswer, setRainAnswer }
}

// The public flood reports, fetched when a road is first chosen. null until then, and if the file can't be read.
// One request at a time. After a failure, another road or a moved pin tries again.
function useFloodReports(road: Spot['road'], movedPin: Pin | null) {
  const [reports, setReports] = useState<FloodReports | null>(null)
  const asking = useRef(false)
  useEffect(() => {
    if (!road || reports || asking.current) return
    asking.current = true
    void fetchFloodReports().then((next) => {
      asking.current = false
      if (next) setReports(next)
    })
  }, [road, movedPin, reports])
  return reports
}

/** ai: show the two boxes that ask Gemini. Everything else works without them. */
export function Checker({ ai = false }: { ai?: boolean }) {
  const { lang, t } = useLang()
  const [spot, setSpot] = useState(EMPTY_SPOT)
  const [example, setExample] = useState(false)
  const [waterPresent, setWaterPresent] = useState(false)
  const [warningTicked, setWarningTicked] = useState(false) // by hand
  const [notice, setNotice] = useState<Notice | null>(null)
  const [movedPin, setMovedPin] = useState<Pin | null>(null)
  const { forecast, rainAnswer, setRainAnswer } = useRain()
  const [mapBroken, setMapBroken] = useState(false)
  const answer = useRef<HTMLElement>(null)
  // Read again on every render. false while prerendering.
  const remembered = useSyncExternalStore(noSubscribe, () => rememberedCar(cars) !== null, () => false)

  // A shared link and the remembered car are read after mount: the page is prerendered without them.
  // Water and the warning are never touched here, so a link can't untick them.
  useEffect(() => {
    const openLink = () => {
      if (!window.location.hash) return
      const link = readShare(window.location.hash, roads, cars)
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
      if (!link) return
      // Not through change(): the link's garage height belongs to the link's road.
      setSpot({ ...link.spot, car: link.spot.car ?? rememberedCar(cars) })
      setMovedPin(link.pin)
      setExample(false)
    }
    const car = rememberedCar(cars)
    // With no car, the spot must stay the same object: a new one looks like a change and drops an open question.
    // Once, after mount: the prerendered page can't know the stored car.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (car) setSpot((now) => (now.car ? now : { ...now, car }))
    openLink()
    window.addEventListener('hashchange', openLink)
    return () => window.removeEventListener('hashchange', openLink)
  }, [])

  // The button that was pressed is gone, so the answer takes the focus.
  useEffect(() => {
    if (example) answer.current?.focus()
  }, [example])

  const { road, car } = spot
  const listed = road !== 'unlisted' ? road : null

  // Ticking "water" stays ticked when the road changes: clearing it could send someone to a car standing in water.
  const change = (next: Spot) => {
    if (next.road !== road || next.parking !== spot.parking || next.car !== car) setExample(false)
    if (next.road !== road) setMovedPin(null)
    // The height belongs to the garage on the old road.
    const otherGarage = road !== null && next.road !== road
    setSpot(otherGarage ? { ...next, garageHeight: '' } : next)
  }

  const forget = () => {
    forgetCar()
    setExample(false)
    setSpot((now) => ({ ...now, car: null }))
  }

  // A warning the reader read is judged again for each road and pin. The box unticks only when that warning is for
  // somewhere else, and never if the driver ticked it.
  // A moved pin can be in another district, so then the driver is asked.
  const district = listed && !movedPin ? listed.districtEn : null
  const noticeSpot = JSON.stringify([listed?.id, movedPin])
  const noticeFits = notice?.used === true && judgeNotice(notice, district, noticeSpot) !== 'otherDistrict'
  const officialWarning = warningTicked || noticeFits
  const tickWarning = (ticked: boolean) => {
    setWarningTicked(ticked)
    if (!ticked) setNotice(null)
  }

  const conditions = { forecast, rainAnswer, officialWarning, waterPresent }
  const pin = useMemo(() => movedPin ?? (listed && { lat: listed.lat, lon: listed.lon }), [movedPin, listed])
  const reports = useFloodReports(road, movedPin)
  const place = reports && pin ? reports.at(pin) : null
  const result = checkSpot(spot, conditions, listed ? null : place, lang)
  // In English in both languages, so changing the language keeps the note under the Share button.
  const sameAnswer = lang === 'en' ? result : checkSpot(spot, conditions, listed ? null : place)
  const stay = result?.status === 'STAY_AWAY'
  // An approximate area is not where the car is, so reports near it would mislead.
  const approximate = listed?.precision === 'district' && !movedPin
  const nearby = reports && !approximate ? placeText(spot, conditions, place, pin !== null, lang) : null
  // On a road without records this follows the map, where the tap happens. Otherwise it is extra, after the history.
  const nearbyFirst = !listed && nearby !== null
  const reportsPanel = !stay && (
    <div className={listed ? 'history' : 'history own-height'}>
      <PlaceReports text={nearby} reached={pin && roadsReachedText(spot, lang)} />
    </div>
  )
  // Read out after a tap, unless the answer already says it.
  const spoken = result && movedPin && nearby && !result.reason.includes(t.answer.moreLikely) ? joinSentences([nearby.title, ...nearby.lines], lang) : ''
  const showParking = result !== null && !stay
  const link = shareHash(spot)
  // Thai has no full stops or commas between these.
  const [comma, stop] = lang === 'en' ? [',', '.'] : ['', '']
  const places = useMemo(() => (showParking && pin ? findSafeParking(pin, parking, 3, lang) : []), [showParking, pin, lang])

  return (
    <>
      {/* Only a car the driver picks is remembered, never the example's or a link's. */}
      <TopBar roads={roads} cars={cars} spot={spot} onChange={change} onPickCar={rememberCar} onForget={remembered ? forget : null}>
        {ai && !waterPresent && (
          <Describe
            roads={roads}
            cars={cars}
            spot={spot}
            pin={movedPin}
            onFill={(next) => {
              setSpot(next)
              if (next.road !== road) setMovedPin(null)
              setExample(false)
            }}
            onWater={() => setWaterPresent(true)}
          />
        )}
      </TopBar>
      <main>
        {/* Always on the page, so screen readers read out the first answer too. */}
        <p role="status" className="sr-only">
          {result && joinSentences([result.title, result.reason], lang)}
        </p>
        <p aria-live="polite" className="sr-only">
          {spoken}
        </p>
        {example && <p className="example">{t.start.isExample}</p>}
        {result ? (
          <>
            <section className="hero" ref={answer} tabIndex={-1} aria-label={t.answer.label}>
              <StatusCard result={result} parking={spot.parking} waterPresent={waterPresent} onWaterChange={setWaterPresent}>
                {!stay && link && <Share spot={spot} pin={movedPin} answer={`${sameAnswer?.title} ${sameAnswer?.reason}`} />}
              </StatusCard>
              <SpotDrawing
                parking={spot.parking}
                body={car && car !== 'unlisted' ? car.body : 'sedan'}
                limitCm={heightOf(spot).limitCm}
                worstCm={listed?.worstCm ?? null}
                drawingKey={drawingKey(spot, lang)}
                carName={carName(car, lang)}
              />
            </section>
            <div className={stay ? 'wide' : 'side'}>
              <SafeParkingList
                status={result.status}
                places={places}
                needsPin={pin === null}
                mapBroken={mapBroken}
                officialWarning={officialWarning}
                hasRecord={listed !== null}
              />
            </div>
          </>
        ) : (
          <section className="panel start">
            <h2>{t.start.title}</h2>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSpot(exampleSpot(roads, cars))
                setMovedPin(null)
                setExample(true)
              }}
            >
              {t.start.example}
            </button>
          </section>
        )}
        {!stay && (
          <div className={result ? 'map-slot' : 'wide'}>
            <MapBoundary onBreak={() => setMapBroken(true)}>
              <MapView roads={roads} road={road} pin={pin} places={places} onPinChange={setMovedPin} />
            </MapBoundary>
          </div>
        )}
        {result && (
          <>
            {nearbyFirst && reportsPanel}
            <div className="side">
              <RainPanel
                conditions={conditions}
                loading={forecast === null}
                onRainAnswer={setRainAnswer}
                onWarning={tickWarning}
              >
                {ai && !stay && <WarningReader notice={notice} onNotice={setNotice} district={district} spot={noticeSpot} />}
              </RainPanel>
            </div>
            {listed && (
              <div className="history">
                <FloodHistory spot={spot} />
              </div>
            )}
            {!nearbyFirst && reportsPanel}
          </>
        )}
      </main>
      <footer>
        {t.footer.records} <a href="https://doi.org/10.5281/zenodo.23260465">ThaiFloodRisk.com</a>{comma} {t.footer.recordsFrom}{' '}
        (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>){stop} {t.footer.roads} ©{' '}
        <a href="https://www.openstreetmap.org/copyright">{t.footer.contributors}</a>{stop} {t.footer.forecast}{' '}
        <a href="https://open-meteo.com/">Open-Meteo</a>{stop} {t.footer.reports}{' '}
        <a href="https://bangkok.traffy.in.th">Traffy Fondue</a>{stop}
      </footer>
    </>
  )
}
