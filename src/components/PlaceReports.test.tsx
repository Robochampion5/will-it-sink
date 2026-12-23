// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadRoads } from '@/lib/data'
import type { FloodReports, PlaceReports } from '@/lib/floodReports'
import { Checker } from './Checker'

type Pin = { lat: number; lon: number }

const map = vi.hoisted(() => ({ props: null as unknown }))
vi.mock('@/components/MapView', () => {
  const MapView = (props: unknown) => {
    map.props = props
    return <div data-testid="map" />
  }
  return { MapView, default: MapView }
})

const reports = vi.hoisted(() => ({ fetch: vi.fn() }))
vi.mock('@/lib/floodReports', () => ({ fetchFloodReports: reports.fetch, readFloodReports: () => null }))

const roads = loadRoads()
const sukhumvit = roads.find((r) => r.id === 'bangkok-watthana|สุขุมวิท')!
const vague = roads.find((r) => r.precision === 'district')!
const somewhere: Pin = { lat: 13.75, lon: 100.55 }

const HIGHER: PlaceReports = { level: 'higher', count: 3, years: [2022, 2024], depth: 'knee' }
const at = vi.fn<FloodReports['at']>()

const WATER = 'Water is already around my car'
const WARNING = 'There is an official flood warning for my area'
const TAP = "Tap the map where you're parked"
const NO_REPORTS = 'No reports for this spot'
const HIGHER_TITLE = 'Chance of a flood report: higher than usual'
const PIN_TITLE = 'Flood reports near the pin'
const REACHED = "On Bangkok roads with records, the worst flood reached your Honda City's height on 169 of 185."
const REPORT = 'Report a flood to the city'

beforeEach(() => {
  map.props = null
  at.mockReset().mockReturnValue(HIGHER)
  reports.fetch.mockReset().mockResolvedValue({ from: '2021-09', to: '2026-12', at })
  vi.stubGlobal('fetch', () =>
    Promise.resolve(Response.json({ rainMm: 0, days: [{ date: '2026-12-22', rainMm: 0 }], fetchedAt: new Date().toISOString() })),
  )
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 20)))
const click = async (element: HTMLElement) => {
  fireEvent.click(element)
  await settle()
}
async function pick(box: string, typed: string, name: string, extra?: string) {
  const input = screen.getByRole('combobox', { name: box })
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: typed } })
  const option = screen
    .getAllByRole('option')
    .find((o) => o.querySelector('b')?.textContent === name && (!extra || o.querySelector('span')?.textContent === extra))
  await click(option!)
}
const pickRoad = (r: (typeof roads)[number]) => pick('Where is it parked?', r.roadEn, r.roadEn, r.districtEn)
const pickUnlisted = () => pick('Where is it parked?', '', "My road isn't listed")
const tap = async (pin: Pin = somewhere) => {
  act(() => (map.props as { onPinChange: (pin: Pin) => void }).onPinChange(pin))
  await settle()
}
async function unlistedWithCar() {
  render(<Checker />)
  await settle()
  await pick('Which car?', 'Honda City', 'Honda City')
  await pickUnlisted()
}

const status = () => document.querySelector('[data-status]')?.getAttribute('data-status') ?? null
const main = () => document.querySelector('main')!.textContent ?? ''
const heading = (name: string) => screen.queryByRole('heading', { name })
const reportLink = () => screen.queryByRole('link', { name: REPORT })

describe('flood reports near the pin', () => {
  it('asks for a tap, then shows the level in its own named region', async () => {
    await unlistedWithCar()
    expect(heading(TAP)).toBeTruthy()
    expect(status()).toBe('NOT_ENOUGH_DATA')
    await tap()
    expect(at).toHaveBeenLastCalledWith(expect.objectContaining(somewhere))
    expect(heading(TAP)).toBeNull()
    const title = screen.getByRole('heading', { name: HIGHER_TITLE })
    const region = screen.getAllByRole('region').find((r) => r.contains(title) && !r.querySelector('[data-status]'))
    expect(region?.textContent).toContain('3 flood reports within about 100 m, in 2022 and 2024.')
    expect(region?.textContent).toContain('Deepest level people reported: up to the knee.')
    expect(status()).toBe('AT_RISK')
    expect(main()).toContain('this spot is more likely than most to get a flood report')
    expect(screen.getByText(REACHED)).toBeTruthy()
  })

  it('a warning at a higher than usual spot gives Remove now', async () => {
    await unlistedWithCar()
    await tap()
    await click(screen.getByRole('checkbox', { name: WARNING }))
    expect(status()).toBe('REMOVE_NOW')
    expect(main()).toContain('This spot is more likely than most to get a flood report.')
  })

  it('says it cannot compare a spot nobody reported', async () => {
    at.mockReturnValue(null)
    await unlistedWithCar()
    await tap()
    expect(heading(NO_REPORTS)).toBeTruthy()
    expect(status()).toBe('NOT_ENOUGH_DATA')
  })

  it('works as before when the file is missing', async () => {
    reports.fetch.mockResolvedValue(null)
    await unlistedWithCar()
    expect(heading(TAP)).toBeNull()
    await tap()
    // A missing file must not be told as "nobody has reported a problem here".
    expect(heading(NO_REPORTS)).toBeNull()
    expect(main()).not.toContain('Nobody has reported')
    expect(status()).toBe('NOT_ENOUGH_DATA')
    expect(screen.getAllByRole('link', { name: /Directions/ })).toHaveLength(3)
    expect(reportLink()).toBeTruthy()
  })

  it('hides it all when there is water', async () => {
    await unlistedWithCar()
    await tap()
    expect(heading(HIGHER_TITLE)).toBeTruthy()
    await click(screen.getByRole('checkbox', { name: WATER }))
    expect(status()).toBe('STAY_AWAY')
    expect(heading(HIGHER_TITLE)).toBeNull()
    expect(main()).not.toMatch(/flood report|Bangkok roads with records|Tap the map/i)
    expect(reportLink()).toBeNull()
  })

  it('forgets the level and the pin when the road changes', async () => {
    await unlistedWithCar()
    await tap()
    expect(status()).toBe('AT_RISK')
    at.mockReturnValue(null)
    await pickRoad(sukhumvit)
    expect(heading(HIGHER_TITLE)).toBeNull()
    expect(main()).not.toContain('more likely than most')
    await pickUnlisted()
    expect(heading(TAP)).toBeTruthy()
    expect(heading(HIGHER_TITLE)).toBeNull()
    expect(status()).toBe('NOT_ENOUGH_DATA')
  })

  it('is only extra information on a listed road', async () => {
    render(<Checker />)
    await settle()
    await click(screen.getByRole('button', { name: 'See an example' }))
    await tap()
    expect(heading(PIN_TITLE)).toBeTruthy()
    expect(main()).toContain("This is extra information. It doesn't change the answer.")
    expect(main()).not.toContain('higher than usual')
    expect(main()).not.toContain('Bangkok roads with records')
    expect(status()).toBe('AT_RISK')
  })

  it('is not shown on a listed road while the pin is only an approximate area', async () => {
    render(<Checker />)
    await settle()
    await pickRoad(vague)
    await pick('Which car?', 'Honda City', 'Honda City')
    expect(heading(PIN_TITLE)).toBeNull()
    await tap()
    expect(heading(PIN_TITLE)).toBeTruthy()
  })
})

