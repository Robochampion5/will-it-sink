// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bangkokDate } from '@/lib/bangkokDate'
import type { Described } from '@/lib/describe'
import type { Warning } from '@/lib/warning'
import { Checker } from './Checker'
import { LangProvider } from './LangContext'
import '../../tests/jsdomStorage'

const map = vi.hoisted(() => ({ onPinChange: (() => {}) as (pin: { lat: number; lon: number }) => void }))
vi.mock('@/components/MapView', () => {
  const MapView = (props: typeof map) => {
    map.onPinChange = props.onPinChange
    return <div data-testid="map" />
  }
  return { MapView, default: MapView }
})
vi.mock('@/lib/floodReports', () => ({ fetchFloodReports: () => Promise.resolve(null) }))
vi.mock('@/lib/picture', () => ({ shrinkPicture: (file: File) => Promise.resolve(file.name === 'bad.png' ? null : '/9j/AAAA') }))

const today = bangkokDate(Date.now())
const dry = { rainMm: 0, days: [{ date: today, rainMm: 0 }, { date: today, rainMm: 0 }], fetchedAt: new Date().toISOString() }
const warning = (part: Partial<Warning> = {}): Warning =>
  ({ isFloodWarning: true, wholeCity: true, districts: [], unknown: false, startDate: today, endDate: today, summary: 'Heavy rain may flood roads.', ...part })
const described = (part: Partial<Described> = {}): Described => ({ road: null, car: null, spot: null, entranceCm: null, waterPresent: false, ...part })

let sent: { path: string; body: Record<string, unknown>; signal: AbortSignal; reply: (body: unknown) => void }[] = []
beforeEach(() => {
  sent = []
  vi.stubGlobal('fetch', (path: string, init: RequestInit) =>
    path === '/api/forecast'
      ? Promise.resolve(Response.json(dry))
      : new Promise<Response>((resolve, reject) => {
          const signal = init.signal!
          signal.addEventListener('abort', () => reject(signal.reason))
          sent.push({ path, signal, body: JSON.parse(String(init.body)), reply: (body) => resolve(body ? Response.json(body) : new Response(null, { status: 502 })) })
        }))
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 20)))
const start = async (ai = true) => {
  render(<LangProvider><Checker ai={ai} /></LangProvider>)
  await settle()
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const click = async (element: HTMLElement) => {
  fireEvent.click(element)
  await settle()
}
const reply = async (body: unknown) => {
  sent[sent.length - 1].reply(body)
  await settle()
}
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const status = () => document.querySelector('[data-status]')?.getAttribute('data-status') ?? null
const box = () => screen.getByRole('checkbox', { name: 'There is an official flood warning for my area' }) as HTMLInputElement
const water = () => screen.getByRole('checkbox', { name: /Water is already/ })
const road = async (text: string, option: RegExp) => {
  const input = screen.getByRole('combobox', { name: 'Where is it parked?' })
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: text } })
  await click(screen.getByRole('option', { name: option }))
}
const OPEN = 'Have a flood warning? Paste it or add a screenshot.'

it('shows neither box without a key', async () => {
  await start(false)
  await click(button('See an example'))
  expect(screen.queryByText(OPEN)).toBeNull()
  expect(screen.queryByText('Or describe it')).toBeNull()
})

