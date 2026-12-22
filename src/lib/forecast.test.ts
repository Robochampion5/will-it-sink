import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { assess } from '@/lib/assess'
import { outlookFromRain } from '@/lib/outlook'

const start = '2026-12-22T03:00:00.000Z'
const minutes = (n: number, extraMs = 0) => vi.setSystemTime(Date.parse(start) + n * 60_000 + extraMs)

const fetchMock = vi.fn<typeof fetch>()
const reply = (body: string, status = 200) => async () => new Response(body, { status })
const rainFor = (time: unknown, ...precipitation_sum: unknown[]) => reply(JSON.stringify({ daily: { time, precipitation_sum } }))
const week = ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28']
// Values for the first days of the week; days with no value are missing from the reply.
const rain = (...mm: unknown[]) => rainFor(week, ...mm)
// The 7 entries we should give back for those values.
const daysOf = (...mm: (number | null)[]) => week.map((date, i) => ({ date, rainMm: mm[i] ?? null }))
const down = async (): Promise<Response> => {
  throw new TypeError('fetch failed')
}

// A fresh module each test, so the cache does not carry over.
let getForecast: typeof import('@/lib/forecast').getForecast

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  minutes(0)
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.resetModules()
  ;({ getForecast } = await import('@/lib/forecast'))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('forecast', () => {
  it.each([
    [0, 12.3, 12.3],
    [12.3, 0, 12.3],
    [0, 0, 0],
  ])('for days of %s and %s mm is %s mm', async (today, tomorrow, rainMm) => {
    fetchMock.mockImplementation(rain(today, tomorrow, 1, 2, 3, 4, 5))
    const days = daysOf(today, tomorrow, 1, 2, 3, 4, 5)
    expect(await getForecast()).toEqual({ rainMm, days, fetchedAt: start })
  })

  it('does not let heavy rain from day 3 on change the answer', async () => {
    fetchMock.mockImplementation(rain(1, 2, 90, 90, 90, 90, 90))
    expect((await getForecast()).rainMm).toBe(2)
  })

  const good = [1, 2, 3, 4, 5, 6, 7]
  const spoiled: [string, (i: number) => () => Promise<Response>][] = [
    ['null', (i) => rain(...good.with(i, null as never))],
    ['a string', (i) => rain(...good.with(i, '30' as never))],
    ['negative', (i) => rain(...good.with(i, -1))],
    ['too big to hold', (i) => reply(`{"daily":{"time":${JSON.stringify(week)},"precipitation_sum":[${good.map((mm, n) => (n === i ? '1e999' : mm))}]}}`)],
    ['wrongly dated', (i) => rainFor(week.with(i, '2027-01-15'), ...good)],
  ]

  describe.each([2, 3, 4, 5, 6])('day index %s', (i) => {
    it.each(spoiled)('is null, never 0, when it is %s', async (_name, answer) => {
      fetchMock.mockImplementation(answer(i))
      const days = daysOf(...good).with(i, { date: week[i], rainMm: null })
      expect(await getForecast()).toEqual({ rainMm: 2, days, fetchedAt: start })
    })
  })

  it('has null, never 0, for days the reply leaves out', async () => {
    fetchMock.mockImplementation(rain(1, 2, 3))
    expect((await getForecast()).days).toEqual(daysOf(1, 2, 3))
  })

  it('asks Open-Meteo for 7 days of Bangkok rain', async () => {
    fetchMock.mockImplementation(rain(0, 0))
    await getForecast()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const url = new URL(String(fetchMock.mock.calls[0][0]))
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      latitude: '13.75',
      longitude: '100.5',
      daily: 'precipitation_sum',
      forecast_days: '7',
      timezone: 'Asia/Bangkok',
    })
  })

  it('gives up after 4 seconds', async () => {
    const realTimeout = AbortSignal.timeout.bind(AbortSignal)
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => realTimeout(10))
    // Answers only by giving up when the signal says so.
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        }),
    )
    expect(await getForecast()).toEqual({ rainMm: null, days: [], fetchedAt: start })
    expect(timeout).toHaveBeenCalledWith(4000)
  })

  it('gives up when the reply starts but never finishes', async () => {
    const realTimeout = AbortSignal.timeout.bind(AbortSignal)
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => realTimeout(10))
    fetchMock.mockImplementation(async (_url, init) => {
      const start = (body: ReadableStreamDefaultController) =>
        init?.signal?.addEventListener('abort', () => body.error(init.signal?.reason))
      return new Response(new ReadableStream({ start }))
    })
    expect(await getForecast()).toEqual({ rainMm: null, days: [], fetchedAt: start })
  })

  it('never lets Next.js keep the reply', async () => {
    fetchMock.mockImplementation(rain(0, 0))
    await getForecast()
    expect(fetchMock.mock.calls[0][1]?.cache).toBe('no-store')
  })

  it.each([
    ['a 500 with a body that looks fine', reply('{"daily":{"time":["2026-12-22","2026-12-23"],"precipitation_sum":[1,2]}}', 500)],
    ['a network error', down],
    ['a body that is not JSON', reply('<html>busy</html>')],
    ['a null body', reply('null')],
    ['no daily', reply('{}')],
    ['no precipitation_sum', reply('{"daily":{"time":["2026-12-22","2026-12-23"]}}')],
    ['no days', rain()],
    ['only one day', rain(12)],
    ['one day null', rain(12, null)],
    ['a bad today in a full week', rain(null, 1, 2, 3, 4, 5, 6)],
    ['a bad tomorrow in a full week', rain(1, -1, 2, 3, 4, 5, 6)],
    ['a wrongly dated today in a full week', rainFor(week.with(0, '2026-12-21'), 1, 2, 3, 4, 5, 6, 7)],
    ['a string', rain(12, '30')],
    ['the text NaN', rain('NaN', 12)],
    ['a negative', rain(12, -1)],
    ['a number too big to hold', reply('{"daily":{"time":["2026-12-22","2026-12-23"],"precipitation_sum":[1e999,12]}}')],
    ['days that are over', rainFor(['2026-12-21', '2026-12-22'], 0, 0)],
    ['the same day twice', rainFor(['2026-12-22', '2026-12-22'], 0, 0)],
    ['a day missing', rainFor(['2026-12-21', '2026-12-23'], 0, 0)],
    ['no dates', rainFor(undefined, 0, 0)],
  ])('has no number after %s', async (_name, answer) => {
    fetchMock.mockImplementation(answer)
    expect(await getForecast()).toEqual({ rainMm: null, days: [], fetchedAt: start })
  })
})

