// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { loadCars, loadRoads } from '@/lib/data'
import { EMPTY_SPOT, type Spot } from '@/lib/result'
import type { RoadRecord } from '@/lib/types'
import { FloodHistory } from './FloodHistory'

const roads = loadRoads()
const cars = loadCars()
const road = (id: string) => roads.find((r) => r.id === id)!
const car = (id: string) => cars.find((c) => c.id === id)!
const lakSi = road('bangkok-lak-si|แจ้งวัฒนะ') // 41 flood days, deepest 30 cm
const oneFlood = road('bangkok-din-daeng|อโศก-ดินแดง') // 1 flood day, 30 cm
const onStreet: Spot = { ...EMPTY_SPOT, road: lakSi, car: car('honda-city-th') }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// "2025-11-13" -> "13 Nov 2025"
const day = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]} ${y}`
}

afterEach(cleanup)

const dots = () => screen.queryAllByTestId('flood')
const reached = () => dots().filter((dot) => dot.getAttribute('data-reached') === 'true')
const limitLine = () => screen.queryByTestId('limit-line')
const details = () => document.querySelector('details') as HTMLDetailsElement

// Each date is one <li> or <tr>: date first, depth last, newest first.
function expectAllDates(r: RoadRecord) {
  const rows = [...details().querySelectorAll('li, tbody tr')].map((row) => row.textContent!.trim())
  const floods = [...r.floods].sort((a, b) => b.date.localeCompare(a.date))
  expect(rows).toHaveLength(floods.length)
  floods.forEach((flood, i) => {
    expect(rows[i].startsWith(day(flood.date)), rows[i]).toBe(true)
    expect(rows[i].endsWith(`${flood.depthCm} cm`), rows[i]).toBe(true)
  })
}

describe('FloodHistory', () => {
  it.each([
    ['honda-city-th', "30 of 41 past flood days here reached your Honda City's height", 30],
    ['ford-ranger-xlt-4x4-th', "1 of 41 past flood days here reached your Ford Ranger XLT 4x4's height", 1],
  ])('%s: title, one dot per flood day, as many marked as the title says', (id, title, count) => {
    render(<FloodHistory spot={{ ...onStreet, car: car(id) }} />)
    expect(screen.getByRole('heading', { name: title })).toBeTruthy()
    expect(screen.getByText(`Last flood: ${day(lakSi.lastFlood)}. Deepest: 30 cm.`)).toBeTruthy()
    expect(dots()).toHaveLength(41)
    expect(reached()).toHaveLength(count)
    expect(limitLine()).not.toBeNull()
  })

  it.each<[string, Partial<Spot>]>([
    ['an upper floor', { parking: 'upper' }],
    ['no garage height', { parking: 'basement', garageHeight: '' }],
    ['a garage height of 200', { parking: 'basement', garageHeight: '200' }],
  ])("draws no line for the car's height with %s", (_name, change) => {
    render(<FloodHistory spot={{ ...onStreet, ...change }} />)
    expect(screen.getByRole('heading', { name: 'Chaeng Watthana in Lak Si has flooded on 41 days since 2021' })).toBeTruthy()
    expect(dots()).toHaveLength(41)
    expect(reached()).toHaveLength(0)
    expect(limitLine()).toBeNull()
  })

  it('keeps the dates closed behind "Show all dates", then lists every one newest first', async () => {
    render(<FloodHistory spot={onStreet} />)
    expect(details().open).toBe(false)
    const summary = details().querySelector('summary')!
    expect(summary.textContent).toBe('Show all dates')
    await userEvent.setup().click(summary)
    expect(details().open).toBe(true)
    expectAllDates(lakSi)
  })

  it('copes with a road that has 1 flood', () => {
    render(<FloodHistory spot={{ ...onStreet, road: oneFlood }} />)
    expect(screen.getByRole('heading', { name: "1 of 1 past flood day here reached your Honda City's height" })).toBeTruthy()
    expect(dots()).toHaveLength(1)
    expect(reached()).toHaveLength(1)
    expectAllDates(oneFlood)
  })

  it('does not call an unlisted road dry', () => {
    render(<FloodHistory spot={{ ...onStreet, road: 'unlisted' }} />)
    expect(screen.getByRole('heading', { name: 'No floods on record' })).toBeTruthy()
    expect(screen.getByText('We have no flood record for this road. That does not mean it stays dry.')).toBeTruthy()
    expect(dots()).toHaveLength(0)
    expect(limitLine()).toBeNull()
    expect(details()).toBeNull()
  })

  it('draws every flood of every road inside the chart', () => {
    for (const r of roads) {
      const { container, unmount } = render(<FloodHistory spot={{ ...onStreet, road: r }} />)
      const width = Number(container.querySelector('svg')!.getAttribute('viewBox')!.split(' ')[2])
      for (const circle of container.querySelectorAll('circle')) {
        const x = Number(circle.getAttribute('cx'))
        expect(x >= 0 && x <= width, `${r.id} ${x}`).toBe(true)
      }
      unmount()
    }
  })

  it('closes the list of dates when the road changes', () => {
    const { rerender } = render(<FloodHistory spot={onStreet} />)
    details().open = true
    rerender(<FloodHistory spot={{ ...onStreet, road: oneFlood }} />)
    expect(details().open).toBe(false)
  })
})
