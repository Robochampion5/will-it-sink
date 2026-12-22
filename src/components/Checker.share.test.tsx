// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadRoads } from '@/lib/data'
import type { Forecast } from '@/lib/forecast'
import { Checker } from './Checker'
import '../../tests/jsdomStorage'

// Share and "remember my car". The answers themselves are tested in Checker.test.tsx.

type Pin = { lat: number; lon: number }
type MapProps = { pin: Pin | null; onPinChange: (pin: Pin) => void }

const map = vi.hoisted(() => ({ props: null as unknown }))
vi.mock('@/components/MapView', () => {
  const MapView = (props: unknown) => {
    map.props = props
    return <div data-testid="map" />
  }
  return { MapView, default: MapView }
})
vi.mock('@/lib/floodReports', () => ({ fetchFloodReports: () => Promise.resolve(null) }))

const roads = loadRoads()
const lakSi = roads.find((r) => r.id === 'bangkok-lak-si|แจ้งวัฒนะ')!
const sukhumvit = roads.find((r) => r.id === 'bangkok-watthana|สุขุมวิท')!

const KEY = 'will-it-sink-car'
const START = "Could a flood reach your parked car in Bangkok? Choose your road and car."
const EXAMPLE = 'Example. Choose your own road and car above.'
const WATER = 'Water is already around my car'
const WARNING = 'There is an official flood warning for my area'
const LINK = 'road=lak-si-chaeng-watthana&spot=street&car=honda-city-th'
const PIN = { lat: 13.751234567, lon: 100.551231 }
const PIN_TEXT = 'pin=13.75123,100.55123'

const forecast = (rain = 0): Forecast => ({
  rainMm: rain,
  days: Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-${22 + i}`, rainMm: i ? 0 : rain })),
  fetchedAt: '2026-12-22T03:00:00.000Z',
})
const fetchMock = vi.fn<(url: string) => Promise<Response>>()
const writeText = vi.fn<(text: string) => Promise<void>>()
const share = vi.fn<(data: ShareData) => Promise<void>>()
const storage = Object.getOwnPropertyDescriptor(window, 'localStorage')!

const onNavigator = (name: 'share' | 'clipboard', value: unknown) =>
  Object.defineProperty(navigator, name, { configurable: true, value })
const pointer = (coarse: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: coarse && query.includes('pointer: coarse'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))

beforeEach(() => {
  map.props = null
  localStorage.clear()
  window.history.replaceState(null, '', '/app/')
  fetchMock.mockReset().mockImplementation(() => Promise.resolve(Response.json(forecast())))
  writeText.mockReset().mockResolvedValue(undefined)
  share.mockReset().mockResolvedValue(undefined)
  vi.stubGlobal('fetch', fetchMock)
  onNavigator('clipboard', { writeText })
  pointer(false)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  Object.defineProperty(window, 'localStorage', storage)
  Reflect.deleteProperty(navigator, 'share')
  Reflect.deleteProperty(navigator, 'clipboard')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 20)))
async function start(hash = '') {
  window.history.replaceState(null, '', `/app/${hash && `#${hash}`}`)
  render(<Checker />)
  await settle()
}
const openHash = async (hash: string) => {
  await act(async () => {
    window.history.replaceState(null, '', `/app/#${hash}`)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
  await settle()
}
const click = async (element: HTMLElement) => {
  fireEvent.click(element)
  await settle()
}
const button = (name: string) => screen.getByRole('button', { name })
const noButton = (name: string) => screen.queryByRole('button', { name })
const checkbox = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement
const pinBox = () => screen.queryByRole('checkbox', { name: /^Include my pin/ }) as HTMLInputElement | null
const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement
const box = (name: string) => screen.getByRole('combobox', { name }) as HTMLInputElement
const heightBox = () => screen.getByRole('textbox', { name: /How high/ }) as HTMLInputElement
const status = () => document.querySelector('[data-status]')?.getAttribute('data-status') ?? null
const main = () => document.querySelector('main')!.textContent ?? ''
const mapProps = () => map.props as MapProps
const placePin = async (pin: Pin) => {
  act(() => mapProps().onPinChange(pin))
  await settle()
}

async function pick(label: string, typed: string, name: string, extra?: string) {
  const input = box(label)
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: typed } })
  const option = screen
    .getAllByRole('option')
    .find((o) => o.querySelector('b')?.textContent === name && (!extra || o.querySelector('span')?.textContent === extra))
  expect(option, `${name} ${extra ?? ''}`).toBeTruthy()
  await click(option!)
}
const pickRoad = (roadEn: string, districtEn: string) => pick('Where is it parked?', roadEn, roadEn, districtEn)
const pickCar = (name: string) => pick('Which car?', name, name)
const url = (hash: string) => `${window.location.origin}/app/#${hash}`
async function copied() {
  writeText.mockClear()
  await click(button('Share'))
  expect(writeText).toHaveBeenCalledTimes(1)
  return writeText.mock.calls[0][0]
}

