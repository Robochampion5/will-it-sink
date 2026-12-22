import { statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadRoads } from '@/lib/data'
import { checkRoadLines, loadRoadLines } from '@/lib/roadLines'

const roads = loadRoads()
const id = 'bangkok-lak-si|แจ้งวัฒนะ'
const line = [
  [13.89, 100.56],
  [13.9, 100.57],
]

describe('checkRoadLines', () => {
  it('passes good lines through unchanged', () => {
    expect(checkRoadLines({ [id]: [line, line] }, roads)).toEqual({ [id]: [line, line] })
  })

  it.each([
    ['an unknown road', { 'bangkok-nowhere|x': [line] }],
    ['a line with 1 point', { [id]: [[line[0]]] }],
    ['a point north of Bangkok', { [id]: [[line[0], [15, 100.57]]] }],
    ['a point east of Bangkok', { [id]: [[line[0], [13.9, 102]]] }],
    ['lat and lon swapped', { [id]: [[line[0], [100.57, 13.9]]] }],
    ['a point that is not numbers', { [id]: [[line[0], ['13.9', '100.57']]] }],
    ['lines that are not a list', { [id]: 'line' }],
    ['a line that is not a list', { [id]: ['line'] }],
    ['nothing at all', null],
  ])('throws on %s', (_name, value) => {
    // Not a TypeError from a missing module or a crash on bad data: it must be our own error.
    expect(() => checkRoadLines(value, roads)).toThrow(/road-lines/)
  })
})

describe('the road lines file', () => {
  it('has lines only for our roads', () => {
    const keys = Object.keys(loadRoadLines())
    const ours = new Set(roads.map((road) => road.id))
    expect(keys.length).toBeGreaterThan(0)
    expect(keys.filter((key) => !ours.has(key))).toEqual([])
  })

  it('is under 300 KB', () => {
    expect(statSync('public/data/road-lines.json').size).toBeLessThan(300_000)
  })
})
