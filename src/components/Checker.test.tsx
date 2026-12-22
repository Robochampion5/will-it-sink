// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadParking, loadRoads } from '@/lib/data'
import type { Forecast } from '@/lib/forecast'
import { findSafeParking } from '@/lib/parking'
import { Checker } from './Checker'
import '../../tests/jsdomStorage'

type Pin = { lat: number; lon: number }
type MapProps = { road: unknown; pin: Pin | null; places: { id: string }[]; onPinChange: (pin: Pin) => void }

const map = vi.hoisted(() => ({ props: null as unknown, broken: false }))
vi.mock('@/components/MapView', () => {
  const MapView = (props: unknown) => {
    if (map.broken) throw new Error('no map')
    map.props = props
    return <div data-testid="map" />
  }
  return { MapView, default: MapView }
})

// The reports file has its own tests (PlaceReports.test.tsx). Left out here, so every fetch counted is a forecast.
vi.mock('@/lib/floodReports', () => ({ fetchFloodReports: () => Promise.resolve(null) }))

const roads = loadRoads()
const parking = loadParking()
const road = (id: string) => roads.find((r) => r.id === id)!
const sukhumvit = road('bangkok-watthana|สุขุมวิท') // 28 flood days, deepest 30 cm
const lakSi = road('bangkok-lak-si|แจ้งวัฒนะ')

const START = "Could a flood reach your parked car in Bangkok? Choose your road and car."
const EXAMPLE = 'Example. Choose your own road and car above.'
const WATER = 'Water is already around my car'
const WARNING = 'There is an official flood warning for my area'

// today, tomorrow, then five more days
const forecast = (rain: number[] = [0, 0, 0, 0, 0, 0, 0]): Forecast => ({
  rainMm: Math.max(rain[0], rain[1]),
  days: rain.map((rainMm, i) => ({ date: `2026-12-${22 + i}`, rainMm })),
  fetchedAt: '2026-12-22T03:00:00.000Z',
})
const ok = (body: unknown = forecast()) => Promise.resolve(Response.json(body))
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()

beforeEach(() => {
  map.props = null
  map.broken = false
  fetchMock.mockReset().mockImplementation(() => ok())
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  localStorage.clear() // a car picked in one test must not be preselected in the next
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// Lets the forecast and the lazily loaded map arrive.
const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 20)))
async function start() {
  render(<Checker />)
  await settle()
}

const click = async (element: HTMLElement) => {
  fireEvent.click(element)
  await settle()
}
const button = (name: string) => screen.getByRole('button', { name })
const showExample = () => click(button('See an example'))
const checkbox = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement
const radio = (name: string) => screen.getByRole('radio', { name })

// Picks from a combobox the way a driver does. `name` and `extra` are the option's bold and grey text.
function pick(box: string, typed: string, name: string, extra?: string) {
  const input = screen.getByRole('combobox', { name: box })
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: typed } })
  const option = screen
    .getAllByRole('option')
    .find((o) => o.querySelector('b')?.textContent === name && (!extra || o.querySelector('span')?.textContent === extra))
  expect(option, `${name} ${extra ?? ''}`).toBeTruthy()
  fireEvent.click(option!)
}
const pickRoad = async (roadEn: string, districtEn: string) => {
  pick('Where is it parked?', roadEn, roadEn, districtEn)
  await settle()
}
const pickCar = async (name: string) => {
  pick('Which car?', name, name)
  await settle()
}

const status = () => document.querySelector('[data-status]')?.getAttribute('data-status') ?? null
const main = () => document.querySelector('main')!.textContent ?? ''
const directions = () => screen.queryAllByRole('link', { name: /Directions/ })
const mapProps = () => map.props as MapProps
const nearest = (from: Pin) => findSafeParking(from, parking).map((p) => p.id)
const expectPin = (pin: Pin) => {
  expect(mapProps().pin).toMatchObject({ lat: pin.lat, lon: pin.lon })
  expect(mapProps().places.map((p) => p.id)).toEqual(nearest(pin))
  expect(directions()).toHaveLength(3)
}