describe('report a flood to the city', () => {
  const expectLink = (expected: string) => {
    expect(status()).toBe(expected)
    const link = screen.getByRole('link', { name: REPORT })
    expect(link.getAttribute('href')).toBe('https://tourist.traffy.in.th/report')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')?.split(' ')).toEqual(expect.arrayContaining(['noopener']))
  }

  it('is there for every answer except Stay away', async () => {
    render(<Checker />)
    await settle()
    await click(screen.getByRole('button', { name: 'See an example' }))
    expectLink('AT_RISK')
    await click(screen.getByRole('checkbox', { name: WARNING }))
    expectLink('REMOVE_NOW')
    await click(screen.getByRole('radio', { name: 'Upper floor' }))
    expectLink('SAFE')
    await click(screen.getByRole('radio', { name: 'Basement' }))
    expectLink('NOT_ENOUGH_DATA') // the garage height is still to be typed
    await click(screen.getByRole('checkbox', { name: 'Water is already on the road or ramp' }))
    expect(status()).toBe('STAY_AWAY')
    expect(reportLink()).toBeNull()
  })

  it('is there for an unlisted road with no answer', async () => {
    await unlistedWithCar()
    expectLink('NOT_ENOUGH_DATA')
  })
})

describe('read out after a tap', () => {
  const spoken = () => document.querySelector('[aria-live="polite"]')!.textContent!

  it('says an average level, and nothing before the tap', async () => {
    at.mockReturnValue({ ...HIGHER, level: 'average' })
    await unlistedWithCar()
    expect(spoken()).toBe('')
    await tap()
    expect(spoken()).toMatch(/^Chance of a flood report: about average\. Compared with/)
    expect(spoken()).not.toContain('..')
  })
  it("doesn't repeat a higher level that the answer already says", async () => {
    await unlistedWithCar()
    await tap()
    expect(spoken()).toBe('')
  })
  it('says a higher level when the answer is about something else', async () => {
    await unlistedWithCar()
    await click(screen.getByRole('radio', { name: 'Upper floor' }))
    await tap()
    expect(spoken()).toContain(HIGHER_TITLE)
  })
  it('shows no flood history panel on an unlisted road, and keeps it on a listed one', async () => {
    await unlistedWithCar()
    await tap()
    expect(heading(HIGHER_TITLE)).toBeTruthy()
    expect(document.querySelector('.hist')).toBeNull()
    expect(document.querySelectorAll('main > .history')).toHaveLength(1)
    expect(document.querySelector('.share.compact')).toBeTruthy()
    await pickRoad(sukhumvit)
    expect(document.querySelector('.hist')).toBeTruthy()
    expect(document.querySelector('.share.compact')).toBeNull()
  })
})

it('tries the reports file again when another road is chosen after a failure', async () => {
  reports.fetch.mockResolvedValueOnce(null)
  await unlistedWithCar()
  await pickRoad(sukhumvit)
  expect(reports.fetch).toHaveBeenCalledTimes(2)
  expect(heading(PIN_TITLE)).toBeTruthy()
  await pickUnlisted()
  expect(reports.fetch).toHaveBeenCalledTimes(2)
})

describe('the reports file on a bad connection', () => {
  it('is asked for once, however often the road changes while it loads', async () => {
    reports.fetch.mockReturnValue(new Promise(() => {}))
    render(<Checker />)
    await pickRoad(sukhumvit)
    await pickRoad(vague)
    await pickUnlisted()
    expect(reports.fetch).toHaveBeenCalledTimes(1)
  })

  it('is asked for again when the pin moves, if it failed before', async () => {
    reports.fetch.mockResolvedValueOnce(null)
    await unlistedWithCar()
    await tap()
    expect(reports.fetch).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('heading', { name: HIGHER_TITLE })).toBeTruthy()
  })
})
