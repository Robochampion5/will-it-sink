import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchForecast, needsRefresh } from '@/lib/forecastClient'

const days = [{ date: '2026-12-22', rainMm: 3 }, { date: '2026-12-23', rainMm: null }]
const good = { rainMm: 3, days, fetchedAt: '2026-12-22T03:00:00.000Z' }
const answer = (body: unknown, status = 200) => vi.stubGlobal('fetch', async () => Response.json(body, { status }))

afterEach(() => vi.unstubAllGlobals())

describe('fetchForecast', () => {
  it('passes on a good forecast, keeping days with no number', async () => {
    answer(good)
    expect(await fetchForecast()).toEqual(good)
  })

  it.each<[string, unknown, number?]>([
    ['an error status', good, 500],
    ['no body', null],
    ['negative rain', { ...good, rainMm: -1 }],
    ['no days', { ...good, days: [] }],
    ['a day with a broken date', { ...good, days: [{ date: 'soon', rainMm: 1 }] }],
    ['a day with rain as text', { ...good, days: [{ date: '2026-12-22', rainMm: '1' }] }],
    ['a day that is null', { ...good, days: [null] }],
  ])('treats %s as no forecast', async (_name, body, status) => {
    answer(body, status)
    expect(await fetchForecast()).toMatchObject({ rainMm: null, days: [] })
  })
})

describe('needsRefresh', () => {
  const asked = Date.parse('2026-12-22T16:30:00Z') // 23:30 in Bangkok
  const after = (minutes: number) => asked + minutes * 60_000
  const failed = { rainMm: null, days: [], fetchedAt: '' }

  it.each([
    ['a good forecast after 29 minutes', good, asked - 60 * 60_000, 29, false],
    ['a good forecast after 30 minutes', good, asked - 60 * 60_000, 30, true],
    ['a good forecast just before midnight in Bangkok', good, asked, 29, false],
    ['a good forecast asked 20 minutes ago, now past midnight', good, asked + 15 * 60_000, 20, true],
    ['a failed forecast after 1 minute', failed, asked, 1, false],
    ['a failed forecast after 2 minutes', failed, asked, 2, true],
    ['a forecast still on its way', null, asked, 1, false],
  ])('%s', (_name, forecast, from, minutes, expected) => {
    expect(needsRefresh(forecast, from, from + minutes * 60_000)).toBe(expected)
  })

  it('asks again when the clock was moved back', () => {
    expect(needsRefresh(good, after(0), after(-5))).toBe(true)
  })
})
