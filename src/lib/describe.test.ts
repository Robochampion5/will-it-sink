import { describe, expect, it } from 'vitest'
import { loadCars, loadRoads } from '@/lib/data'
import { fillSpot, readDescribeReply, type Described } from '@/lib/describe'

const roads = loadRoads()
const cars = loadCars()
const reply = (part: object = {}) => ({ road: null, spot: null, car: null, entranceCm: null, waterPresent: null, ...part })
const read = (text: string, part: object) => readDescribeReply(reply(part), text)
const fill = (text: string, part: Partial<Described>) =>
  fillSpot({ road: null, spot: null, car: null, entranceCm: null, waterPresent: false, ...part }, text, roads, cars)

describe('readDescribeReply', () => {
  it.each([
    ['nothing', null], ['an empty reply', {}], ['an unknown spot', reply({ spot: 'roof' })], ['a height as text', reply({ entranceCm: '20' })],
    ['a height that is not a number', reply({ entranceCm: NaN })], ['water as text', reply({ waterPresent: 'yes' })],
  ])('rejects %s', (_, bad) => expect(readDescribeReply(bad, 'x')).toBeNull())

  it.each([
    ['ramp is 20 cm', 20, 20], ['ramp is 0.2 m', 20, 20], ['ramp is 200mm', 20, 20], ['ทางลาดสูง ๒๐ ซม.', 20, 20],
    ['ทางลาดสูง 0.2 เมตร', 20, 20], ['ทางลาดสูง 150 มม.', 15, 15], ['ramp about 20', 20, 20], ['a 12.5cm hump', 12.5, 12.5],
    ['up to my ankle', 10, null], ['ramp is 20 cm', 25, null], ['a 90-mm hump', 90, null], ['ทางลาด 90 มิล', 90, null], ['ทางลาด 90 มิล', 9, 9], ['ramp is 8 inches', 8, null], ['ramp is 8 inches', 20.32, null],
    ['ramp is 8"', 8, null], ['ramp is 1 ft', 1, null], ['ramp is 120 cm', 20, null], ['ramp is 0.2 m', 0.2, null], ['basement', 20, null],
  ])('%s, reply %d: %s', (text, entranceCm, expected) => expect(read(text, { spot: 'basement', entranceCm })?.entranceCm).toBe(expected))

  it('drops a road the driver never wrote', () => {
    expect(read('parked near my office', { road: 'Sukhumvit' })?.road).toBeNull()
    expect(read('ถนน สุขุมวิท', { road: 'ถนนสุขุมวิท' })?.road).toBe('ถนนสุขุมวิท')
  })
  it('does not believe a basement or an upper floor next to words for street level', () => {
    for (const text of ["I'm on the 5th floor, the car is outside", 'Condo floor 8, street parking', 'ผมอยู่ชั้น 5 รถจอดริมถนน', 'รถจอดหน้าคอนโด ห้องอยู่ชั้น 9', 'Car is on the ground floor, office on level 3', 'จอดชั้น 1'])
      expect(read(text, { spot: 'upper' })?.spot, text).toBeNull()
    expect(read('basement flat, car on the street', { spot: 'basement' })?.spot).toBeNull()
    for (const text of ['Upper floor, car park on Silom street', 'จอดชั้น 10 อาคารจอดรถ ถนนสีลม', 'Car park level 12']) expect(read(text, { spot: 'upper' })?.spot, text).toBe('upper')
    expect(read('basement level 1, Rama 4', { spot: 'basement' })?.spot).toBe('basement')
    expect(read('car is outside', { spot: 'street' })?.spot).toBe('street')
    expect(read('Basement, the water in the street is knee deep', { spot: 'basement', waterPresent: true })?.spot).toBe('basement')
  })
  it('counts water only when it is true', () => {
    expect(read('x', { waterPresent: true })?.waterPresent).toBe(true)
    for (const waterPresent of [false, null]) expect(read('x', { waterPresent })?.waterPresent).toBe(false)
  })
})

