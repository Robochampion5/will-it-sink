// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadCars, loadRoads } from '@/lib/data'
import { checkSpot, type Conditions, type Spot } from '@/lib/result'
import type { ParkingType, Status } from '@/lib/types'
import { StatusCard } from './StatusCard'

const roads = loadRoads()
const cars = loadCars()
const road = (id: string) => roads.find((r) => r.id === id)!
const lakSi = road('bangkok-lak-si|แจ้งวัฒนะ')
const sukhumvit = road('bangkok-watthana|สุขุมวิท')
const city = cars.find((c) => c.id === 'honda-city-th')!

const dry: Conditions = {
  forecast: { rainMm: 0, days: [], fetchedAt: '2026-12-22T03:00:00.000Z' },
  rainAnswer: null,
  officialWarning: false,
  waterPresent: false,
}
const warned: Conditions = { ...dry, officialWarning: true }

const onStreet: Spot = { road: lakSi, parking: 'street', car: city, carHeight: '', garageHeight: '' }
const basement = (garageHeight: string): Spot => ({ ...onStreet, parking: 'basement', garageHeight })

const DISCLAIMER = 'Based on past floods. This is not a guarantee. Follow official warnings first.'
const AT_RISK_COPY = 'Roads here can also flood on days with little rain in the forecast.'
const FEW_RECORDS = "We have few records here, so we're being extra careful."
const WET_CAR = 'Water is already around my car'
const WET_ROAD = 'Water is already on the road or ramp'
const THAI = /[\u0e00-\u0e7f]/

afterEach(cleanup)

const card = () => document.querySelector('[data-status]') as HTMLElement
const text = () => document.body.textContent ?? ''

// A stand-in for Checker: the card is fed by the real checkSpot().
function setup(spot: Spot, conditions: Conditions = dry) {
  const onWaterChange = vi.fn<(v: boolean) => void>()
  function Harness() {
    const [current, setSpot] = useState(spot)
    const [waterPresent, setWater] = useState(conditions.waterPresent)
    return (
      <>
        <button type="button" onClick={() => setSpot({ ...current, road: sukhumvit })}>
          other road
        </button>
        <StatusCard
          result={checkSpot(current, { ...conditions, waterPresent })!}
          parking={current.parking}
          waterPresent={waterPresent}
          onWaterChange={(v) => {
            onWaterChange(v)
            setWater(v)
          }}
        />
      </>
    )
  }
  render(<Harness />)
  return { user: userEvent.setup(), onWaterChange }
}

describe('StatusCard', () => {
  it.each<[Status, string, Spot, Conditions, string, string[]]>([
    [
      'SAFE',
      'Safe',
      basement('50'),
      dry,
      "The worst flood on Chaeng Watthana in Lak Si was 30 cm. That doesn't reach your basement.",
      ['You can leave it where it is.'],
    ],
    [
      'AT_RISK',
      'At risk',
      onStreet,
      dry,
      "Chaeng Watthana in Lak Si has flooded up to 30 cm. That's deep enough to reach your Honda City.",
      [AT_RISK_COPY],
    ],
    [
      'REMOVE_NOW',
      'Remove now',
      onStreet,
      warned,
      'If the road is still dry, move your car now.',
      ['There is an official flood warning. Chaeng Watthana in Lak Si has flooded up to 30 cm.'],
    ],
    [
      'STAY_AWAY',
      'Stay away',
      onStreet,
      { ...warned, waterPresent: true },
      'Water is already there. Do not go to your car.',
      ["A car can be replaced. You can't."],
    ],
    [
      'NOT_ENOUGH_DATA',
      'Not enough data',
      { ...onStreet, road: 'unlisted' },
      dry,
      "We have no flood record for this road, so we can't judge it.",
      ['If water gathers here when it rains, park somewhere higher.'],
    ],
  ])('%s: word, icon, reason, details and disclaimer', (status, title, spot, conditions, reason, details) => {
    setup(spot, conditions)
    expect(card().getAttribute('data-status')).toBe(status)
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(title)
    expect(card().querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    for (const line of [reason, ...details, DISCLAIMER]) expect(screen.getByText(line)).toBeTruthy()
  })

  it.each<[ParkingType, string]>([
    ['street', WET_CAR],
    ['upper', WET_CAR],
    ['basement', WET_ROAD],
  ])('%s: the water box is labelled "%s"', (parking, label) => {
    setup({ ...onStreet, parking, garageHeight: '20' })
    expect((screen.getByRole('checkbox', { name: label }) as HTMLInputElement).checked).toBe(false)
  })

  it('ticking the water box gives Stay away at once, with nothing that sends anyone to the car', async () => {
    const { user, onWaterChange } = setup(onStreet, warned)
    expect(text()).toContain('If the road is still dry')
    const box = screen.getByRole('checkbox', { name: WET_CAR }) as HTMLInputElement
    await user.click(box)
    expect(onWaterChange).toHaveBeenLastCalledWith(true)
    expect(box.checked).toBe(true)
    expect(card().getAttribute('data-status')).toBe('STAY_AWAY')
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Stay away')
    expect(text()).not.toMatch(/park|direction|move|nearby/i)
    expect(screen.queryByRole('link')).toBeNull()

    await user.click(box)
    expect(onWaterChange).toHaveBeenLastCalledWith(false)
    expect(card().getAttribute('data-status')).toBe('REMOVE_NOW')
  })

  it('says why it is extra careful when we have few records', () => {
    // Vibhavadi Rangsit in Don Mueang: 10 cm here, plan for 30 cm.
    setup({ ...onStreet, road: road('bangkok-don-mueang|วิภาวดีรังสิต') })
    expect(screen.getByText(FEW_RECORDS)).toBeTruthy()
    expect(text()).not.toContain('30 cm')
  })

  it('does not say it on Chaeng Watthana in Lak Si', () => {
    setup(onStreet)
    expect(text()).not.toContain(FEW_RECORDS)
  })

  it('asks for the garage height while it is empty, not "Not enough data"', () => {
    setup(basement(''))
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Enter the height of your garage entrance')
    expect(
      screen.getByText("Measure from the road to the top of the hump or barrier. If it's flat, enter 0."),
    ).toBeTruthy()
    expect(text()).not.toContain('Not enough data')
  })

  it('drops the old road name as soon as the road changes', async () => {
    const { user } = setup(onStreet)
    expect(card().textContent).toContain('Chaeng Watthana')
    await user.click(screen.getByRole('button', { name: 'other road' }))
    expect(card().textContent).toContain('Sukhumvit')
    expect(document.body.innerHTML).not.toContain('Chaeng Watthana')
  })

  it('has no Thai letters for any road', () => {
    const thai = roads.filter((r) =>
      [dry, warned].some((conditions) =>
        THAI.test(
          renderToStaticMarkup(
            <StatusCard
              result={checkSpot({ ...onStreet, road: r }, conditions)!}
              parking="street"
              waterPresent={false}
              onWaterChange={() => {}}
            />,
          ),
        ),
      ),
    )
    expect(thai.map((r) => r.id)).toEqual([])
  })
})
