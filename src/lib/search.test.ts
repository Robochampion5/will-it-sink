import { describe, expect, it } from 'vitest'
import { loadCars, loadRoads } from '@/lib/data'
import { matchCars, matchRoads } from '@/lib/search'

const roads = loadRoads()
const cars = loadCars()
const ids = (rows: { id: string }[]) => rows.map((row) => row.id).sort()
const names = (text: string) => [...new Set(matchRoads(roads, text).map((road) => road.roadEn))]
const districts = (text: string) => matchRoads(roads, text).map((road) => road.districtEn).sort()

describe('matchRoads', () => {
  it.each(['Chaeng', 'แจ้งวัฒนะ'])('finds Chaeng Watthana in both districts from "%s"', (text) => {
    expect(ids(matchRoads(roads, text))).toEqual(['bangkok-bang-khen|แจ้งวัฒนะ', 'bangkok-lak-si|แจ้งวัฒนะ'])
  })

  it.each([
    ['Asok Montri', 'Sukhumvit 21 (Asok)', ['Khlong Toei', 'Watthana']],
    ['New Phetchaburi', 'Phetchaburi', ['Huai Khwang', 'Ratchathewi']],
    ['Udom Suk', 'Sukhumvit 103 (Udom Suk)', ['Bang Na', 'Prawet']],
  ])('finds a road by its old name, %s', (text, roadEn, where) => {
    expect(names(text)).toEqual([roadEn])
    expect(districts(text)).toEqual(where)
  })

  it('needs every typed word, in the road or district name', () => {
    const expected = roads.filter((road) => road.roadEn.includes('Sukhumvit') && road.districtEn === 'Watthana')
    expect(ids(expected)).toContain('bangkok-watthana|สุขุมวิท')
    expect(ids(matchRoads(roads, 'sukhumvit watthana'))).toEqual(ids(expected))
    expect(ids(matchRoads(roads, '  SUKHUMVIT    WATTHANA '))).toEqual(ids(expected))
  })

  it.each([
    ['ถนนแจ้งวัฒนะ', 'แจ้งวัฒนะ'],
    ['ถ.สุขุมวิท', 'สุขุมวิท'],
    ['ถ. สุขุมวิท', 'สุขุมวิท'],
    ['ซอยอุดมสุข', 'อุดมสุข'],
    ['ซ.อุดมสุข', 'อุดมสุข'],
    ['Sukhumvit Road', 'Sukhumvit'],
    ['sukhumvit rd', 'Sukhumvit'],
    ['Sukhumvit Rd.', 'Sukhumvit'],
    ['Soi Udom Suk', 'Udom Suk'],
    ['Chaeng-Watthana', 'Chaeng Watthana'],
    ['Asok Din Daeng', 'Asok-Din Daeng'],
  ])('finds the same roads for "%s" as for "%s"', (text, plain) => {
    expect(matchRoads(roads, plain).length).toBeGreaterThan(0)
    expect(ids(matchRoads(roads, text))).toEqual(ids(matchRoads(roads, plain)))
  })

  it.each(['road', 'Soi', 'rd.', 'ถนน', 'ซอย', '-'])('gives every road for "%s" alone', (text) => {
    expect(matchRoads(roads, text)).toHaveLength(185)
  })

  it('still finds every road by each of its own names', () => {
    const lost = roads.flatMap((road) =>
      [road.roadEn, road.roadTh, ...road.searchNames].filter((name) => !matchRoads(roads, name).includes(road)),
    )
    expect(lost).toEqual([])
    expect(names('Southern Railway Road 1')).toEqual(['Southern Railway Road 1'])
  })

  it('gives every road for nothing typed, and none for nonsense', () => {
    expect(matchRoads(roads, '')).toHaveLength(185)
    expect(matchRoads(roads, '   ')).toHaveLength(185)
    expect(matchRoads(roads, 'zzzz')).toEqual([])
  })
})

describe('matchCars', () => {
  const thai = cars.filter((car) => car.market === 'TH')

  it('lists only cars sold in Thailand', () => {
    expect(thai).toHaveLength(31)
    expect(ids(matchCars(cars, ''))).toEqual(ids(thai))
  })

  it('finds a car by make and model', () => {
    const found = matchCars(cars, ' honda  CITY ')
    expect(ids(found)).toContain('honda-city-th')
    expect(found.filter((car) => car.market !== 'TH')).toEqual([])
  })

  it('never finds a car sold only in India', () => {
    const india = cars.find((car) => car.market === 'IN')!
    expect(ids(matchCars(cars, `${india.make} ${india.model}`))).not.toContain(india.id)
  })
})
