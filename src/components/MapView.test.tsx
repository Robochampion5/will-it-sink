// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadRoads } from '@/lib/data'
import type { RoadRecord } from '@/lib/types'
import { MapView } from './MapView'

const mocks = vi.hoisted(() => {
  // Stands in for every Leaflet object: any method can be called and chained.
  const stub: unknown = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? undefined : prop === Symbol.toPrimitive ? () => 0 : stub),
    apply: () => stub,
    construct: () => stub as object,
  })
  const fn = () => vi.fn(() => stub)
  const leaflet = {
    map: fn(), polyline: fn(), polygon: fn(), marker: fn(), circleMarker: fn(), circle: fn(), divIcon: fn(), icon: fn(),
    layerGroup: fn(), featureGroup: fn(), geoJSON: fn(), latLng: fn(), latLngBounds: fn(), point: fn(), tooltip: fn(),
    popup: fn(), tileLayer: fn(), canvas: fn(), svg: fn(), control: stub, DomEvent: stub, DomUtil: stub, Util: stub,
  }
  return { leaflet, addBackground: vi.fn<() => Promise<void>>(), loadRoadLines: vi.fn<() => object>() }
})

vi.mock('leaflet', () => ({ ...mocks.leaflet, default: mocks.leaflet }))
vi.mock('leaflet/dist/leaflet.css', () => ({}))
vi.mock('@/components/mapBackground', () => ({ addBackground: mocks.addBackground }))
vi.mock('@/lib/roadLines', () => ({ loadRoadLines: mocks.loadRoadLines }))

const roads = loadRoads()
const onRoad = roads.find((r) => r.id === 'bangkok-lak-si|แจ้งวัฒนะ')!
const approximate: RoadRecord = { ...onRoad, precision: 'district' }
const APPROXIMATE = 'Approximate area. Tap the map to move the pin to your car.'
const line = [
  [13.89, 100.56],
  [13.9, 100.57],
]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.addBackground.mockResolvedValue(undefined)
  mocks.loadRoadLines.mockReturnValue({})
})
afterEach(cleanup)

const show = (road: RoadRecord | 'unlisted' | null, moved?: { lat: number; lon: number }) =>
  render(
    <MapView
      roads={roads}
      road={road}
      pin={moved ?? (road && road !== 'unlisted' ? { lat: road.lat, lon: road.lon } : null)}
      places={[]}
      onPinChange={() => {}}
    />,
  )
const started = () => waitFor(() => expect(mocks.addBackground).toHaveBeenCalled())

const expectCredit = () => {
  for (const name of ['OpenFreeMap', 'OpenMapTiles', 'OpenStreetMap'])
    expect(screen.getByRole('link', { name: new RegExp(name) }).getAttribute('href')).toMatch(/^https:\/\//)
}

describe('MapView', () => {
  it('says when the area is only approximate', () => {
    show(approximate)
    expect(screen.getByText(APPROXIMATE)).toBeTruthy()
  })

  it('stops saying so once the pin is moved', () => {
    show(approximate, { lat: 13.75, lon: 100.55 })
    expect(document.body.textContent).not.toContain('Approximate')
  })

  it.each([
    ['a road we located', onRoad, 'Tap the map to move the pin to your car'],
    ['an unlisted road', 'unlisted' as const, 'Tap the map to show where your car is.'],
  ])('asks for a tap with %s', (_name, road, note) => {
    show(road)
    expect(screen.getByText(note)).toBeTruthy()
    expect(document.body.textContent).not.toContain('Approximate')
  })

  it('asks for an exact spot once an unlisted road has a pin', () => {
    show('unlisted', { lat: 13.75, lon: 100.55 })
    expect(screen.getByText('Zoom in and tap your exact spot')).toBeTruthy()
  })

  it('names the roads that flood often before one is chosen', () => {
    show(null)
    expect(screen.getByText('Roads that flood often')).toBeTruthy()
    expect(document.body.textContent).not.toContain('Approximate')
  })

  it('credits the map with links', () => {
    show(onRoad)
    expectCredit()
  })

  it('keeps the notes and credit when the background fails', async () => {
    mocks.addBackground.mockRejectedValue(new Error('no background'))
    show(approximate)
    await started()
    await new Promise((done) => setTimeout(done, 0)) // an unhandled rejection would fail the run
    expect(screen.getByText(APPROXIMATE)).toBeTruthy()
    expectCredit()
  })

  it('draws the lines it has', async () => {
    mocks.loadRoadLines.mockReturnValue({ [onRoad.id]: [line] })
    show(onRoad)
    await waitFor(() => expect(mocks.leaflet.polyline).toHaveBeenCalled())
  })

  it('draws no line for a road without one', async () => {
    show(onRoad)
    await started()
    await new Promise((done) => setTimeout(done, 0))
    expect(mocks.leaflet.polyline).not.toHaveBeenCalled()
  })
})
