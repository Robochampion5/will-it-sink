import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// connection() only works inside a running Next.js request.
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  connection: async () => {},
}))

const start = '2026-12-22T03:00:00.000Z'
const fetchMock = vi.fn<typeof fetch>()
let GET: typeof import('./route').GET

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(Date.parse(start))
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.resetModules()
  ;({ GET } = await import('./route'))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('GET /api/forecast', () => {
  it('returns the rain and when it was fetched', async () => {
    fetchMock.mockImplementation(async () => 
      Response.json({ daily: { time: ['2026-12-22', '2026-12-23'], precipitation_sum: [0, 12.3] } }),
    )
    const response = await GET()
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const rest = ['24', '25', '26', '27', '28'].map((day) => ({ date: `2026-12-${day}`, rainMm: null }))
    const days = [{ date: '2026-12-22', rainMm: 0 }, { date: '2026-12-23', rainMm: 12.3 }, ...rest]
    expect(await response.json()).toEqual({ rainMm: 12.3, days, fetchedAt: start })
  })

  it('returns 200 with no number when the forecast fails', async () => {
    fetchMock.mockImplementation(async () => new Response('busy', { status: 500 }))
    const response = await GET()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ rainMm: null, days: [], fetchedAt: start })
  })
})