describe('the Share button', () => {
  it('is not on the first screen, and comes with the answer', async () => {
    await start()
    expect(noButton('Share')).toBeNull()
    await click(button('See an example'))
    expect(button('Share')).toBeTruthy()
  })

  it.each<[string, string, string]>([
    ['At risk', LINK, 'AT_RISK'],
    ['Safe upstairs', 'road=lak-si-chaeng-watthana&spot=upper', 'SAFE'],
    ['Not enough data', 'road=other&spot=street&car=honda-city-th', 'NOT_ENOUGH_DATA'],
  ])('is there for %s', async (_name, hash, expected) => {
    await start(hash)
    expect(status()).toBe(expected)
    expect(button('Share')).toBeTruthy()
  })

  it('goes on Stay away, with the pin box', async () => {
    await start(LINK)
    await placePin(PIN)
    expect(button('Share')).toBeTruthy()
    await click(checkbox(WATER))
    expect(status()).toBe('STAY_AWAY')
    expect(noButton('Share')).toBeNull()
    expect(pinBox()).toBeNull()
  })

  it.each<[string, () => Promise<void>]>([
    ['the garage entrance', () => click(radio('Basement'))],
    ['the underside of an unlisted car', () => pick('Which car?', '', "My car isn't listed")],
  ])('waits for %s', async (_name, choose) => {
    await start(LINK)
    expect(button('Share')).toBeTruthy()
    await choose()
    expect(noButton('Share')).toBeNull()
    fireEvent.change(heightBox(), { target: { value: 'abc' } })
    expect(noButton('Share')).toBeNull()
    fireEvent.change(heightBox(), { target: { value: '20' } })
    expect(button('Share')).toBeTruthy()
  })
})

describe('sharing', () => {
  it('copies the address of the page with the spot, and says "Link copied" out loud', async () => {
    onNavigator('share', share)
    await start()
    window.history.replaceState(null, '', '/app/?from=a-friend')
    await pickRoad('Chaeng Watthana', 'Lak Si')
    await pickCar('Honda City')
    await click(checkbox(WARNING))
    expect(await copied()).toBe(url(LINK))
    expect(share).not.toHaveBeenCalled()
    expect(screen.getByText('Link copied').closest('[role="status"], [aria-live]')).not.toBeNull()
    expect(screen.queryByRole('textbox', { name: 'Copy this link' })).toBeNull()
  })

  it('uses the share menu on a touch screen', async () => {
    onNavigator('share', share)
    pointer(true)
    await start(LINK)
    await click(button('Share'))
    expect(share).toHaveBeenCalledTimes(1)
    const data = share.mock.calls[0][0]
    expect(Object.keys(data).sort()).toEqual(['title', 'url'])
    expect(data.url).toBe(url(LINK))
    expect(data.title).toMatch(/\S/)
    expect(data.title).not.toMatch(/safe|at risk|remove now|stay away/i)
    expect(writeText).not.toHaveBeenCalled()
    expect(main()).not.toContain('Link copied')
  })

  it('shows nothing when the driver closes the share menu', async () => {
    share.mockRejectedValue(new DOMException('closed', 'AbortError'))
    onNavigator('share', share)
    pointer(true)
    await start(LINK)
    const before = main()
    await click(button('Share'))
    expect(share).toHaveBeenCalledTimes(1)
    expect(main()).toBe(before)
    expect(writeText).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox', { name: 'Copy this link' })).toBeNull()
  })

  it('copies on a touch screen with no share menu', async () => {
    pointer(true)
    await start(LINK)
    expect(await copied()).toBe(url(LINK))
    expect(screen.getByText('Link copied')).toBeTruthy()
  })

  it.each<[string, () => void]>([
    ['refuses', () => writeText.mockRejectedValue(new DOMException('no', 'NotAllowedError'))],
    ['is missing', () => onNavigator('clipboard', undefined)],
  ])('shows the link to copy by hand when the clipboard %s', async (_name, breakIt) => {
    breakIt()
    await start(LINK)
    await click(button('Share'))
    const field = screen.getByRole('textbox', { name: 'Copy this link' }) as HTMLInputElement
    expect(field.readOnly).toBe(true)
    expect(field.value).toBe(url(LINK))
    expect(main()).not.toContain('Link copied')
  })
})