describe('first screen', () => {
  it('has the line, the map and the example button, and no answer yet', async () => {
    await start()
    expect(screen.getByText(START)).toBeTruthy()
    expect(screen.getByTestId('map')).toBeTruthy()
    expect(mapProps().pin).toBeNull()
    expect(mapProps().places).toEqual([])
    expect(button('See an example')).toBeTruthy()
    expect(status()).toBeNull()
    expect(screen.queryByTestId('flood')).toBeNull()
    expect(screen.queryByText('Show all dates')).toBeNull()
    expect(screen.queryByRole('checkbox', { name: WARNING })).toBeNull()
    expect(main()).not.toMatch(/Rain forecast|past flood|Safer parking|Move it to one of these/i)
    expect(directions()).toHaveLength(0)
    expect(screen.queryByText(EXAMPLE)).toBeNull()
  })
})

describe('the example', () => {
  it('gives a status, history, rain, car parks and its label', async () => {
    await start()
    await showExample()
    expect(status()).toBe('AT_RISK')
    expect(screen.getByText(EXAMPLE)).toBeTruthy()
    const reached = sukhumvit.floods.filter((f) => f.depthCm >= 13.5).length
    expect(
      screen.getByRole('heading', { name: `${reached} of 28 past flood days here reached your Honda City's height` }),
    ).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Little or no rain today and tomorrow' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Safer parking nearby' })).toBeTruthy()
    expectPin(sukhumvit)
    expect(screen.queryByText(START)).toBeNull()
    expect(fetchMock.mock.calls[0][0]).toBe('/api/forecast')
  })

  it.each<[string, () => Promise<void>]>([
    ['road', () => pickRoad('Chaeng Watthana', 'Lak Si')],
    ['kind of spot', () => click(radio('Basement'))],
    ['car', () => pickCar('Ford Ranger XLT 4x4')],
  ])('loses its label when the %s changes', async (_name, change) => {
    await start()
    await showExample()
    expect(screen.getByText(EXAMPLE)).toBeTruthy()
    await change()
    expect(screen.queryByText(EXAMPLE)).toBeNull()
  })

  it('does not get its label back when the same things are picked by hand', async () => {
    await start()
    await showExample()
    await click(radio('Basement'))
    await click(radio('Street'))
    await pickRoad('Chaeng Watthana', 'Lak Si')
    await pickRoad('Sukhumvit', 'Watthana')
    expect(screen.queryByText(EXAMPLE)).toBeNull()
  })

  it('keeps its label when the water or warning box is ticked', async () => {
    await start()
    await showExample()
    await click(checkbox(WARNING))
    expect(screen.getByText(EXAMPLE)).toBeTruthy()
    await click(checkbox(WATER))
    expect(screen.getByText(EXAMPLE)).toBeTruthy()
  })
})