describe('fillSpot', () => {
  it('fills one matching road and car', () => {
    const { spot, needsYes } = fill('Honda City on Chaeng Watthana in Lak Si', { road: 'Chaeng Watthana', car: 'Honda City', spot: 'street' })
    expect(spot).toMatchObject({ road: { id: 'bangkok-lak-si|แจ้งวัฒนะ' }, car: { id: 'honda-city-th' }, parking: 'street' })
    expect(needsYes).toBe(false)
  })
  it('gives the same roads for the Thai name', () =>
    expect(fill('ถนนสุขุมวิท', { road: 'ถนนสุขุมวิท' }).roads).toEqual(fill('Sukhumvit Road', { road: 'Sukhumvit Road' }).roads))
  it('asks when several roads fit, and never picks one', () => {
    const { spot, roads: several } = fill('Sukhumvit', { road: 'Sukhumvit' })
    expect(spot.road).toBeNull()
    expect(several.length).toBeGreaterThan(1)
    expect(new Set(several.map((road) => road.roadEn))).toEqual(new Set(['Sukhumvit']))
  })
  it('never takes a numbered soi for the main road, or a bare number for a road', () => {
    expect(fill('Sukhumvit 999', { road: 'Sukhumvit 999' })).toMatchObject({ spot: { road: null }, roads: [], asked: { road: true } })
    expect(fill('Soi 4', { road: 'Soi 4' })).toMatchObject({ spot: { road: null }, roads: [] })
  })
  it('finds Asok, as in our own example', () => {
    const { spot, roads: several } = fill('in a basement near Asok', { road: 'Asok' })
    expect(spot.road).toBeNull()
    expect(several.map((road) => `${road.roadEn}, ${road.districtEn}`).sort()).toEqual(['Sukhumvit 21 (Asok), Khlong Toei', 'Sukhumvit 21 (Asok), Watthana'])
  })
  it('finds every road by its English and its Thai name', () => {
    for (const road of roads)
      for (const name of [road.roadEn, road.roadTh]) {
        const { spot, roads: several } = fill(name, { road: name })
        expect([spot.road, ...several].map((match) => (match as typeof road | null)?.id), name).toContain(road.id)
      }
  })
  it('never takes part of a number for the whole number', () => {
    for (const road of roads) {
      const [number] = road.roadEn.match(/\d+/) ?? []
      if (!number || number.length < 2) continue
      const shorter = road.roadEn.replace(number, number.slice(0, -1))
      const { spot, roads: several } = fill(shorter, { road: shorter })
      for (const match of [spot.road, ...several]) if (match) expect((match as typeof road).id).not.toBe(road.id)
    }
  })
  it('leaves an unknown road and car empty and says so', () =>
    expect(fill('Tesla on Moon Road', { road: 'Moon Road', car: 'Lunar Rover' })).toMatchObject({ spot: { road: null, car: null }, asked: { road: true, car: true }, noSpot: true }))
  it('asks before anything that could lead to Safe', () => {
    expect(fill('5th floor', { spot: 'upper' }).needsYes).toBe(true)
    expect(fill('basement 20 cm', { spot: 'basement', entranceCm: 20 })).toMatchObject({ needsYes: true, spot: { garageHeight: '20' } })
    expect(fill('basement', { spot: 'basement' }).needsYes).toBe(false)
  })
  it.each(['Chom Thong', 'Bang Na', 'Bang Bon', 'Lat Krabang', 'Din Daeng', 'Khlong San', 'Bang Rak', 'Thon Buri', 'บางนา', 'ดินแดง'])('never takes the district %s for a road', (name) => {
    const { spot, roads: maybe } = fill(`basement in ${name}, ramp 90 cm`, { road: name, spot: 'basement', entranceCm: 90 })
    expect(spot.road).toBeNull()
    expect(maybe.length).toBeGreaterThan(0)
  })
  it('takes it for a road when the driver says so', () => {
    expect(fill('on Chom Thong road', { road: 'Chom Thong' }).spot.road).not.toBeNull()
    expect(fill('ถนนจอมทอง', { road: 'จอมทอง' }).spot.road).not.toBeNull()
  })
  it('offers a car that only partly fits, and never picks it', () => {
    expect(fill('Mazda 3', { car: 'Mazda 3' })).toMatchObject({ spot: { car: null }, cars: [{ make: 'Mazda' }] })
    for (const car of cars.filter((c) => c.market === 'TH')) expect(fill('x', { car: `${car.make} ${car.model}` }).spot.car).toBe(car)
  })
  it('keeps the car already chosen when none is mentioned', () => {
    expect(fillSpot({ road: null, spot: null, car: null, entranceCm: null, waterPresent: false }, 'x', roads, cars, cars[0]).spot.car).toBe(cars[0])
    expect(fillSpot({ road: null, spot: null, car: 'Lunar Rover', entranceCm: null, waterPresent: false }, 'x', roads, cars, cars[0]).spot.car).toBeNull()
  })
  it('ignores a height for a street', () => expect(fill('20 cm', { spot: 'street', entranceCm: 20 }).spot.garageHeight).toBe(''))
  it.each(['street', 'basement', 'upper', null] as const)('water with %s: Stay away can show at once, and nothing that could be Safe is filled in', (spot) => {
    const { spot: wet, needsYes } = fill('water', { spot, entranceCm: 90, waterPresent: true })
    expect(wet).toMatchObject({ road: 'unlisted', garageHeight: '', parking: spot === 'basement' ? 'basement' : 'street' })
    expect(needsYes).toBe(false)
  })
})
