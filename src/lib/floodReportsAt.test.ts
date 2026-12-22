import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchFloodReports, readFloodReports } from '@/lib/floodReports'

// Made-up squares on a grid with steps of 1, so the edges are exact.
// Row 0: columns 0, 5 and 6. Row 1: empty. Row 2: column 1.
const file = {
  lat0: 10, lon0: 100, latStep: 1, lonStep: 1, firstYear: 2021, from: '2021-09-03', to: '2026-12-23',
  filled: ['hB', '', 'C'],
  squares: ['A' + 'iKBC' + 'C', '', 'XgAB'],
}
const at = (lat: number, lon: number) => readFloodReports(file)!.at({ lat, lon })

const none = { count: 0, years: [], depth: null }
const first = { level: 'lower', ...none }
const flooded = { level: 'higher', count: 66, years: [2022, 2024], depth: 'knee' }
const last = { level: 'higher', ...none }

afterEach(() => vi.unstubAllGlobals())

describe('at', () => {
  it.each([
    ['the first corner', 10, 100, first],
    ['just inside the first square', 10.999, 100.999, first],
    ['a square with flood reports', 10.5, 105, flooded],
    ['the end of that square', 10.5, 105.999, flooded],
    ['the square after it, in the next character', 10.5, 106, last],
    ['no level, only a flood nearby', 12.5, 101.5, { level: null, count: 1, years: [2026], depth: null }],
  ])('reads %s', (_name, lat, lon, expected) => {
    expect(at(lat, lon)).toEqual(expected)
  })

  it.each([
    ['an empty square', 10.5, 101.5],
    ['an empty row', 11.5, 100.5],
    ['past the last column', 10.5, 107],
    ['far past the last column', 10.5, 300],
    ['past the last row', 13, 101.5],
    ['just south of the grid', 9.999, 100.5],
    ['just west of the grid', 10.5, 99.999],
    ['a position that is not a number', NaN, NaN],
  ])('gives null for %s', (_name, lat, lon) => {
    expect(at(lat, lon)).toBeNull()
  })
})

describe('broken files', () => {
  it.each<[string, object]>([
    ['a depth with no flood report', { squares: ['EiKBCC', '', 'XgAB'] }],
    ['a flood report with a count of 0', { squares: ['AiKAAC', '', 'XgAB'] }],
    ['a flood report with no year', { squares: ['AiABCC', '', 'XgAB'] }],
    ['text left over in a row', { squares: ['AiKBCCA', '', 'XgAB'] }],
    ['a missing row', { squares: ['AiKBCC', ''] }],
    ['a step of 0', { latStep: 0 }],
  ])('rejects %s', (_name, change) => {
    expect(readFloodReports({ ...file, ...change })).toBeNull()
  })

  it('gives null when the file never arrives', async () => {
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort())
    vi.stubGlobal('fetch', (_url: string, { signal }: RequestInit) => Promise.reject(signal!.reason))
    await expect(fetchFloodReports()).resolves.toBeNull()
    expect(AbortSignal.timeout).toHaveBeenCalled()
    vi.restoreAllMocks()
  })
})
