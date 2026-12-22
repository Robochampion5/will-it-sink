// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Home from '@/app/page'
import { loadRoads } from '@/lib/data'
import type { Forecast } from '@/lib/forecast'
import '../../tests/jsdomStorage'
import { stripAllowed } from '../../tests/latin'

type MapProps = { pin: { lat: number; lon: number } | null; onPinChange: (pin: { lat: number; lon: number }) => void }
const map = vi.hoisted(() => ({ props: null as unknown }))
// The real map's words are checked in the browser tests.
vi.mock('@/components/MapView', () => {
  const MapView = (props: unknown) => {
    map.props = props
    return <div data-testid="map" />
  }
  return { MapView, default: MapView }
})
vi.mock('@/lib/floodReports', () => ({
  fetchFloodReports: () =>
    Promise.resolve({ from: '2022-01-01', to: '2026-10-01', at: () => ({ level: 'higher', count: 7, years: [2022, 2024], depth: 'knee' }) }),
}))

const sukhumvit = loadRoads().find((r) => r.id === 'bangkok-watthana|สุขุมวิท')!
const THAI = /[\u0e00-\u0e7f]/
const KEY = 'will-it-sink-lang'
const forecast: Forecast = {
  rainMm: 0,
  days: [0, 0, 0, 0, 0, 0, 0].map((rainMm, i) => ({ date: `2026-12-${22 + i}`, rainMm })),
  fetchedAt: '2026-12-22T03:00:00.000Z',
}
const fetchMock = vi.fn<(url: string) => Promise<Response>>()

beforeEach(() => {
  map.props = null
  fetchMock.mockReset().mockImplementation(() => Promise.resolve(Response.json(forecast)))
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  document.documentElement.lang = 'en'
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 20)))
const start = async () => {
  const view = render(<Home />)
  await settle()
  return view
}
const click = async (element: Element | null) => {
  expect(element).toBeTruthy()
  fireEvent.click(element!)
  await settle()
}
const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const toThai = () => click(screen.getByRole('button', { name: 'ไทย' }))
const toEnglish = () => click(screen.getByRole('button', { name: 'English' }))
const example = () => click($('.start button'))
const water = () => $<HTMLInputElement>('.say input[type=checkbox]')
const warning = () => $<HTMLInputElement>('.rainp input[type=checkbox]')
const combobox = (i: number) => document.querySelectorAll<HTMLInputElement>('[role=combobox]')[i]
const status = () => $('[data-status]')?.getAttribute('data-status') ?? null
const radio = (value: string) => click($(`input[name=parking][value=${value}]`))
const type = async (input: HTMLInputElement, value: string) => {
  fireEvent.change(input, { target: { value } })
  await settle()
}
// Run while the screen is English. `i` is 0 for the road box, 1 for the car box.
const pick = async (i: number, typed: string, bold?: string, grey?: string) => {
  fireEvent.focus(combobox(i))
  fireEvent.change(combobox(i), { target: { value: typed } })
  const options = screen.getAllByRole('option')
  const found = bold
    ? options.find((o) => o.querySelector('b')?.textContent === bold && (!grey || o.querySelector('span')?.textContent === grey))
    : options.at(-1) // "not listed"
  await click(found!)
  fireEvent.blur(combobox(i))
}
const tap = async () => {
  await act(async () => (map.props as MapProps).onPinChange({ lat: 13.73, lon: 100.57 }))
  await settle()
}

// Every word a driver can see or hear, apart from the language switch.
function words(): string[] {
  const found: string[] = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!node.parentElement!.closest('.lang, script, style')) found.push(node.textContent!)
  }
  for (const element of document.body.querySelectorAll('*')) {
    if (element.closest('.lang')) continue
    for (const name of ['aria-label', 'placeholder', 'title', 'alt', 'aria-valuetext', 'aria-description'])
      found.push(element.getAttribute(name) ?? '')
    if (element instanceof HTMLInputElement && element.type === 'text' && !element.value.startsWith('http') && !element.closest('.height')) found.push(element.value)
  }
  return found.filter((text) => text.trim())
}
const expectThai = (where: string) => {
  expect(words().filter((text) => /[A-Za-z]{2,}/.test(stripAllowed(text))), `English left: ${where}`).toEqual([])
  expect(words().filter((text) => THAI.test(text)).length, where).toBeGreaterThan(5)
}

