'use client'

import L from 'leaflet'
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import 'leaflet/dist/leaflet.css'
import 'maplibre-gl/dist/maplibre-gl.css'
import './map.css'
import { useLang } from '@/components/LangContext'
import { addBackground } from '@/components/mapBackground'
import { floodsOften } from '@/lib/assess'
import { placeNumbers } from '@/lib/mapNumbers'
import type { SaferPlace } from '@/lib/parking'
import { roadName } from '@/lib/result'
import { loadRoadLines } from '@/lib/roadLines'
import type { RoadRecord } from '@/lib/types'

type Point = { lat: number; lon: number }
type Props = {
  roads: RoadRecord[]
  road: RoadRecord | 'unlisted' | null
  pin: Point | null
  places: SaferPlace[]
  onPinChange: (pin: Point) => void
}
// A label and the spots it may sit on; the first one with room wins.
type Label = { text: string; kind: 'chosen' | 'near' | 'big'; spots: [number, number][] }

const BIG_ROADS = 6

const PIN = `<svg width="38" height="50" viewBox="-19 -48 38 50" aria-hidden="true">
<path d="M0 0C-6-12-17-18-17-29A17 17 0 0 1 17-29C17-18 6-12 0 0Z" fill="#b8281f" stroke="#fff" stroke-width="2.5"/>
<g fill="#fff"><rect x="-9" y="-31" width="18" height="6.5" rx="2"/><rect x="-5.5" y="-36" width="11" height="6" rx="2"/>
<circle cx="-5" cy="-24" r="2.4"/><circle cx="5" cy="-24" r="2.4"/></g></svg>`

const marker = (
  at: [number, number],
  className: string,
  html: string | HTMLElement,
  size: [number, number],
  anchor: [number, number],
) =>
  L.marker(at, {
    icon: L.divIcon({ html, className: `mapview-icon ${className}`, iconSize: size, iconAnchor: anchor }),
    interactive: false,
    keyboard: false,
  })

const spotsAlong = (lines: [number, number][][]): [number, number][] =>
  lines.flatMap((line) =>
    line.slice(1).map((b, i): [number, number] => [(line[i][0] + b[0]) / 2, (line[i][1] + b[1]) / 2]),
  )

// Moves a number that something covers to a free place beside it, with a line back to its real spot.
function spreadNumbers(map: L.Map, box: HTMLElement, layer: L.LayerGroup, numbers: L.Marker[], places: SaferPlace[]) {
  const frame = box.getBoundingClientRect()
  const taken = [...box.parentElement!.querySelectorAll('.map-pin, .mapview-zoom, .mapview-foot > *')].map((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect()
    return { left: left - frame.left, right: right - frame.left, top: top - frame.top, bottom: bottom - frame.top }
  })
  const spots = places.map(({ lat, lon }) => map.latLngToContainerPoint([lat, lon]))
  placeNumbers(spots, map.getSize(), taken).forEach((place, i) => {
    const spot: [number, number] = [places[i].lat, places[i].lon]
    const moved = place !== spots[i]
    const at = moved ? map.containerPointToLatLng([place.x, place.y]) : L.latLng(spot)
    numbers[i].setLatLng(at)
    if (!moved) return
    L.polyline([spot, at], { color: '#176442', weight: 3, interactive: false }).addTo(layer)
    L.circleMarker(spot, { radius: 5, color: '#fff', weight: 2, fillColor: '#176442', fillOpacity: 1, interactive: false }).addTo(layer)
  })
}

// Puts each label on a free spot, most important first, and drops it when there is none.
function placeLabels(map: L.Map, box: HTMLElement, layer: L.LayerGroup, labels: Label[]) {
  const frame = box.getBoundingClientRect()
  const taken = [...box.parentElement!.querySelectorAll('.map-pin, .map-park, .mapview-zoom, .mapview-foot > *')].map(
    (element) => element.getBoundingClientRect(),
  )
  for (const { text, kind, spots } of labels) {
    const bounds = map.getBounds()
    const inView = spots.filter((spot) => bounds.contains(spot))
    if (!inView.length) continue
    const element = document.createElement('span')
    element.className = `mapview-label mapview-${kind}`
    element.textContent = text
    const item = marker(inView[0], 'mapview-name', element, [0, 0], [0, 0])
    item.addTo(layer)
    // shortcut: at most 40 spots tried per label, enough for a phone-sized view.
    const step = Math.max(1, Math.ceil(inView.length / 40))
    const free = inView.filter((_, i) => i % step === 0).some((spot) => {
      item.setLatLng(spot)
      const r = element.getBoundingClientRect()
      const fits =
        r.left >= frame.left && r.right <= frame.right && r.top >= frame.top && r.bottom <= frame.bottom &&
        taken.every((t) => r.right < t.left || r.left > t.right || r.bottom < t.top || r.top > t.bottom)
      if (fits) taken.push(r)
      return fits
    })
    if (!free) item.remove()
  }
}

