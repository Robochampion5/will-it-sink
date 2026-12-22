// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadCars, loadRoads } from '@/lib/data'
import type { Spot } from '@/lib/result'
import { TopBar } from './TopBar'

const roads = loadRoads()
const cars = loadCars()
const empty: Spot = { road: null, parking: 'street', car: null, carHeight: '', garageHeight: '' }

const road = (roadEn: string, districtEn: string) => roads.find((r) => r.roadEn === roadEn && r.districtEn === districtEn)!
const car = (id: string) => cars.find((c) => c.id === id)!

const NO_ROAD = "My road isn't listed"
const NO_CAR = "My car isn't listed"
const THAI = /[\u0e00-\u0e7f]/

afterEach(cleanup)

function setup(initial: Spot = empty) {
  const onChange = vi.fn<(spot: Spot) => void>()
  function Harness() {
    const [spot, setSpot] = useState(initial)
    return (
      <TopBar
        roads={roads}
        cars={cars}
        spot={spot}
        onChange={(next) => {
          onChange(next)
          setSpot(next)
        }}
      />
    )
  }
  render(<Harness />)
  return { user: userEvent.setup(), onChange }
}

const input = (element: HTMLElement) => element as HTMLInputElement
const roadBox = () => input(screen.getByRole('combobox', { name: 'Where is it parked?' }))
const carBox = () => input(screen.getByRole('combobox', { name: 'Which car?' }))
const garageBox = () => input(screen.getByRole('textbox', { name: 'How high is your garage entrance? (cm)' }))
const undersideBox = () => input(screen.getByRole('textbox', { name: 'How high is its underside? (cm)' }))
const radio = (name: string) => input(screen.getByRole('radio', { name }))
const options = () => screen.queryAllByRole('option')
const page = () => document.body.textContent ?? ''

const option = (...parts: string[]) => {
  const found = options().filter((o) => parts.every((part) => o.textContent!.includes(part)))
  expect(found, `one option with ${parts.join(' + ')}`).toHaveLength(1)
  return found[0]
}

// Everything a driver can see or hear, apart from what they typed into the box themselves.
function expectNoThai() {
  expect(page()).not.toMatch(THAI)
  for (const element of document.body.querySelectorAll('*'))
    for (const { name, value } of element.attributes) if (name !== 'value') expect(value).not.toMatch(THAI)
}