describe('the language switch', () => {
  it('starts in English, with both choices in the top bar', async () => {
    await start()
    const thai = screen.getByRole('button', { name: 'ไทย' })
    const english = screen.getByRole('button', { name: 'English' })
    expect(thai.getAttribute('lang')).toBe('th')
    expect(english.getAttribute('lang')).toBe('en')
    expect(thai.getAttribute('aria-pressed')).toBe('false')
    expect(english.getAttribute('aria-pressed')).toBe('true')
    expect(thai.closest('header.top')).toBeTruthy()
    expect(thai.closest('.lang')).toBe(english.closest('.lang'))
    expect(screen.getByText("Could a flood reach your parked car in Bangkok? Choose your road and car.")).toBeTruthy()
    expect(words().filter((text) => THAI.test(text))).toEqual([])
    expect(document.documentElement.lang).not.toBe('th')
  })

  it('sets the page language, the pressed button and the stored choice', async () => {
    await start()
    await toThai()
    expect(document.documentElement.lang).toBe('th')
    expect(localStorage.getItem(KEY)).toBe('th')
    expect(screen.getByRole('button', { name: 'ไทย' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'English' }).getAttribute('aria-pressed')).toBe('false')
    await toEnglish()
    expect(document.documentElement.lang).toBe('en')
    expect(localStorage.getItem(KEY)).toBe('en')
  })

  it('is still Thai after a reload', async () => {
    const first = await start()
    await toThai()
    first.unmount()
    document.documentElement.lang = 'en'
    await start()
    expect(document.documentElement.lang).toBe('th')
    expect(screen.getByRole('button', { name: 'ไทย' }).getAttribute('aria-pressed')).toBe('true')
    expectThai('after a reload')
  })

  it('works with storage off', async () => {
    const off = () => {
      throw new Error('storage is off')
    }
    vi.stubGlobal('localStorage', { getItem: off, setItem: off, removeItem: off, clear: () => {} })
    await start()
    await toThai()
    expect(document.documentElement.lang).toBe('th')
    expectThai('storage off')
  })
})

describe('every word turns Thai, and back', () => {
  const noThaiInEnglish = async () => {
    await toEnglish()
    expect(words().filter((text) => THAI.test(text))).toEqual([])
  }

  it('first screen, road list and car list', async () => {
    await start()
    await toThai()
    expectThai('first screen')
    fireEvent.focus(combobox(0))
    expectThai('road list')
    expect(document.body.textContent).toContain(sukhumvit.roadTh)
    fireEvent.blur(combobox(0))
    fireEvent.focus(combobox(1))
    expectThai('car list')
    fireEvent.blur(combobox(1))
    await noThaiInEnglish()
  })

  it('the example, its history, share note and stay away', async () => {
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: () => Promise.resolve() } }))
    await start()
    await toThai()
    await example()
    expect(status()).toBe('AT_RISK')
    expect(combobox(0).value).toContain(sukhumvit.roadTh)
    expect(combobox(0).value).toContain(sukhumvit.districtTh)
    expect(combobox(1).value).toBe('Honda City')
    await click($('.share button.btn'))
    await tap()
    expectThai('example, with a moved pin')
    await click(water())
    expect(status()).toBe('STAY_AWAY')
    expectThai('stay away')
    expect(screen.queryByTestId('map')).toBeNull()
    expect($('.share')).toBeNull()
    expect($('a[href*="google.com/maps"]')).toBeNull()
    expect($('main ol')).toBeNull()
    await noThaiInEnglish()
  })

  it('unlisted road and car, with height messages', async () => {
    await start()
    await pick(0, '')
    await pick(1, '')
    await toThai()
    expectThai('before a height')
    for (const value of ['abc', '150', '40', '18']) {
      await type($<HTMLInputElement>('.height input'), value)
      expectThai(`car height ${value}`)
    }
    await tap()
    expectThai('unlisted, after a tap')
    await radio('basement')
    for (const value of ['', '150', '5']) {
      await type($<HTMLInputElement>('.height input'), value)
      expectThai(`garage height ${value}`)
    }
    await radio('upper')
    expectThai('upper floor')
    await noThaiInEnglish()
  })

  it('no forecast', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(Response.json({ rainMm: null, days: [], fetchedAt: forecast.fetchedAt })))
    await start()
    await toThai()
    await example()
    expectThai('no forecast')
    await click($('.rainp .ch button:last-of-type'))
    await click(warning())
    expectThai('heavy rain and a warning')
    await noThaiInEnglish()
  })
})

describe('changing the language changes only words', () => {
  it('keeps the road, car, typed height, pin and ticks on the street', async () => {
    await start()
    await pick(0, 'Sukhumvit', 'Sukhumvit', 'Watthana')
    await pick(1, '')
    await type($<HTMLInputElement>('.height input'), '18')
    await tap()
    await click(warning())
    const before = { status: status(), pin: (map.props as MapProps).pin }
    expect(before.status).not.toBeNull()
    for (const change of [toThai, toEnglish, toThai]) {
      await change()
      expect(status()).toBe(before.status)
      expect((map.props as MapProps).pin).toEqual(before.pin)
      expect($<HTMLInputElement>('.height input').value).toBe('18')
      expect(warning().checked).toBe(true)
      expect($<HTMLInputElement>('input[value=street]').checked).toBe(true)
    }
    expect(combobox(0).value).toContain(sukhumvit.roadTh)
    await click(water())
    for (const change of [toEnglish, toThai]) {
      await change()
      expect(water().checked).toBe(true)
      expect(status()).toBe('STAY_AWAY')
    }
    await toEnglish()
    expect(combobox(0).value).toBe('Sukhumvit, Watthana')
  })

  it('keeps the basement spot and garage height', async () => {
    await start()
    await pick(0, 'Sukhumvit', 'Sukhumvit', 'Watthana')
    await radio('basement')
    await type($<HTMLInputElement>('.height input'), '22')
    const before = status()
    for (const change of [toThai, toEnglish]) {
      await change()
      expect(status()).toBe(before)
      expect($<HTMLInputElement>('input[value=basement]').checked).toBe(true)
      expect($<HTMLInputElement>('.height input').value).toBe('22')
    }
  })
})
