// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Forecast } from '@/lib/forecast'
import type { Conditions } from '@/lib/result'
import { RainPanel } from './RainPanel'

// 22 Dec 2026 is a Tuesday.
const week = (rain: (number | null)[]): Forecast => ({
  rainMm: Math.max(rain[0]!, rain[1]!),
  days: rain.map((rainMm, i) => ({ date: `2026-12-${22 + i}`, rainMm })),
  fetchedAt: '2026-12-22T03:00:00.000Z',
})
const base: Conditions = {
  forecast: week([0, 12, null, 4, 35, 3, 1]),
  rainAnswer: null,
  officialWarning: false,
  waterPresent: false,
}
const failed: Conditions = { ...base, forecast: { rainMm: null, days: [], fetchedAt: '2026-12-22T03:00:00.000Z' } }
const ANSWERS = ['Little or no rain', 'Some rain', 'Heavy rain']
const WARNING = 'There is an official flood warning for my area'

afterEach(cleanup)

function show(conditions: Conditions, loading = false) {
  const onRainAnswer = vi.fn()
  const onWarning = vi.fn()
  render(<RainPanel conditions={conditions} loading={loading} onRainAnswer={onRainAnswer} onWarning={onWarning} />)
  return { user: userEvent.setup(), onRainAnswer, onWarning }
}
const text = () => document.body.textContent ?? ''
const buttons = () => screen.queryAllByRole('button')

describe('RainPanel', () => {
  it('shows 7 days, with a dash and not 0 for a day without a number', () => {
    show(base)
    expect(screen.getByRole('heading', { name: 'Some rain today or tomorrow' })).toBeTruthy()
    expect(screen.getByText('Rain forecast for Bangkok, in mm')).toBeTruthy()
    const items = screen.getAllByRole('listitem').map((item) => item.textContent!)
    const expected = [
      ['Today', '0'], ['Wed', '12'], ['Thu', '–'], ['Fri', '4'], ['Sat', '35'], ['Sun', '3'], ['Mon', '1'],
    ]
    expect(items).toHaveLength(7)
    expected.forEach(([label, value], i) => {
      expect(items[i]).toContain(label)
      expect(items[i].replace(label, '').trim()).toBe(value)
    })
    expect(buttons()).toHaveLength(0)
    expect(document.querySelector('[data-dry]')).toBeNull()
  })

  it('says once, in a paragraph, how often a forecast like this meant a flood', () => {
    show(base) // 12 mm tomorrow
    const lines = screen.getAllByText(
      'On days with a forecast like this, a main road somewhere in Bangkok flooded about 27% of the time. This is for all of Bangkok, not your street.',
    )
    expect(lines).toHaveLength(1)
    expect(lines[0].tagName).toBe('P')
    expect(text().match(/%/g)).toHaveLength(1)
  })

  it.each<[string, Conditions, boolean]>([
    ['while loading', { ...base, forecast: null }, true],
    ['when the forecast failed', failed, false],
    ['when it failed and the driver answered Heavy rain', { ...failed, rainAnswer: 'HIGH' }, false],
    ['with water there', { ...base, waterPresent: true }, false],
    ['with an official warning', { ...base, officialWarning: true }, false],
  ])('shows no percent %s', (_name, conditions, loading) => {
    show(conditions, loading)
    expect(text()).not.toContain('%')
  })

  it('marks a dry week on the chart', () => {
    show({ ...base, forecast: week([0, 0, 0, 0, 0, 0, 0]) })
    expect(document.querySelector('[data-dry]')).not.toBeNull()
  })

  it('asks the driver when the forecast fails, and shows no number', () => {
    show(failed)
    expect(screen.getByRole('heading', { name: 'Forecast unavailable' })).toBeTruthy()
    expect(screen.getByText('What does your weather app say for today and tomorrow?')).toBeTruthy()
    expect(buttons().map((b) => b.textContent)).toEqual(ANSWERS)
    expect(buttons().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false'])
    expect(screen.queryByRole('list')).toBeNull()
    expect(text()).not.toMatch(/\d|\bmm\b/)
  })

  it.each([
    [0, 'LOW'],
    [1, 'WATCH'],
    [2, 'HIGH'],
  ] as const)('button %i answers %s', async (i, answer) => {
    const { user, onRainAnswer } = show(failed)
    await user.click(buttons()[i])
    expect(onRainAnswer).toHaveBeenCalledExactlyOnceWith(answer)
  })

  it('shows which answer is chosen', () => {
    show({ ...failed, rainAnswer: 'HIGH' })
    expect(buttons().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true'])
  })

  it('shows neither numbers nor the three answers while loading', () => {
    show({ ...base, forecast: null }, true)
    expect(screen.getByRole('heading', { name: 'Checking the rain forecast' })).toBeTruthy()
    expect(buttons()).toHaveLength(0)
    expect(screen.queryByRole('list')).toBeNull()
    expect(text()).not.toMatch(/\d/)
    expect(text()).not.toContain('Forecast unavailable')
  })

  it.each<[string, Conditions, boolean]>([
    ['with a forecast', base, false],
    ['without a forecast', failed, false],
    ['while loading', { ...base, forecast: null }, true],
  ])('takes the official warning %s', async (_name, conditions, loading) => {
    const { user, onWarning } = show(conditions, loading)
    const box = screen.getByRole('checkbox', { name: WARNING }) as HTMLInputElement
    expect(box.checked).toBe(false)
    await user.click(box)
    expect(onWarning).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('shows the warning box ticked once it is', () => {
    show({ ...base, officialWarning: true })
    expect((screen.getByRole('checkbox', { name: WARNING }) as HTMLInputElement).checked).toBe(true)
  })
})