export function MapView({ roads, road, pin, places, onPinChange }: Props) {
  const { lang, t } = useLang()
  const box = useRef<HTMLDivElement>(null)
  const latest = useRef({ road, onPinChange })
  const fitted = useRef('')
  const fittedZoom = useRef(0)
  const [view, setView] = useState<{ map: L.Map; drawn: L.LayerGroup; labels: L.LayerGroup } | null>(null)

  useEffect(() => {
    latest.current = { road, onPinChange }
  })

  useEffect(() => {
    const element = box.current!
    const map = L.map(element, {
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false,
      // On a touch screen one finger scrolls the page; two fingers move and zoom the map.
      dragging: !window.matchMedia?.('(pointer: coarse)').matches,
      zoomSnap: 0.25,
      // Leaflet's zoom animation throws if the map closes before it ends, as when water is ticked.
      zoomAnimation: false,
    })
    map.setView([13.75, 100.55], 11)
    const drawn = L.layerGroup().addTo(map)
    const labels = L.layerGroup().addTo(map)

    const movePin = (at: L.LatLng) => {
      if (latest.current.road !== null) latest.current.onPinChange({ lat: at.lat, lon: at.lng })
    }
    map.on('click', (event: L.LeafletMouseEvent) => movePin(event.latlng))
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Enter' && event.target === element) movePin(map.getCenter())
    }
    element.addEventListener('keydown', onKey)

    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => map.invalidateSize())
    resize?.observe(element)
    addBackground(map).catch(() => {})
    setView({ map, drawn, labels })

    return () => {
      resize?.disconnect()
      element.removeEventListener('keydown', onKey)
      fitted.current = ''
      setView(null)
      map.remove()
    }
  }, [])

  useEffect(() => {
    if (!view) return
    const { map, drawn, labels } = view
    drawn.clearLayers()
    const lines = loadRoadLines()
    const chosen = road && road !== 'unlisted' ? road : null
    const often = roads.filter(floodsOften)

    const points: [number, number][] = [...(pin ? [pin] : []), ...places].map((p) => [p.lat, p.lon])
    const key = `${road === null ? 'city' : road === 'unlisted' ? 'unlisted' : road.id} ${places.length}`
    const target = `${key} ${points.join(' ')}`
    // Room for the pin above its spot, the zoom buttons on the right, and the note and credit below.
    const top: [number, number] = [points.length ? 28 : 40, points.length ? 64 : 40]
    const bottom: [number, number] = points.length ? [80, 116] : [40, 60]
    const fit = () => {
      if (points.length === 1) map.setView(points[0], 15, { animate: false })
      else {
        const bounds = L.latLngBounds(points.length ? points : often.map((r): [number, number] => [r.lat, r.lon]))
        map.fitBounds(bounds, { paddingTopLeft: top, paddingBottomRight: bottom, maxZoom: 16, animate: false })
      }
    }
    const clearOfEdges = (point: [number, number]) => {
      const { x, y } = map.latLngToContainerPoint(point)
      const size = map.getSize()
      return x >= top[0] && y >= top[1] && x <= size.x - bottom[0] && y <= size.y - bottom[1]
    }
    // Refit for a new road or a new number of car parks. After a tap, only if the pin is near an edge, or a car park
    // is and the driver hasn't zoomed in to place the pin exactly.
    if (target !== fitted.current) {
      map.invalidateSize({ pan: false }) // the layout around the map may have just changed
      const same = points.length > 0 && fitted.current.startsWith(`${key} `)
      const zoomedIn = map.getZoom() > fittedZoom.current
      if (!same || !(zoomedIn ? points.slice(0, 1) : points).every(clearOfEdges)) {
        fit()
        fittedZoom.current = map.getZoom()
      }
      fitted.current = target
    }

    const draw = (r: RoadRecord, color: string, weight: number) => {
      if (lines[r.id]) L.polyline(lines[r.id], { color, weight, opacity: 1, interactive: false }).addTo(drawn)
    }
    for (const r of often) if (r.id !== chosen?.id) draw(r, '#6aaad0', 4)
    if (chosen) draw(chosen, '#0f4f7d', 8)

    const numbers = places.map((place, i) =>
      marker([place.lat, place.lon], 'map-park', String(i + 1), [30, 30], [15, 15]).addTo(drawn),
    )
    if (pin) marker([pin.lat, pin.lon], 'map-pin', PIN, [38, 50], [19, 48]).addTo(drawn)

    const wanted: Label[] = []
    if (chosen && lines[chosen.id]) {
      // A little way from the pin if possible.
      const off = ([lat, lon]: [number, number]) => (pin ? Math.abs(Math.hypot(lat - pin.lat, lon - pin.lon) - 0.006) : 0)
      wanted.push({ text: roadName(chosen, lang), kind: 'chosen', spots: spotsAlong(lines[chosen.id]).sort((a, b) => off(a) - off(b)) })
    }
    // Under its numbered circle. The list beside the map has every name, so a crowded one can go.
    const near = () =>
      places.map((place, i): Label => {
        const { lat, lng } = numbers[i].getLatLng()
        // The distance stays on one line.
        return { text: place.shownName.replace(/ m away/, '\u00a0m\u00a0away').replace(/ (?=ม\.\))/, '\u00a0'), kind: 'near', spots: [[lat, lng]] }
      })
    const names = new Set(chosen ? [chosen.roadEn] : [])
    const big = [...often]
      .sort((a, b) => b.floodDays - a.floodDays)
      .filter((r) => lines[r.id] && !names.has(r.roadEn) && !!names.add(r.roadEn))
      .map((r): Label => ({ text: roadName(r, lang), kind: 'big', spots: spotsAlong(lines[r.id]) }))

    let frame = 0
    let gone = false
    const relabel = () => {
      if (gone) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const bounds = map.getBounds()
        const inView = big.filter((label) => label.spots.some((spot) => bounds.contains(spot))).slice(0, BIG_ROADS)
        labels.clearLayers()
        spreadNumbers(map, box.current!, labels, numbers, places)
        placeLabels(map, box.current!, labels, [...wanted, ...near(), ...inView])
      })
    }
    relabel()
    map.on('moveend resize', relabel)
    // Text is measured, so do it again once the font has arrived.
    // The Thai letters are a separate file, asked for only once they are on screen.
    document.fonts?.ready.then(relabel)
    document.fonts?.addEventListener?.('loadingdone', relabel)
    return () => {
      gone = true
      map.off('moveend resize', relabel)
      document.fonts?.removeEventListener?.('loadingdone', relabel)
      cancelAnimationFrame(frame)
    }
  }, [view, roads, road, pin, places, lang])

  // Zooms around the pin, so it stays put. If the driver moved the map away from it, brings it back to the middle.
  const zoom = (by: number) => {
    if (!view) return
    const { map } = view
    const to = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), map.getZoom() + by))
    if (!pin) return void map.setZoom(to)
    const at = L.latLng(pin.lat, pin.lon)
    const { x, y } = map.latLngToContainerPoint(at)
    const size = map.getSize()
    const isClear = x >= 20 && y >= 50 && x <= size.x - 78 && y <= size.y - 110
    if (isClear) map.setZoomAround(at, to)
    else map.setView(at, to)
  }

  // Leaflet's own zoom keys zoom around the middle of the map and can push the pin out of view, so they never reach it.
  // It also zooms out on 6, a leftover from old browsers.
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || !'+=-_6'.includes(event.key)) return
    event.preventDefault()
    event.nativeEvent.stopImmediatePropagation() // React and Leaflet both listen on the document, React first
    if (event.key !== '6') zoom('+='.includes(event.key) ? 1 : -1)
  }

  const approximate = road !== null && road !== 'unlisted' && road.precision === 'district' && pin?.lat === road.lat && pin.lon === road.lon

  return (
    <section className="panel mapview" aria-label={t.map.label}>
      <div
        ref={box}
        className="mapview-map"
        role="application"
        onKeyDown={onKeyDown}
        aria-label={road === null ? t.map.cityHelp : t.map.spotHelp}
      />
      <div className="mapview-zoom">
        <button type="button" aria-label={t.map.zoomIn} onClick={() => zoom(1)}>+</button>
        <button type="button" aria-label={t.map.zoomOut} onClick={() => zoom(-1)}>−</button>
      </div>
      <div className="mapview-foot">
        <p className="mapview-leg">
          {road === null ? (
            <span><i aria-hidden="true" />{t.map.roadsOften}</span>
          ) : (
            <>
              <span className="mapview-key"><i aria-hidden="true" />{t.map.often}</span>
              <span>
                {road === 'unlisted' && !pin
                  ? t.map.tapToShow
                  : road === 'unlisted'
                  ? t.map.tapExact
                  : approximate
                    ? t.map.approximate
                    : t.map.movePin}
              </span>
            </>
          )}
        </p>
        <p className="mapview-credit">
          <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a>{' '}
          <a href="https://openmaptiles.org" target="_blank" rel="noopener noreferrer">© OpenMapTiles</a>{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
            Data from OpenStreetMap
          </a>
        </p>
      </div>
    </section>
  )
}
