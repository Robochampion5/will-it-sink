// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { loadParking, loadRoads } from '@/lib/data'
import { distanceText, findSafeParking, type SaferPlace } from '@/lib/parking'
import type { ParkingPlace } from '@/lib/types'
import { SafeParkingList } from './SafeParkingList'

const NOTE = "In a multi-storey car park, use an upper floor. We don't know if spaces are free. Call or check before you go."
const STAY_NOTE =
  "Stay on higher ground and wait for the water to go down. Don't start the engine afterwards. Call a mechanic or your insurer first."
const THAI = /[\u0e00-\u0e7f]/

// Made-up places near one point; findSafeParking() gives them the names the app would show.
const from = { lat: 13.75, lon: 100.55 }
const place = (id: string, north: number, change: Partial<ParkingPlace> = {}): ParkingPlace => ({
  id,
  name: 'ที่จอดรถ',
  nameEn: null,
  nearRoadEn: null,
  lat: from.lat + north,
  lon: from.lon,
  multistorey: true,
  metresFromFloodRoad: null,
  ...change,
})
const places = findSafeParking(from, [
  place('a', 0.003, { nameEn: 'Test Tower' }),
  place('b', 0.006, { nearRoadEn: 'Test Road' }),
  place('c', 0.009, { multistorey: false }),
])
const NAMES = ['Test Tower', 'Multi-storey car park near Test Road', 'Open car park']

afterEach(cleanup)

const items = () => within(screen.getByRole('list')).getAllByRole('listitem')
const text = () => document.body.textContent ?? ''

describe('SafeParkingList', () => {
  it.each([
    ['AT_RISK', 'Safer parking nearby'],
    ['REMOVE_NOW', 'Move it to one of these'],
  ] as const)('%s: numbers the places 1 to 3, under "%s", with the note', (status, title) => {
    render(<SafeParkingList status={status} places={places} needsPin={false} />)
    expect(screen.getByRole('heading', { name: title })).toBeTruthy()
    expect(screen.getByText(NOTE)).toBeTruthy()
    expect(screen.getByRole('list').tagName).toBe('OL')
    expect(items()).toHaveLength(3)
    items().forEach((item, i) => {
      expect(within(item).getByText(String(i + 1))).toBeTruthy()
      expect(item.textContent).toContain(NAMES[i])
      const distance = distanceText(places[i])
      expect(distance).toBeTruthy()
      expect(item.textContent).toContain(distance)
    })
    expect(text()).not.toMatch(THAI)
  })

  it('links to Google Maps directions in a new tab', () => {
    render(<SafeParkingList status="AT_RISK" places={places} needsPin={false} />)
    items().forEach((item, i) => {
      const link = within(item).getByRole('link', {
        name: (name) => name.includes('Directions') && name.includes(NAMES[i]),
      })
      expect(link.getAttribute('href')).toBe(
        `https://www.google.com/maps/dir/?api=1&destination=${places[i].lat},${places[i].lon}`,
      )
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toContain('noopener')
    })
  })

  it("doesn't show a distance twice when the name already has it", () => {
    const twins = findSafeParking(from, [place('a', 0.003), place('b', 0.007)])
    expect(twins[1].shownName).toMatch(/^Multi-storey car park \(\d+ m away\)$/)
    render(<SafeParkingList status="AT_RISK" places={twins} needsPin={false} />)
    items().forEach((item, i) => {
      expect(item.textContent).toContain(twins[i].shownName)
      // The link's hidden name may repeat it, so look at what is left without links.
      const copy = item.cloneNode(true) as HTMLElement
      copy.querySelectorAll('a').forEach((a) => a.remove())
      expect(copy.textContent!.match(/away/g)).toHaveLength(1)
    })
  })

  it('STAY_AWAY sends nobody to their car', () => {
    for (const needsPin of [false, true]) {
      cleanup()
      render(<SafeParkingList status="STAY_AWAY" places={places} needsPin={needsPin} />)
      expect(screen.getByText('Leave the car where it is')).toBeTruthy()
      expect(screen.getByText(STAY_NOTE)).toBeTruthy()
      expect(screen.queryByRole('list')).toBeNull()
      expect(screen.queryByRole('link')).toBeNull()
      expect(document.body.innerHTML).not.toMatch(/parking|Test Tower|Directions|Tap the map/i)
    }
  })

  it.each<[string, SaferPlace[], boolean, string]>([
    ['a pin is needed', places, true, 'Tap the map to show where your car is.'],
    ['nothing is near', [], false, 'We found no suitable car park within 5 km.'],
  ])('shows no list when %s', (_name, shown, needsPin, message) => {
    render(<SafeParkingList status="AT_RISK" places={shown} needsPin={needsPin} />)
    expect(screen.getByText(message)).toBeTruthy()
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('has no Thai letters for the car parks near any road', () => {
    const parking = loadParking()
    const thai = loadRoads().filter((road) =>
      THAI.test(
        renderToStaticMarkup(<SafeParkingList status="AT_RISK" places={findSafeParking(road, parking)} needsPin={false} />),
      ),
    )
    expect(thai.map((r) => r.id)).toEqual([])
  })
})
