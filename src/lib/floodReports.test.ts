import { existsSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchFloodReports, readFloodReports } from '@/lib/floodReports'

// at() is not tested here. The file format is described at the top of scripts/train_places.py.
const FILE = 'public/data/flood-reports.json'
const real = () => JSON.parse(readFileSync(FILE, 'utf-8'))
const header = { lat0: 13.45, lon0: 100.3, latStep: 0.0009038, lonStep: 0.0009246, firstYear: 2021, from: '2021-09', to: '2026-12' }

afterEach(() => vi.unstubAllGlobals())

describe('readFloodReports', () => {
  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['null', null],
    ['a number', 7],
    ['a string', 'flood reports'],
    ['cut off JSON text', '{"lat0":13.45,"lon0":1'],
    ['an empty object', {}],
    ['an empty list', []],
    ['another shape', { hello: 'there' }],
    ['a header with no squares', header],
    ['filled that is not a list', { ...header, filled: 'B', squares: ['A'] }],
    ['squares that are not strings', { ...header, filled: ['B'], squares: [1] }],
    ['a filled square with no text', { ...header, filled: ['B'], squares: [''] }],
    ['a square cut off after 2 of its 4 characters', { ...header, filled: ['B'], squares: ['PB'] }],
    ['a character that is not in the code', { ...header, filled: ['B'], squares: ['!'] }],
  ])('gives null for %s', (_name, json) => {
    expect(readFloodReports(json)).toBeNull()
  })

  it.skipIf(!existsSync(FILE))('reads the real file', () => {
    const json = real()
    const got = readFloodReports(json)
    expect(got?.from).toBe(json.from)
    expect(got?.to).toBe(json.to)
    expect(got?.from).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(typeof got?.at).toBe('function')
  })

  it.skipIf(!existsSync(FILE))('gives null for the real file when it is cut short', () => {
    const json = real()
    const row = json.squares.findIndex((text: string) => text !== '')
    const squares = json.squares.with(row, json.squares[row].slice(0, -1))
    expect(readFloodReports({ ...json, squares })).toBeNull()
    expect(readFloodReports({ ...json, squares: undefined })).toBeNull()
  })
})

describe('fetchFloodReports', () => {
  it.each<[string, () => Promise<Response>]>([
    ['a missing file', () => Promise.resolve(new Response('not found', { status: 404 }))],
    ['a network error', () => Promise.reject(new TypeError('offline'))],
    ['a page that is not JSON', () => Promise.resolve(new Response('<html>'))],
    ['JSON of the wrong shape', () => Promise.resolve(Response.json({ hello: 'there' }))],
  ])('gives null for %s', async (_name, reply) => {
    const fetchMock = vi.fn(reply)
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchFloodReports()).resolves.toBeNull()
    expect((fetchMock.mock.calls[0] as unknown[])[0]).toBe('/data/flood-reports.json')
  })
})
