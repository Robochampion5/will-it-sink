import { describe, expect, it } from 'vitest'
import { placeNumbers, type Box, type Point } from '@/lib/mapNumbers'

const size = { x: 343, y: 380 }
const pinAt = ({ x, y }: Point): Box => ({ left: x - 19, right: x + 19, top: y - 48, bottom: y + 2 })
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const touches = ({ x, y }: Point, box: Box) =>
  x + 15 > box.left && x - 15 < box.right && y + 15 > box.top && y - 15 < box.bottom

describe('placeNumbers', () => {
  it('leaves a number that is already clear where it is', () => {
    const spots = [{ x: 60, y: 60 }, { x: 200, y: 200 }]
    expect(placeNumbers(spots, size, [pinAt({ x: 120, y: 300 })])).toEqual(spots)
  })

  it('moves a number out from under the pin, but not far', () => {
    const pin = pinAt({ x: 170, y: 200 })
    const spot = { x: 172, y: 186 }
    const [moved] = placeNumbers([spot], size, [pin])
    expect(touches(moved, pin)).toBe(false)
    expect(apart(moved, spot)).toBeLessThan(50)
  })

  it('never puts a moved number on another one, even a later one', () => {
    const pin = pinAt({ x: 170, y: 200 })
    const spots = [{ x: 170, y: 195 }, { x: 170, y: 220 }, { x: 206, y: 180 }]
    const placed = placeNumbers(spots, size, [pin])
    expect(placed[2]).toEqual(spots[2]) // it was clear, so the others go round it
    placed.forEach((a, i) => {
      expect(touches(a, pin)).toBe(false)
      placed.slice(i + 1).forEach((b) => expect(apart(a, b)).toBeGreaterThanOrEqual(30))
    })
  })

  it('brings a number in from the edge, but leaves one that is out of view', () => {
    const [edge, outside] = placeNumbers([{ x: 3, y: 100 }, { x: -40, y: 100 }], size, [])
    expect(edge.x).toBeGreaterThanOrEqual(15)
    expect(outside).toEqual({ x: -40, y: 100 })
  })

  it('stays put when there is no room at all', () => {
    expect(placeNumbers([{ x: 50, y: 50 }], size, [{ left: 0, top: 0, right: 343, bottom: 380 }])).toEqual([{ x: 50, y: 50 }])
  })
})