describe('flood warning reader', () => {
  // The example is Sukhumvit in Watthana.
  const read = async (answer: Partial<Warning> | null) => {
    await start()
    await click(button('See an example'))
    await click(button(OPEN))
    type('Flood warning', 'Flood warning for Bangkok')
    await click(button('Read the warning'))
    await reply(answer && warning(answer))
  }

  it('never ticks the box by itself: only Yes does, and the driver can untick it', async () => {
    await read({})
    expect(sent[0].body).toEqual({ text: 'Flood warning for Bangkok', lang: 'en' })
    expect(screen.getByText("Heavy rain may flood roads.")).toBeTruthy()
    expect(screen.getByText(/We can't check if this warning is real/)).toBeTruthy()
    expect(box().checked).toBe(false)
    expect(status()).toBe('AT_RISK')
    await click(button('Yes'))
    expect(box().checked).toBe(true)
    expect(status()).toBe('REMOVE_NOW')
    await click(box())
    expect(box().checked).toBe(false)
    expect(status()).toBe('AT_RISK')
  })
  it('No leaves the box alone', async () => {
    await read({})
    await click(button('No'))
    expect(box().checked).toBe(false)
  })
  it.each([
    ["This doesn't look like a flood warning.", { isFloodWarning: false }],
    ["This warning is for Bang Na. It doesn't mention Watthana.", { wholeCity: false, districts: ['Bang Na'] }],
    [/^This warning ended on 2 Jan 2020\.$/, { startDate: '2020-01-01', endDate: '2020-01-02' }],
    [/^This warning is from 1 Jan 2020/, { startDate: '2020-01-01', endDate: null }],
    [/^This warning starts on 1 Jan 2090/, { startDate: '2090-01-01', endDate: null }],
    ["We couldn't read it. If you have an official warning, tick the box yourself.", null],
  ])('says "%s" and never offers it', async (message, answer) => {
    await read(answer)
    expect(screen.getByText(message)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Yes' })).toBeNull()
    expect(box().checked).toBe(false)
  })
  it('asks about the day when the warning has none', async () => {
    await read({ startDate: null, endDate: null })
    expect(screen.getByText('Is this warning for today or tomorrow?')).toBeTruthy()
    await click(button('Yes'))
    expect(screen.getByText('Use this warning?')).toBeTruthy()
    expect(box().checked).toBe(false)
  })
  it('unticks for a road in another district, but never a box ticked by hand', async () => {
    await read({ wholeCity: false, districts: ['Watthana'] })
    await click(button('Yes'))
    expect(box().checked).toBe(true)
    await road('Chaeng Watthana', /Lak Si/)
    expect(box().checked).toBe(false)
    expect(screen.getByText("This warning is for Watthana. It doesn't mention Lak Si.")).toBeTruthy()
    await click(box())
    expect(box().checked).toBe(true)
    await road('Sukhumvit', /^Sukhumvit Watthana/)
    await road('Chaeng Watthana', /Lak Si/)
    expect(box().checked).toBe(true)
  })
  it('asks where the car is on a road we do not know, and again when the pin moves', async () => {
    await read({ wholeCity: false, districts: ['Watthana'] })
    await road('zzz', /isn't listed/)
    expect(screen.getByText('This warning is for Watthana. Is your car there?')).toBeTruthy()
    await click(button('Yes'))
    await click(button('Yes'))
    expect(box().checked).toBe(true)
    act(() => map.onPinChange({ lat: 13.7, lon: 100.5 }))
    await settle()
    expect(box().checked).toBe(true) // stays careful until the driver answers
    await click(button('No'))
    expect(box().checked).toBe(false)
  })
  it('asks again when the pin moves on a listed road', async () => {
    await read({ wholeCity: false, districts: ['Watthana'] })
    await click(button('Yes'))
    act(() => map.onPinChange({ lat: 13.88, lon: 100.57 }))
    await settle()
    expect(screen.getByText('This warning is for Watthana. Is your car there?')).toBeTruthy()
    await click(button('No'))
    expect(box().checked).toBe(false)
  })
  it('does not tick for a warning that ended while the page was open', async () => {
    await read({})
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse(today) + 3 * 86_400_000)
    await click(button('Yes'))
    expect(box().checked).toBe(false)
    expect(screen.getByText(/^This warning ended on/)).toBeTruthy()
    vi.restoreAllMocks()
  })
  it('keeps the focus in the box after adding a screenshot', async () => {
    await start()
    await click(button('See an example'))
    await click(button(OPEN))
    const input = screen.getByLabelText('Add a screenshot')
    input.focus()
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.png')] } })
    await settle()
    expect(document.activeElement).not.toBe(document.body)
  })
  it('goes away with water, and a late reply changes nothing', async () => {
    await start()
    await click(button('See an example'))
    await click(button(OPEN))
    type('Flood warning', 'x')
    await click(button('Read the warning'))
    await click(water())
    expect(status()).toBe('STAY_AWAY')
    expect(sent[0].signal.aborted).toBe(true)
    expect(screen.queryByText(OPEN)).toBeNull()
    expect(screen.queryByText('Or describe it')).toBeNull()
    await reply(warning())
    await click(water())
    expect(screen.queryByText('Use this warning?')).toBeNull()
  })
  it('cancels', async () => {
    await start()
    await click(button('See an example'))
    await click(button(OPEN))
    type('Flood warning', 'x')
    await click(button('Read the warning'))
    expect(screen.getByText('Reading the warning...')).toBeTruthy()
    await click(button('Cancel'))
    expect(sent[0].signal.aborted).toBe(true)
    expect(button('Read the warning')).toBeTruthy()
  })
  it('labels the sample until the end', async () => {
    await start()
    await click(button('See an example'))
    await click(button(OPEN))
    await click(button('Try a sample'))
    expect(screen.getByText('Sample, not a real warning')).toBeTruthy()
    await click(button('Read the warning'))
    await reply(warning())
    await click(button('Yes'))
    expect(box().checked).toBe(true)
    expect(screen.getByText('Sample, not a real warning')).toBeTruthy()
  })
  it('sends a screenshot, and says so when it cannot be read', async () => {
    await start()
    await click(button('See an example'))
    await click(button(OPEN))
    const add = async (name: string) => {
      fireEvent.change(screen.getByLabelText('Add a screenshot'), { target: { files: [new File(['x'], name)] } })
      await click(button('Read the warning'))
    }
    await add('bad.png')
    expect(screen.getByText(/We couldn't read it/)).toBeTruthy()
    expect(sent).toHaveLength(0)
    await click(button('Remove'))
    await add('good.png')
    expect(sent[0].body).toEqual({ jpeg: '/9j/AAAA', lang: 'en' })
  })
  it('shows no Thai summary on the English screen', async () => {
    await read({ summary: 'ฝนตกหนัก' })
    expect(screen.getByText('Use this warning?')).toBeTruthy()
    expect(screen.queryByText('ฝนตกหนัก')).toBeNull()
  })
})

describe('describe it', () => {
  const say = async (text: string, answer: Partial<Described> | null) => {
    await start()
    await click(button('Or describe it'))
    type('Describe where your car is', text)
    await click(button('Fill in the form'))
    if (answer !== undefined) await reply(answer && described(answer))
  }
  const roadBox = () => (screen.getByRole('combobox', { name: 'Where is it parked?' }) as HTMLInputElement).value

  it('fills in the normal boxes', async () => {
    await say('Honda City on Chaeng Watthana, Lak Si', { road: 'Chaeng Watthana', car: 'Honda City', spot: 'street' })
    expect(roadBox()).toBe('Chaeng Watthana, Lak Si')
    expect(status()).toBe('AT_RISK')
    expect(screen.getByText(/We filled in what we found/)).toBeTruthy()
  })
  it('lets the driver choose between roads, and says what is missing', async () => {
    await say('Sukhumvit', { road: 'Sukhumvit' })
    expect(roadBox()).toBe('')
    expect(screen.getByText("You didn't name a car. Choose it in the list.")).toBeTruthy()
    await click(screen.getAllByRole('button', { name: /^Sukhumvit in / })[0])
    expect(roadBox()).toMatch(/^Sukhumvit, /)
    expect(document.activeElement).not.toBe(document.body)
  })
  it('never shows Safe before the driver confirms an upper floor', async () => {
    await say('5th floor, Chaeng Watthana, Lak Si', { road: 'Chaeng Watthana', spot: 'upper' })
    expect(status()).toBeNull()
    expect(screen.getByText('Is your car on an upper floor?')).toBeTruthy()
    await click(button('Yes'))
    expect(status()).toBe('SAFE')
  })
  it('does not fill in the spot after No', async () => {
    await say('5th floor, Chaeng Watthana, Lak Si', { road: 'Chaeng Watthana', spot: 'upper' })
    await click(button('No'))
    expect(roadBox()).toBe('Chaeng Watthana, Lak Si')
    expect((screen.getByRole('radio', { name: 'Street' }) as HTMLInputElement).checked).toBe(true)
    expect(status()).toBeNull()
  })
  it('water means Stay away at once, even without a road', async () => {
    await say('water is around my car', { waterPresent: true })
    expect(status()).toBe('STAY_AWAY')
    expect(screen.queryByTestId('map')).toBeNull()
  })
  it('drops a late reply when the driver chose something meanwhile', async () => {
    await start()
    await click(button('Or describe it'))
    type('Describe where your car is', '5th floor')
    await click(button('Fill in the form'))
    await click(screen.getByRole('radio', { name: 'Basement' }))
    expect(sent[0].signal.aborted).toBe(true)
    await reply(described({ spot: 'upper' }))
    expect((screen.getByRole('radio', { name: 'Basement' }) as HTMLInputElement).checked).toBe(true)
    expect(screen.queryByText('Is your car on an upper floor?')).toBeNull()
  })
  it('says so when it fails', async () => {
    await say('x', null)
    expect(screen.getByText("We couldn't read it. Choose your road and car yourself.")).toBeTruthy()
  })
})