describe('the pin in a shared link', () => {
  it('has no tick box for a pin the driver did not place', async () => {
    await start(LINK)
    expect(button('Share')).toBeTruthy()
    expect(pinBox()).toBeNull()
    expect(main()).not.toContain('This shows where your car is parked.')
    await placePin(PIN)
    expect(pinBox()!.checked).toBe(false)
    expect(main()).toContain('This shows where your car is parked.')
  })

  it('is left out unless the box is ticked', async () => {
    await start(LINK)
    await placePin(PIN)
    expect(await copied()).toBe(url(LINK))
    await click(pinBox()!)
    expect(await copied()).toBe(url(`${LINK}&${PIN_TEXT}`))
    await click(pinBox()!)
    expect(await copied()).toBe(url(LINK))
  })

  it('needs a new tick for a new pin', async () => {
    await start(LINK)
    await placePin(PIN)
    await click(pinBox()!)
    await placePin({ lat: 13.76, lon: 100.56 })
    expect(pinBox()!.checked).toBe(false)
    expect(await copied()).toBe(url(LINK))
  })

  it('needs a new tick after moving to another road', async () => {
    await start(LINK)
    await placePin(PIN)
    await click(pinBox()!)
    await pickRoad('Sukhumvit', 'Watthana')
    expect(pinBox()).toBeNull()
    await placePin(PIN)
    expect(pinBox()!.checked).toBe(false)
  })
})