describe('water and warnings', () => {
  it('water gives Stay away, with no map and no directions', async () => {
    await start()
    await showExample()
    await click(checkbox(WATER))
    expect(status()).toBe('STAY_AWAY')
    expect(screen.queryByTestId('map')).toBeNull()
    expect(directions()).toHaveLength(0)
    expect(main()).not.toMatch(/Safer parking|Move it to one of these|Tap the map/i)
  })

  it('water stays ticked when the road changes', async () => {
    await start()
    await showExample()
    await click(checkbox(WATER))
    await pickRoad('Chaeng Watthana', 'Lak Si')
    expect(checkbox(WATER).checked).toBe(true)
    expect(status()).toBe('STAY_AWAY')
    expect(screen.queryByTestId('map')).toBeNull()
    expect(directions()).toHaveLength(0)
  })

  it('an official warning gives Remove now', async () => {
    await start()
    await showExample()
    await click(checkbox(WARNING))
    expect(status()).toBe('REMOVE_NOW')
    expect(screen.getByText('If the road is still dry, move your car now.')).toBeTruthy()
  })

  it('an official warning with a Safe answer does not say to stay', async () => {
    await start()
    await showExample()
    await click(radio('Upper floor'))
    expect(main()).toContain("You don't need to move.")
    await click(checkbox(WARNING))
    expect(status()).toBe('SAFE')
    expect(main()).toContain('Your spot is higher than the floods on record, but follow what the official warning tells you.')
    expect(main()).not.toMatch(/don't need to move|leave it/i)
  })

  it('an official warning upstairs on an unlisted road claims no flood records', async () => {
    await start()
    pick('Where is it parked?', '', "My road isn't listed")
    await click(radio('Upper floor'))
    await click(checkbox(WARNING))
    act(() => mapProps().onPinChange({ lat: lakSi.lat, lon: lakSi.lon }))
    expect(status()).toBe('SAFE')
    expect(main()).toContain('Follow what the official warning tells you.')
    expect(main()).not.toContain('higher than the floods')
  })

  it('heavy rain on day 4 only does not', async () => {
    fetchMock.mockImplementation(() => ok(forecast([0, 0, 0, 80, 0, 0, 0])))
    await start()
    await showExample()
    expect(status()).toBe('AT_RISK')
  })

  it('heavy rain tomorrow does', async () => {
    fetchMock.mockImplementation(() => ok(forecast([0, 20, 0, 0, 0, 0, 0])))
    await start()
    await showExample()
    expect(status()).toBe('REMOVE_NOW')
  })
})

describe('the chance for all of Bangkok', () => {
  const line = (percent: number) =>
    `On days with a forecast like this, a main road somewhere in Bangkok flooded about ${percent}% of the time. This is for all of Bangkok, not your street.`
  async function exampleWith(mm: number) {
    fetchMock.mockImplementation(() => ok(forecast([mm, 0, 0, 0, 0, 0, 0])))
    await start()
    await showExample()
  }

  it.each([
    [0, 5, 'AT_RISK'],
    [10, 27, 'AT_RISK'],
    [30, 54, 'REMOVE_NOW'],
  ])('%s mm shows %s percent and leaves the status at %s', async (mm, percent, expected) => {
    await exampleWith(mm)
    expect(screen.getAllByText(line(percent))).toHaveLength(1)
    expect(main().match(/%/g)).toHaveLength(1)
    expect(status()).toBe(expected)
  })

  it.each([
    [WATER, 'STAY_AWAY'],
    [WARNING, 'REMOVE_NOW'],
  ])('goes when "%s" is ticked', async (box, expected) => {
    await exampleWith(10)
    expect(screen.getByText(line(27))).toBeTruthy()
    await click(checkbox(box))
    expect(status()).toBe(expected)
    expect(main()).not.toContain('%')
  })

  it('is not there when the forecast fails, even after the driver answers', async () => {
    fetchMock.mockImplementation(() => Promise.reject(new TypeError('offline')))
    await start()
    await showExample()
    expect(main()).not.toContain('%')
    await click(button('Heavy rain'))
    expect(status()).toBe('REMOVE_NOW')
    expect(main()).not.toContain('%')
  })
})

describe('forecast failure', () => {
  async function expectAsksTheDriver() {
    expect(screen.getByRole('heading', { name: 'Forecast unavailable' })).toBeTruthy()
    expect(status()).toBe('AT_RISK')
    expect(main()).not.toMatch(/\bmm\b/)
    fireEvent.click(button('Heavy rain'))
    expect(status()).toBe('REMOVE_NOW')
    expect(screen.getByText('Heavy rain is expected. Sukhumvit in Watthana has flooded up to 30 cm.')).toBeTruthy()
  }

  it.each<[string, () => Promise<Response>]>([
    ['a 500', () => Promise.resolve(new Response('no', { status: 500 }))],
    ['a 500 with a forecast in it', () => Promise.resolve(Response.json(forecast(), { status: 500 }))],
    ['a network error', () => Promise.reject(new TypeError('offline'))],
    ['a page that is not JSON', () => Promise.resolve(new Response('<html>'))],
    ['JSON of the wrong shape', () => ok({ hello: 'there' })],
    ['rain that is not a number', () => ok({ ...forecast(), rainMm: 'lots' })],
    ["the server's own failure", () => ok({ rainMm: null, days: [], fetchedAt: '2026-12-22T03:00:00.000Z' })],
  ])('%s: says so and takes the answer', async (_name, reply) => {
    fetchMock.mockImplementation(reply)
    await start()
    await showExample()
    await expectAsksTheDriver()
  })

  it('gives up on a forecast that never answers, within 15 seconds', async () => {
    vi.useFakeTimers()
    // AbortSignal.timeout ignores fake timers, so make one that obeys them.
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController()
      setTimeout(() => controller.abort(new DOMException('timeout', 'TimeoutError')), ms)
      return controller.signal
    })
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_done, fail) => init?.signal?.addEventListener('abort', () => fail(init.signal!.reason))),
    )
    render(<Checker />)
    fireEvent.click(button('See an example'))
    await act(() => vi.advanceTimersByTimeAsync(15_000))
    await expectAsksTheDriver()
  })

  it('shows the status before the forecast answers', async () => {
    fetchMock.mockImplementation(() => new Promise(() => {}))
    await start()
    fireEvent.click(button('See an example'))
    expect(status()).toBe('AT_RISK')
    expect(screen.getByRole('heading', { name: 'Checking the rain forecast' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Heavy rain' })).toBeNull()
  })
})

describe('changing what is checked', () => {
  it('drops the old result at once when the road changes', async () => {
    await start()
    await showExample()
    expect(main()).toContain('Sukhumvit')
    pick('Where is it parked?', 'Chaeng Watthana', 'Chaeng Watthana', 'Lak Si')
    expect(main()).toContain('Chaeng Watthana')
    expect(main()).not.toContain('Sukhumvit')
  })

  it('has no car parks for an unlisted road until a pin is set', async () => {
    await start()
    await pickCar('Honda City')
    pick('Where is it parked?', '', "My road isn't listed")
    await settle()
    expect(status()).toBe('NOT_ENOUGH_DATA')
    expect(screen.getByRole('heading', { name: 'No floods on record' })).toBeTruthy()
    expect(mapProps().pin).toBeNull()
    expect(mapProps().places).toEqual([])
    expect(directions()).toHaveLength(0)

    act(() => mapProps().onPinChange({ lat: lakSi.lat, lon: lakSi.lon }))
    expectPin(lakSi)
  })

  it('does not ask for a tap on a map that could not load', async () => {
    map.broken = true
    await start()
    await pickCar('Honda City')
    pick('Where is it parked?', '', "My road isn't listed")
    await settle()
    expect(main()).toContain("The map couldn't load")
    expect(main()).not.toContain('Tap the map')
  })

  it('moves the pin back to the road when another road is chosen', async () => {
    await start()
    await showExample()
    act(() => mapProps().onPinChange({ lat: lakSi.lat, lon: lakSi.lon }))
    expectPin(lakSi)
    const other = road('bangkok-din-daeng|อโศก-ดินแดง')
    await pickRoad(other.roadEn, other.districtEn)
    expectPin(other)
  })

  it('says an upper floor is out of reach', async () => {
    await start()
    await showExample()
    await click(radio('Upper floor'))
    expect(status()).toBe('SAFE')
    expect(screen.getByText("Street floods can't reach an upper floor.")).toBeTruthy()
    expect(screen.queryByTestId('limit-line')).toBeNull()
  })
})

describe('safety when things change', () => {
  it('forgets the garage height when the road changes, because it is another garage', async () => {
    await start()
    await click(radio('Basement'))
    const box = () => screen.getByRole('textbox') as HTMLInputElement
    fireEvent.change(box(), { target: { value: '60' } })
    await pickRoad('Sukhumvit', 'Watthana')
    expect(status()).toBe('SAFE') // typed before the first road was chosen, so it is for this one
    await pickRoad('Chaeng Watthana', 'Lak Si')
    expect(box().value).toBe('')
    expect(status()).not.toBe('SAFE')
  })

  it('still says Stay away when the spot changes to a street with no car chosen', async () => {
    await start()
    await pickRoad('Chaeng Watthana', 'Lak Si')
    await click(radio('Basement'))
    await click(checkbox('Water is already on the road or ramp'))
    await click(radio('Street'))
    expect(status()).toBe('STAY_AWAY')
    expect(checkbox(WATER).checked).toBe(true)
    expect(screen.queryByTestId('map')).toBeNull()
    expect(directions()).toHaveLength(0)
  })

  it('keeps water and the warning ticked through a new spot, car and road', async () => {
    await start()
    await showExample()
    await click(checkbox(WARNING))
    await click(checkbox(WATER))
    await click(radio('Upper floor'))
    await pickCar('Toyota Yaris')
    await pickRoad('Chaeng Watthana', 'Lak Si')
    expect(status()).toBe('STAY_AWAY')
    expect(checkbox(WARNING).checked).toBe(true)
  })

  it('draws the real worst flood here, not the one we plan for, and the right kind of car', async () => {
    const few = roads.find((r) => r.planWorstCm > r.worstCm)!
    await start()
    await pickRoad(few.roadEn, few.districtEn)
    await pickCar('Ford Ranger XLT 4x4')
    expect(Number(screen.getByTestId('water').getAttribute('height'))).toBe(few.worstCm)
    expect(screen.getByTestId('car').getAttribute('data-body')).toBe('pickup')
  })

  it('moves the focus to the answer after "See an example"', async () => {
    await start()
    await showExample()
    expect(document.activeElement?.contains(document.querySelector('[data-status]'))).toBe(true)
    expect(document.activeElement).not.toBe(document.body)
  })

  it('reads the answer out from a place that is always on the page', async () => {
    await start()
    const live = screen.getAllByRole('status')[0]
    expect(live.textContent).toBe('')
    await showExample()
    expect(live.isConnected).toBe(true)
    expect(live.textContent).toContain("At risk. Sukhumvit in Watthana has flooded up to 30 cm. That's deep enough")
  })
})

describe('an old forecast', () => {
  const wait = (minutes: number) => act(() => vi.advanceTimersByTimeAsync(minutes * 60_000))
  const wet = () => ok(forecast([25, 0, 0, 0, 0, 0, 0]))
  const down = () => Promise.reject(new TypeError('offline'))

  async function startAt(time: string, reply: () => Promise<Response>) {
    vi.useFakeTimers({ now: Date.parse(time) })
    fetchMock.mockImplementation(reply)
    render(<Checker />)
    fireEvent.click(button('See an example'))
    await wait(0)
  }

  it('is replaced after half an hour, and dropped if the new one fails', async () => {
    await startAt('2026-12-22T03:00:00Z', wet)
    expect(status()).toBe('REMOVE_NOW')
    fetchMock.mockImplementation(down)
    await wait(31)
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1)
    expect(screen.getByRole('heading', { name: 'Forecast unavailable' })).toBeTruthy()
    expect(status()).toBe('AT_RISK')
  })

  it('is replaced just after midnight in Bangkok', async () => {
    await startAt('2026-12-22T16:50:00Z', () => ok())
    await wait(9)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await wait(2)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('is replaced as soon as a sleeping laptop wakes', async () => {
    await startAt('2026-12-22T03:00:00Z', () => ok())
    vi.setSystemTime(Date.parse('2026-12-22T09:00:00Z'))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("does not bring back the driver's old answer after a good forecast", async () => {
    await startAt('2026-12-22T03:00:00Z', down)
    fireEvent.click(button('Little or no rain'))
    expect(button('Little or no rain').getAttribute('aria-pressed')).toBe('true')
    fetchMock.mockImplementation(wet)
    await wait(3)
    expect(status()).toBe('REMOVE_NOW')
    fetchMock.mockImplementation(down)
    await wait(31)
    expect(button('Little or no rain').getAttribute('aria-pressed')).toBe('false')
  })

  it('is not replaced by an older reply that arrives late', async () => {
    let late!: (reply: Response) => void
    await startAt('2026-12-22T16:59:58Z', () => new Promise((done) => (late = done)))
    vi.setSystemTime(Date.parse('2026-12-22T17:00:02Z'))
    fetchMock.mockImplementation(wet)
    document.dispatchEvent(new Event('visibilitychange'))
    await wait(0)
    expect(status()).toBe('REMOVE_NOW')
    late(Response.json(forecast()))
    await wait(0)
    expect(status()).toBe('REMOVE_NOW')
  })

  it("is not shown as today's when the page was left open overnight", async () => {
    await startAt('2026-12-22T15:00:00Z', () => ok())
    expect(screen.getByRole('heading', { name: /Little or no rain/ })).toBeTruthy()
    vi.setSystemTime(Date.parse('2026-12-23T01:00:00Z'))
    fetchMock.mockImplementation(() => new Promise(() => {}))
    document.dispatchEvent(new Event('visibilitychange'))
    await wait(0)
    expect(screen.getByRole('heading', { name: 'Checking the rain forecast' })).toBeTruthy()
  })

  it("forgets the driver's answer when the day changes in Bangkok", async () => {
    await startAt('2026-12-22T16:50:00Z', down)
    fireEvent.click(button('Heavy rain'))
    expect(status()).toBe('REMOVE_NOW')
    await wait(12)
    expect(button('Heavy rain').getAttribute('aria-pressed')).toBe('false')
  })
})
