// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Car } from '@/lib/types'
import { SpotDrawing } from './SpotDrawing'

const FLOOD = 'Worst flood here 30 cm'
const LIMIT = 'Underside of your Honda City 13.5 cm'
const key = { flood: '30 cm', limit: '13.5 cm', variesByVersion: false }

type Props = Parameters<typeof SpotDrawing>[0]
const base: Props = { parking: 'street', body: 'sedan', limitCm: 13.5, worstCm: 30, drawingKey: key, carName: 'Honda City' }

afterEach(cleanup)

const draw = (change: Partial<Props> = {}) => {
  cleanup()
  return render(<SpotDrawing {...base} {...change} />)
}
const num = (testId: string, attribute: string) => {
  const value = screen.getByTestId(testId).getAttribute(attribute)
  expect(value, `${testId} ${attribute}`).not.toBeNull()
  return Number(value)
}

describe('SpotDrawing', () => {
  it('is an image that says it is to scale, with the flood and the limit', () => {
    draw()
    const label = screen.getByRole('img', { name: /to scale/i }).getAttribute('aria-label') ?? ''
    expect(label).toContain(FLOOD)
    expect(label).toContain(LIMIT)
  })

  it('shows the key as text outside the drawing', () => {
    const { container } = draw()
    for (const svg of container.querySelectorAll('svg')) svg.remove()
    expect(container.textContent).toContain(FLOOD)
    expect(container.textContent).toContain(LIMIT)
    expect(container.textContent).not.toContain('varies by version')
  })

  it('says "varies by version" only when true', () => {
    const { container } = draw({ drawingKey: { ...key, variesByVersion: true } })
    expect(container.textContent).toContain('varies by version')
  })

  it('draws 30 cm of water twice as high as 15 cm', () => {
    draw({ worstCm: 15 })
    const low = num('water', 'height')
    draw({ worstCm: 30 })
    expect(low).toBeGreaterThan(0)
    expect(num('water', 'height')).toBeCloseTo(low * 2)
  })

  it('draws no water when there is no flood on record', () => {
    draw({ worstCm: null })
    expect(screen.getByTestId('ground')).toBeTruthy()
    expect(screen.queryByTestId('water')).toBeNull()
  })

  it.each([
    ['street', 13.5],
    ['basement', 20],
  ] as const)('%s: the limit line is %s cm above the ground, in the water scale', (parking, limitCm) => {
    draw({ parking, limitCm })
    const perCm = num('water', 'height') / 30
    expect(num('limit-line', 'data-y')).toBeCloseTo(num('ground', 'y') - limitCm * perCm)
  })

  it('has no limit line without a limit', () => {
    draw({ limitCm: null })
    expect(screen.queryByTestId('limit-line')).toBeNull()
  })

  it('upper floor: the car is above the water and there is no limit line', () => {
    draw({ parking: 'upper' })
    const waterTop = num('ground', 'y') - num('water', 'height')
    // data-y on the car is the bottom of its wheels. SVG y grows downwards.
    expect(num('car', 'data-y')).toBeLessThan(waterTop)
    expect(screen.queryByTestId('limit-line')).toBeNull()
  })

  it('draws five different body shapes', () => {
    const outlines = (['sedan', 'hatchback', 'suv', 'mpv', 'pickup'] as Car['body'][]).map((body) => {
      draw({ body })
      const car = screen.getByTestId('car')
      expect(car.getAttribute('data-body')).toBe(body)
      return [car, ...car.querySelectorAll('*')].map((e) => e.getAttribute('d') ?? e.getAttribute('points') ?? '').join('')
    })
    expect(outlines.every((outline) => outline !== '')).toBe(true)
    expect(new Set(outlines).size).toBe(5)
  })

  it.each([
    [29.9, true],
    [30, true], // as deep as the entrance counts as reached, as on the card
    [30.1, false],
    [60, false],
  ])('basement: a 30 cm flood and a %s cm entrance floods the garage: %s', (limitCm, floods) => {
    draw({ parking: 'basement', limitCm, worstCm: 30 })
    expect(screen.queryByTestId('garage-water') !== null).toBe(floods)
  })

  it('basement: the entrance line is not capped', () => {
    draw({ parking: 'basement', limitCm: 99.9 })
    expect(num('ground', 'y') - num('limit-line', 'data-y')).toBeCloseTo(99.9)
  })

  it.each(['street', 'basement', 'upper'] as const)('%s: the water never covers the numbers on the scale', (parking) => {
    const { container } = draw({ parking, limitCm: 90, worstCm: 20 })
    const numbers = [...container.querySelectorAll('svg text')]
    expect(numbers.map((n) => n.textContent)).toEqual(['20', '40', '60', '80', '100'])
    for (const number of numbers) {
      // Drawn later means drawn on top.
      expect(screen.getByTestId('water').compareDocumentPosition(number) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(number.getAttribute('stroke')).toBe('#fff') // an outline, so the water line behind it doesn't cut through
      expect(number.getAttribute('paint-order')).toBe('stroke')
    }
  })
})