describe('opening a link', () => {
  it('fills everything in, gives a fresh answer and takes the link out of the address', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(Response.json(forecast(30))))
    const replace = vi.spyOn(window.history, 'replaceState')
    await start(`${LINK}&water=1&warning=1&status=SAFE`)
    expect(box('Where is it parked?').value).toBe('Chaeng Watthana, Lak Si')
    expect(box('Which car?').value).toBe('Honda City')
    expect(radio('Street').checked).toBe(true)
    expect(status()).toBe('REMOVE_NOW') // today's heavy rain, not anything in the link
    expect(checkbox(WATER).checked).toBe(false)
    expect(checkbox(WARNING).checked).toBe(false)
    expect(screen.queryByText(EXAMPLE)).toBeNull()
    expect(window.location.hash).toBe('')
    expect(window.location.pathname).toBe('/app/')
    expect(replace).toHaveBeenCalledTimes(2) // once by the test, once to remove the link
  })

  it('fills in a garage entrance', async () => {
    await start('road=watthana-sukhumvit&spot=basement&height=60')
    expect(radio('Basement').checked).toBe(true)
    expect(heightBox().value).toBe('60')
    expect(box('Where is it parked?').value).toBe('Sukhumvit, Watthana')
    expect(status()).toBe('SAFE')
  })

  it('fills in an unlisted road and car, with the pin', async () => {
    await start(`road=other&spot=street&height=16.3&${PIN_TEXT}`)
    expect(box('Where is it parked?').value).toBe("My road isn't listed")
    expect(box('Which car?').value).toBe("My car isn't listed")
    expect(heightBox().value).toBe('16.3')
    expect(status()).toBe('NOT_ENOUGH_DATA')
    expect(mapProps().pin).toMatchObject({ lat: 13.75123, lon: 100.55123 })
  })

  it.each([
    'road=no-such-road&spot=street&car=honda-city-th',
    'road=%E0%A4%A&spot=upper',
    `${LINK}&road=watthana-sukhumvit`,
    'hello',
  ])('opens the normal first screen for "#%s", with no error', async (hash) => {
    await start(hash)
    expect(screen.getByText(START)).toBeTruthy()
    expect(status()).toBeNull()
    expect(box('Where is it parked?').value).toBe('')
    expect(box('Which car?').value).toBe('')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(console.error).not.toHaveBeenCalled()
    expect(window.location.hash).toBe('')
  })

  it('does the same for a link opened while the page is open', async () => {
    await start()
    await click(button('See an example'))
    await placePin(PIN)
    await openHash(LINK)
    expect(box('Where is it parked?').value).toBe('Chaeng Watthana, Lak Si')
    expect(mapProps().pin).toMatchObject({ lat: lakSi.lat, lon: lakSi.lon })
    expect(screen.queryByText(EXAMPLE)).toBeNull()
    expect(checkbox(WATER).checked).toBe(false)
    expect(window.location.hash).toBe('')

    await openHash('road=watthana-sukhumvit&spot=basement&height=60')
    expect(heightBox().value).toBe('60') // the link's garage, not cleared as a change of road would
    expect(mapProps().pin).toMatchObject({ lat: sukhumvit.lat, lon: sukhumvit.lon })
  })

  it('never unticks water, whatever link arrives', async () => {
    await start(LINK)
    await click(checkbox(WATER))
    await openHash('road=watthana-sukhumvit&spot=street&car=honda-city-th')
    expect(box('Where is it parked?').value).toBe('Sukhumvit, Watthana')
    expect(checkbox(WATER).checked).toBe(true)
    expect(status()).toBe('STAY_AWAY')
    await openHash('road=nonsense')
    expect(window.location.hash).toBe('')
    expect(status()).toBe('STAY_AWAY')
  })
})