describe('forecast cache', () => {
  it('reuses a good answer for under 30 minutes', async () => {
    fetchMock.mockImplementation(rain(1, 2, 3, 4, 5, 6, 7))
    await getForecast()
    fetchMock.mockImplementation(rain(30, 40))
    minutes(30, -1)
    expect(await getForecast()).toEqual({ rainMm: 2, days: daysOf(1, 2, 3, 4, 5, 6, 7), fetchedAt: start })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('asks again at 30 minutes', async () => {
    fetchMock.mockImplementation(rain(1, 2))
    await getForecast()
    fetchMock.mockImplementation(rain(30, 40))
    minutes(30)
    expect(await getForecast()).toEqual({ rainMm: 40, days: daysOf(30, 40), fetchedAt: '2026-12-22T03:30:00.000Z' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('asks again after midnight in Bangkok, when tomorrow is a new day', async () => {
    vi.setSystemTime(Date.parse('2026-12-22T16:50:00.000Z')) // 23:50 in Bangkok
    fetchMock.mockImplementation(rain(1, 2))
    await getForecast()
    fetchMock.mockImplementation(rainFor(['2026-12-23', '2026-12-24'], 2, 40))
    vi.setSystemTime(Date.parse('2026-12-22T17:00:00.000Z')) // 00:00
    expect((await getForecast()).rainMm).toBe(40)
  })

  it('asks again if the clock moves back', async () => {
    fetchMock.mockImplementation(rain(1, 2))
    await getForecast()
    minutes(-60)
    await getForecast()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not keep a failure', async () => {
    fetchMock.mockImplementation(down)
    await getForecast()
    fetchMock.mockImplementation(rain(1, 2))
    expect(await getForecast()).toEqual({ rainMm: 2, days: daysOf(1, 2), fetchedAt: start })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('never gives the old number after 30 minutes with the API down', async () => {
    fetchMock.mockImplementation(rain(1, 2))
    await getForecast()
    fetchMock.mockImplementation(down)
    minutes(31)
    expect(await getForecast()).toEqual({ rainMm: null, days: [], fetchedAt: '2026-12-22T03:31:00.000Z' })
    expect(await getForecast()).toEqual({ rainMm: null, days: [], fetchedAt: '2026-12-22T03:31:00.000Z' })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})

describe('a failed forecast', () => {
  it('is unknown, never low, all the way to the status', async () => {
    fetchMock.mockImplementation(down)
    const outlook = outlookFromRain((await getForecast()).rainMm, false)
    expect(outlook).toBe('UNKNOWN')

    const spot = { parking: 'street', limitCm: 16.3, outlook, waterPresent: false } as const
    expect(assess({ ...spot, road: { floodDays: 41, planWorstCm: 30 } }).status).toBe('AT_RISK')
    expect(assess({ ...spot, road: null }).status).toBe('NOT_ENOUGH_DATA')
  })
})