const described = (element: HTMLElement) =>
  (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ')

async function search(user: ReturnType<typeof userEvent.setup>, box: HTMLElement, text: string) {
  await user.clear(box)
  await user.type(box, text)
}

describe('TopBar at first', () => {
  it('has nothing chosen, with placeholders', () => {
    setup()
    expect(roadBox().value).toBe('')
    expect(roadBox().placeholder).toBe('Choose your road')
    expect(carBox().value).toBe('')
    expect(carBox().placeholder).toBe('Choose your car')
    expect(roadBox().getAttribute('aria-expanded')).toBe('false')
    expect(options()).toHaveLength(0)
    screen.getByRole('radiogroup', { name: 'What kind of spot?' })
    expect(radio('Street').checked).toBe(true)
    expect(radio('Basement').checked).toBe(false)
    expect(radio('Upper floor').checked).toBe(false)
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})

describe('road search', () => {
  it.each([
    ['Chaeng', 'Chaeng Watthana', ['Lak Si', 'Bang Khen']],
    ['แจ้งวัฒนะ', 'Chaeng Watthana', ['Lak Si', 'Bang Khen']],
    ['Asok Montri', 'Sukhumvit 21 (Asok)', ['Watthana', 'Khlong Toei']],
    ['New Phetchaburi', 'Phetchaburi', ['Ratchathewi', 'Huai Khwang']],
    ['Udom Suk', 'Sukhumvit 103 (Udom Suk)', ['Bang Na', 'Prawet']],
  ])('typing %s finds %s in each district, in English only', async (typed, roadEn, districts) => {
    const { user } = setup()
    await search(user, roadBox(), typed)
    expect(options()).toHaveLength(districts.length + 1)
    for (const district of districts) option(roadEn, district)
    expect(options().at(-1)!.textContent).toBe(NO_ROAD)
    expectNoThai()
  })

  it('shows road and district once chosen, and passes the road on', async () => {
    const { user, onChange } = setup()
    await search(user, roadBox(), 'Chaeng')
    await user.click(option('Chaeng Watthana', 'Lak Si'))
    expect(roadBox().value).toBe('Chaeng Watthana, Lak Si')
    expect(options()).toHaveLength(0)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith({ ...empty, road: road('Chaeng Watthana', 'Lak Si') })
    expectNoThai()
  })

  it("keeps \"My road isn't listed\" last whatever is typed, and passes on 'unlisted'", async () => {
    const { user, onChange } = setup()
    await user.click(roadBox())
    expect(options()).toHaveLength(roads.length + 1)
    expect(options().at(-1)!.textContent).toBe(NO_ROAD)
    expectNoThai()
    await search(user, roadBox(), 'zzzz')
    expect(options()).toHaveLength(1)
    await user.click(option(NO_ROAD))
    expect(onChange).toHaveBeenLastCalledWith({ ...empty, road: 'unlisted' })
    expect(roadBox().value).toBe(NO_ROAD)
  })
})

describe('car', () => {
  it('lists only cars sold in Thailand', async () => {
    const { user } = setup()
    await user.click(carBox())
    expect(options()).toHaveLength(cars.filter((c) => c.market === 'TH').length + 1)
    expect(options().at(-1)!.textContent).toBe(NO_CAR)
    // Maruti Suzuki Swift is only in the India list.
    await search(user, carBox(), 'Swift')
    expect(options()).toHaveLength(1)
    expect(options()[0].textContent).toBe(NO_CAR)
    // "City (India)" is not listed either.
    await search(user, carBox(), 'Honda City')
    expect(options()).toHaveLength(2)
    expect(page()).not.toContain('India')
  })

  it('passes the chosen car on', async () => {
    const { user, onChange } = setup()
    await search(user, carBox(), 'Honda City')
    await user.click(option('Honda City'))
    expect(carBox().value).toBe('Honda City')
    expect(onChange).toHaveBeenLastCalledWith({ ...empty, car: car('honda-city-th') })
  })

  it("asks for the height when the car isn't listed", async () => {
    const { user, onChange } = setup()
    await search(user, carBox(), 'zzzz')
    await user.click(option(NO_CAR))
    expect(onChange).toHaveBeenLastCalledWith({ ...empty, car: 'unlisted' })
    expect(carBox().value).toBe(NO_CAR)
    expect(undersideBox().value).toBe('')
    await user.type(undersideBox(), '16.3')
    expect(onChange).toHaveBeenLastCalledWith({ ...empty, car: 'unlisted', carHeight: '16.3' })
    expect(page()).toContain('Underside of your car: 16.3 cm')
    expect(described(undersideBox())).toContain('Underside of your car: 16.3 cm')
  })
})

describe('basement', () => {
  const basement: Spot = { ...empty, parking: 'basement' }

  it('swaps the car for an empty garage height box', async () => {
    const { user, onChange } = setup({ ...empty, car: car('honda-city-th') })
    await user.click(radio('Basement'))
    expect(onChange).toHaveBeenLastCalledWith({ ...empty, car: car('honda-city-th'), parking: 'basement' })
    expect(screen.queryByRole('combobox', { name: 'Which car?' })).toBeNull()
    expect(garageBox().value).toBe('')
  })

  it('passes the height on as typed and repeats it back', async () => {
    const { user, onChange } = setup(basement)
    await user.type(garageBox(), '20')
    expect(onChange).toHaveBeenLastCalledWith({ ...basement, garageHeight: '20' })
    expect(garageBox().value).toBe('20')
    expect(page()).toContain('Your garage entrance: 20 cm')
    expect(described(garageBox())).toContain('Your garage entrance: 20 cm')
    expect(screen.queryByRole('button', { name: /^Use / })).toBeNull()
  })

  it('explains 200 cm and offers 20 cm', async () => {
    const { user, onChange } = setup(basement)
    await user.type(garageBox(), '200')
    expect(onChange).toHaveBeenLastCalledWith({ ...basement, garageHeight: '200' })
    for (const message of ["That's over 1 metre. Did you mean 20 cm?", "We can't check entrances of 1 metre or higher."]) {
      expect(page()).toContain(message)
      expect(described(garageBox())).toContain(message)
    }
    expect(page()).not.toContain('Your garage entrance: 200 cm')

    await user.click(screen.getByRole('button', { name: 'Use 20 cm' }))
    expect(onChange).toHaveBeenLastCalledWith({ ...basement, garageHeight: '20' })
    expect(garageBox().value).toBe('20')
    expect(page()).toContain('Your garage entrance: 20 cm')
    expect(page()).not.toContain("That's over 1 metre.")
    expect(screen.queryByRole('button', { name: /^Use / })).toBeNull()
  })

  it('says when the text is not a number', async () => {
    const { user, onChange } = setup(basement)
    await user.type(garageBox(), 'abc')
    expect(onChange).toHaveBeenLastCalledWith({ ...basement, garageHeight: 'abc' })
    expect(described(garageBox())).toContain('Enter a number in centimetres, such as 20.')
  })
})

describe('keyboard', () => {
  const chosen: Spot = { ...empty, road: road('Sukhumvit', 'Watthana'), car: car('honda-city-th') }

  const expectActive = (box: HTMLElement, element: HTMLElement) => {
    expect(element.id).not.toBe('')
    expect(box.getAttribute('aria-activedescendant')).toBe(element.id)
    expect(element.getAttribute('aria-selected')).toBe('true')
    expect(options().filter((o) => o.getAttribute('aria-selected') === 'true')).toHaveLength(1)
  }

  it('picks a road with Tab, typing, arrows and Enter', async () => {
    const { user, onChange } = setup()
    await user.tab()
    expect(document.activeElement).toBe(roadBox())
    await user.keyboard('Chaeng')
    expect(roadBox().getAttribute('aria-expanded')).toBe('true')
    expect(roadBox().getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id)
    const [first, second] = options()
    expectActive(roadBox(), first)
    await user.keyboard('{ArrowDown}')
    expectActive(roadBox(), second)
    await user.keyboard('{ArrowUp}')
    expectActive(roadBox(), first)
    await user.keyboard('{ArrowDown}')
    const district = second.textContent!.includes('Lak Si') ? 'Lak Si' : 'Bang Khen'
    await user.keyboard('{Enter}')
    expect(roadBox().value).toBe(`Chaeng Watthana, ${district}`)
    expect(roadBox().getAttribute('aria-expanded')).toBe('false')
    expect(roadBox().getAttribute('aria-activedescendant')).toBeNull()
    expect(options()).toHaveLength(0)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith({ ...empty, road: road('Chaeng Watthana', district) })
  })

  it.each(['', ' ', 'road', 'Sukumvit'])('Enter after typing "%s" does not choose anything the driver did not ask for', async (typed) => {
    const { user, onChange } = setup()
    await user.tab()
    if (typed) await user.keyboard(typed)
    expect(roadBox().getAttribute('aria-activedescendant')).toBeNull()
    await user.keyboard('{Enter}')
    expect(onChange).not.toHaveBeenCalled()
    await user.keyboard('{ArrowDown}{Enter}')
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('picks a car by keyboard after the road and spot', async () => {
    const { user, onChange } = setup()
    await user.tab()
    await user.tab()
    expect(document.activeElement).toBe(radio('Street'))
    await user.tab()
    expect(document.activeElement).toBe(carBox())
    await user.keyboard('Honda City{Enter}')
    expect(carBox().value).toBe('Honda City')
    expect(onChange).toHaveBeenLastCalledWith({ ...empty, car: car('honda-city-th') })
  })

  it('Escape closes the list and keeps the old choice', async () => {
    const { user, onChange } = setup(chosen)
    await user.tab()
    await user.keyboard('Chaeng')
    expect(roadBox().getAttribute('aria-expanded')).toBe('true')
    await user.keyboard('{Escape}')
    expect(roadBox().getAttribute('aria-expanded')).toBe('false')
    expect(roadBox().getAttribute('aria-activedescendant')).toBeNull()
    expect(options()).toHaveLength(0)
    expect(roadBox().value).toBe('Sukhumvit, Watthana')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('leaving without choosing restores the old text', async () => {
    const { user, onChange } = setup(chosen)
    await user.tab()
    await user.keyboard('Chaeng')
    expect(roadBox().value).toBe('Chaeng')
    await user.tab()
    expect(roadBox().value).toBe('Sukhumvit, Watthana')
    expect(options()).toHaveLength(0)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('does not call onChange when nothing changes', async () => {
    const { user, onChange } = setup(chosen)
    await user.tab()
    await user.tab()
    await user.tab()
    await user.tab()
    expect(roadBox().value).toBe('Sukhumvit, Watthana')
    expect(carBox().value).toBe('Honda City')
    expect(onChange).not.toHaveBeenCalled()
  })
})