describe('remembering the car', () => {
  it('keeps the picked car for next time, still on the first screen', async () => {
    await start()
    expect(noButton('Forget my car')).toBeNull()
    await pickCar('Honda City')
    expect(localStorage.getItem(KEY)).toBe('honda-city-th')
    expect(button('Forget my car')).toBeTruthy()

    cleanup()
    await start()
    expect(box('Which car?').value).toBe('Honda City')
    expect(box('Where is it parked?').value).toBe('')
    expect(screen.getByText(START)).toBeTruthy()
    expect(status()).toBeNull()
    expect(button('Forget my car')).toBeTruthy()
  })

  it('forgets it, empties the box and moves the focus there', async () => {
    localStorage.setItem(KEY, 'honda-city-th')
    await start()
    await click(button('Forget my car'))
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(box('Which car?').value).toBe('')
    expect(noButton('Forget my car')).toBeNull()
    expect(document.activeElement).toBe(box('Which car?'))
  })

  it("forgets it when the driver says the car isn't listed", async () => {
    await start()
    await pickCar('Honda City')
    expect(localStorage.getItem(KEY)).toBe('honda-city-th')
    await pick('Which car?', '', "My car isn't listed")
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(noButton('Forget my car')).toBeNull()
  })

  it("does not remember the example's car", async () => {
    await start()
    await click(button('See an example'))
    expect(localStorage.length).toBe(0)
    expect(noButton('Forget my car')).toBeNull()

    cleanup()
    localStorage.setItem(KEY, 'toyota-yaris-th')
    await start()
    await click(button('See an example'))
    expect(localStorage.getItem(KEY)).toBe('toyota-yaris-th')
    await pickCar('Ford Ranger XLT 4x4') // a car the driver picks is remembered
    expect(localStorage.getItem(KEY)).toBe('ford-ranger-xlt-4x4-th')
  })

  it("shows a link's car, not the remembered one, and does not remember it", async () => {
    localStorage.setItem(KEY, 'toyota-yaris-th')
    await start(LINK)
    expect(box('Which car?').value).toBe('Honda City')
    expect(localStorage.getItem(KEY)).toBe('toyota-yaris-th')
  })

  it('ignores a car it does not know', async () => {
    localStorage.setItem(KEY, 'no-such-car')
    await start()
    expect(box('Which car?').value).toBe('')
    expect(noButton('Forget my car')).toBeNull()
    await pickCar('Honda City')
    expect(localStorage.getItem(KEY)).toBe('honda-city-th')
  })

  it('writes the car id to storage and nothing else', async () => {
    const write = vi.spyOn(Object.getPrototypeOf(localStorage) as Storage, 'setItem')
    await start()
    await pickRoad('Chaeng Watthana', 'Lak Si')
    await pickCar('Honda City')
    await placePin(PIN)
    await click(pinBox()!)
    await click(button('Share'))
    await click(checkbox(WARNING))
    await click(radio('Basement'))
    fireEvent.change(heightBox(), { target: { value: '60' } })
    await click(checkbox('Water is already on the road or ramp'))
    expect(write.mock.calls.length).toBeGreaterThan(0)
    for (const call of write.mock.calls) expect(call).toEqual([KEY, 'honda-city-th'])
    expect(localStorage.length).toBe(1)
    expect(sessionStorage.length).toBe(0)
    expect(document.cookie).toBe('')
  })

  it('works as before when storage throws', async () => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get: () => {
        throw new DOMException('no', 'SecurityError')
      },
    })
    await start()
    await pickRoad('Chaeng Watthana', 'Lak Si')
    await pickCar('Honda City')
    expect(status()).toBe('AT_RISK')
    expect(noButton('Forget my car')).toBeNull()
    expect(await copied()).toBe(url(LINK))
    expect(console.error).not.toHaveBeenCalled()
  })
})

describe('what the review found', () => {
  it('a link opened while a warning is ticked never unticks it', async () => {
    await start(LINK)
    await click(checkbox(WARNING))
    await openHash('road=watthana-sukhumvit&spot=street&car=honda-city-th')
    expect(checkbox(WARNING).checked).toBe(true)
    expect(status()).toBe('REMOVE_NOW')
  })

  it('remembers the car a link already shows, once the driver picks it', async () => {
    localStorage.setItem(KEY, 'ford-ranger-xlt-4x4-th')
    await start(LINK)
    await pickCar('Honda City')
    expect(localStorage.getItem(KEY)).toBe('honda-city-th')
  })

  it('keeps the focus on Share and the ticked pin when the forecast changes the answer', async () => {
    let arrive: (r: Response) => void = () => {}
    fetchMock.mockImplementation((url) =>
      url.includes('/api/forecast') ? new Promise<Response>((done) => (arrive = done)) : Promise.resolve(new Response('', { status: 404 })),
    )
    await start(LINK)
    await placePin(PIN)
    await click(pinBox()!)
    button('Share').focus()
    await act(async () => arrive(Response.json(forecast(50))))
    await settle()
    expect(status()).toBe('REMOVE_NOW')
    expect(document.activeElement).toBe(button('Share'))
    expect(pinBox()!.checked).toBe(true)
  })

  it('moves the focus to the link when it has to be copied by hand', async () => {
    writeText.mockRejectedValue(new Error('refused'))
    await start(LINK)
    await click(button('Share'))
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Copy this link' }))
  })

  it('takes the note away when the pin box changes', async () => {
    await start(LINK)
    await placePin(PIN)
    await click(button('Share'))
    expect(main()).toContain('Link copied')
    await click(pinBox()!)
    expect(main()).not.toContain('Link copied')
  })
})
