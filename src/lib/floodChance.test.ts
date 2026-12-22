import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { floodChance } from '@/lib/floodChance'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8').replace(/^\uFEFF/, '')

describe('floodChance', () => {
  // LOW 56 of 1,130 days, WATCH 141 of 518, HIGH 46 of 85.
  it.each([
    [0, 5],
    [4.9, 5],
    [5, 27],
    [19.9, 27],
    [20, 54],
    [200, 54],
  ])('%s mm gives %s percent', (mm, percent) => {
    expect(floodChance(mm)).toBe(percent)
  })

  it.each([null, NaN, -1, -0.1, Infinity, -Infinity])('gives no chance, never 0, for %s', (mm) => {
    expect(floodChance(mm)).toBeNull()
  })
})

describe('rain-table.json', () => {
  it('adds up the rows of the published odds', () => {
    const [header, ...rows] = read('data/raw/bangkok-flood-odds-by-forecast-rain.csv').trim().split(/\r?\n/)
    const names = header.split(',')
    const sums: Record<string, { days: number; floodDays: number }> = {}
    for (const row of rows) {
      const cells = row.split(',')
      const cell = (name: string) => Number(cells[names.indexOf(name)])
      const from = cell('forecast_rain_min_mm')
      const band = from < 5 ? 'LOW' : from < 20 ? 'WATCH' : 'HIGH'
      sums[band] ??= { days: 0, floodDays: 0 }
      sums[band].days += cell('days')
      sums[band].floodDays += cell('days_with_flooded_roads')
    }
    expect(rows).toHaveLength(5)
    expect(JSON.parse(read('public/data/rain-table.json'))).toEqual(sums)
  })
})
