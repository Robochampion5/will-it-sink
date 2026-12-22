import { readFileSync } from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { findSafeParking } from '../../src/lib/parking'

const data = (file: string) => JSON.parse(readFileSync(`public/data/${file}.json`, 'utf8'))
const sukhumvit = data('roads').find((r: { id: string }) => r.id === 'bangkok-watthana|สุขุมวิท')
const THAI = /[\u0e00-\u0e7f]/

// Today and six more days in Bangkok, all dry.
function dryForecast() {
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: new Date(Date.now() + 7 * 3_600_000 + i * 86_400_000).toISOString().slice(0, 10),
    rainMm: 0,
  }))
  return { rainMm: 0, days, fetchedAt: new Date().toISOString() }
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/forecast', (route) => route.fulfill({ json: dryForecast() }))
  await page.route(/tiles\.openfreemap\.org/, (route) => route.abort())
  await page.goto('/')
})

const roadBox = (page: Page) => page.getByRole('combobox', { name: 'Where is it parked?' })
const carBox = (page: Page) => page.getByRole('combobox', { name: 'Which car?' })
const status = (page: Page) => page.locator('[data-status]')
const waterBox = (page: Page) => page.getByRole('checkbox', { name: 'Water is already around my car' })
const map = (page: Page) => page.locator('.leaflet-container')

async function expectStayAway(page: Page) {
  await expect(status(page)).toHaveAttribute('data-status', 'STAY_AWAY')
  await expect(page.getByRole('heading', { name: 'Stay away' })).toBeVisible()
  await expect(map(page)).toHaveCount(0)
  await expect(page.getByRole('link', { name: /Directions/ })).toHaveCount(0)
}

async function noThaiNoSideScroll(page: Page) {
  // The language switch says ไทย in Thai. It is the only Thai an English screen may show.
  expect(
    await page.evaluate(() => {
      const hidden = [...document.querySelectorAll<HTMLElement>('.lang')]
      hidden.forEach((el) => (el.style.display = 'none'))
      const text = document.body.innerText
      hidden.forEach((el) => (el.style.display = ''))
      return text
    }),
  ).not.toMatch(THAI)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
}

test('pick a road and a car, see a status, then water means stay away', async ({ page }) => {
  await roadBox(page).fill('Chaeng Watthana')
  await page.getByRole('option', { name: /Chaeng Watthana.*Lak Si/ }).click()
  await carBox(page).fill('Honda City')
  await page.getByRole('option', { name: /^Honda City Sedan/ }).click()
  await expect(status(page)).toHaveAttribute('data-status', 'AT_RISK')
  await expect(page.getByRole('heading', { name: 'At risk' })).toBeVisible()
  await expect(map(page)).toBeVisible()

  await waterBox(page).check()
  await expectStayAway(page)
})

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    if (await target.evaluate((el) => el === document.activeElement, undefined, { timeout: 100 }).catch(() => false)) return
  }
  throw new Error(`Tab never reached ${target}`)
}

test('works with the keyboard only', async ({ page }) => {
  await tabTo(page, roadBox(page))
  await page.keyboard.type('Chaeng Watthana Lak Si')
  await page.keyboard.press('Enter')
  await expect(roadBox(page)).toHaveValue('Chaeng Watthana, Lak Si')
  await tabTo(page, carBox(page))
  await page.keyboard.type('Honda City')
  await page.keyboard.press('Enter')
  await expect(carBox(page)).toHaveValue('Honda City')
  await expect(status(page)).toHaveAttribute('data-status', 'AT_RISK')
  await tabTo(page, waterBox(page))
  await page.keyboard.press('Space')
  await expectStayAway(page)
})

test('no side scrolling and no Thai, on the first screen and the example', async ({ page }) => {
  await expect(page.getByText("Could a flood reach your parked car in Bangkok? Choose your road and car.")).toBeVisible()
  await expect(map(page)).toBeVisible()
  await noThaiNoSideScroll(page)

  await page.getByRole('button', { name: 'See an example' }).click()
  await expect(status(page)).toHaveAttribute('data-status', 'AT_RISK')
  await expect(page.getByRole('link', { name: /Directions/ })).toHaveCount(3)
  await noThaiNoSideScroll(page)
})

// The pin needs class "map-pin" and each numbered car park marker class "map-park" (Leaflet divIcon className).
test('without the background, the map still has the road, the pin and the numbered car parks', async ({ page }) => {
  await page.getByRole('button', { name: 'See an example' }).click()
  const links = page.getByRole('link', { name: /Directions/ })
  const hrefs = () => links.evaluateAll((all) => all.map((a) => a.getAttribute('href')))
  const list = page.getByRole('listitem').filter({ has: links })

  // The chosen road's own dark line. "M0 0" is a line outside the view.
  await expect(map(page).locator('.leaflet-overlay-pane svg path[stroke="#0f4f7d"]:not([d="M0 0"])').first()).toBeVisible()
  await expect(map(page).locator('.map-pin')).toBeVisible()
  await expect(map(page).locator('.map-park')).toHaveCount(3)
  expect((await map(page).locator('.map-park').allInnerTexts()).map((t) => t.trim()).sort()).toEqual(['1', '2', '3'])
  await expect(list).toHaveCount(3)
  expect(await hrefs()).toEqual(
    findSafeParking(sukhumvit, data('parking')).map(
      (p) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}`,
    ),
  )

  const before = await list.allInnerTexts()
  const pinBefore = await map(page).locator('.map-pin').boundingBox()
  const size = (await map(page).boundingBox())!
  await map(page).click({ position: { x: size.width * 0.3, y: size.height * 0.25 } })
  await expect.poll(() => list.allInnerTexts()).not.toEqual(before)
  expect(await map(page).locator('.map-pin').boundingBox()).not.toEqual(pinBefore)
  await expect(map(page).locator('.map-park')).toHaveCount(3)
})

test('zooming in stays zoomed in when the pin is tapped into place', async ({ page }) => {
  await page.getByRole('button', { name: 'See an example' }).click()
  const parks = map(page).locator('.map-park')
  await expect(parks).toHaveCount(3)
  const gap = async () => {
    const [a, b] = await Promise.all([parks.nth(0).boundingBox(), parks.nth(2).boundingBox()])
    return Math.hypot(a!.x - b!.x, a!.y - b!.y)
  }
  const before = await gap()
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Zoom in' }).click()
  const size = (await map(page).boundingBox())!
  await map(page).click({ position: { x: size.width * 0.5, y: size.height * 0.45 } })
  await page.waitForTimeout(300)
  expect(await gap()).toBeGreaterThan(before * 3)
})

test('water ticked during a zoom or before the fonts arrive causes no error', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*.woff2', async (route) => {
    await new Promise((done) => setTimeout(done, 1500))
    await route.continue().catch(() => {})
  })
  await page.reload()
  await page.getByRole('button', { name: 'See an example' }).click()
  await expect(map(page)).toBeVisible()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await waterBox(page).check()
  await expectStayAway(page)
  await page.waitForTimeout(2000)
  expect(errors).toEqual([])
})

// Every road, in four parts so they can run side by side.
for (const part of [0, 1, 2, 3])
  test(`the pin and all three numbers can be seen on every road, part ${part + 1} of 4`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.getByRole('button', { name: 'See an example' }).click()
    await expect(map(page).locator('.map-park')).toHaveCount(3)
    const roads = data('roads') as { roadEn: string; districtEn: string }[]
    const hidden: string[] = []
    for (const { roadEn, districtEn } of roads.filter((_, i) => i % 4 === part)) {
      const name = `${roadEn}, ${districtEn}`
      if ((await roadBox(page).inputValue()) !== name) {
        await roadBox(page).fill(`${roadEn} ${districtEn}`)
        await page.getByRole('option', { name: `${roadEn} ${districtEn}`, exact: true }).click()
      }
      await expect(roadBox(page)).toHaveValue(name)
      const problems = await page.evaluate(async () => {
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
        const box = (el: Element) => el.getBoundingClientRect()
        const all = (selector: string) => [...document.querySelectorAll(selector)]
        const frame = box(document.querySelector('.leaflet-container')!)
        const marks = [...all('.map-pin'), ...all('.map-park')]
        const things = [...marks, ...all('.mapview-zoom, .mapview-foot > *')]
        const found = marks.length === 4 ? [] : [`${marks.length} marks`]
        marks.forEach((mark, i) => {
          const a = box(mark)
          const label = mark.textContent?.trim() || 'pin'
          if (a.left < frame.left || a.right > frame.right || a.top < frame.top || a.bottom > frame.bottom)
            found.push(`${label} is cut off`)
          things.slice(i + 1).forEach((thing) => {
            const b = box(thing)
            // Two numbers are circles, so their corners may meet.
            const round = [mark, thing].every((el) => el.classList.contains('map-park'))
            const overlap = round
              ? Math.hypot(a.left - b.left, a.top - b.top) < a.width
              : a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom
            if (overlap)
              found.push(`${label} touches ${thing.textContent?.trim() || 'pin'}`)
          })
        })
        return found
      })
      if (problems.length) hidden.push(`${name}: ${problems.join(', ')}`)
    }
    expect(hidden).toEqual([])
  })

test('a number that moved aside has a line to its real spot, and the line goes with the road', async ({ page }) => {
  const lines = map(page).locator('path[stroke="#176442"]')
  const dots = map(page).locator('path[fill="#176442"]')
  const choose = async (road: string) => {
    await roadBox(page).fill(road)
    await page.getByRole('option', { name: road, exact: true }).click()
  }
  await choose('Yaowarat Phra Nakhon') // a car park 42 m from the pin
  await carBox(page).fill('Honda City')
  await page.getByRole('option', { name: /^Honda City Sedan/ }).click()
  await expect(lines).toHaveCount(1)
  await expect(dots).toHaveCount(1)
  await choose('Sukhumvit Watthana') // nothing in the way
  await expect(lines).toHaveCount(0)
  await expect(dots).toHaveCount(0)
})

test('the zoom buttons and the keyboard keep the pin in view, even after the map was moved away', async ({ page }, { project }) => {
  await page.getByRole('button', { name: 'See an example' }).click()
  const pin = map(page).locator('.map-pin')
  await expect(pin).toBeVisible()
  await map(page).scrollIntoViewIfNeeded()
  const pinIsClear = () =>
    pin.evaluate((el) => {
      const a = el.getBoundingClientRect()
      const frame = document.querySelector('.leaflet-container')!.getBoundingClientRect()
      const covers = [...document.querySelectorAll('.mapview-zoom, .mapview-foot > *')].map((c) => c.getBoundingClientRect())
      return (
        a.left >= frame.left && a.right <= frame.right && a.top >= frame.top && a.bottom <= frame.bottom &&
        covers.every((b) => a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom)
      )
    })
  const press = async (name: string, times: number) => {
    for (let i = 0; i < times; i++) {
      await page.getByRole('button', { name }).click()
      expect(await pinIsClear(), `${name} ${i + 1}`).toBe(true)
    }
  }
  const type = async (key: string, times: number) => {
    await map(page).focus()
    for (let i = 0; i < times; i++) {
      await page.keyboard.press(key)
      expect(await pinIsClear(), `key ${key} ${i + 1}`).toBe(true)
    }
  }
  await press('Zoom in', 5)
  await press('Zoom out', 8)
  await press('Zoom in', 4)
  await type('=', 3)
  await type('-', 8)
  await type('+', 5)

  if (project.name === 'phone') return // one finger scrolls the page there
  const box = (await map(page).boundingBox())!
  const dragAway = async () => {
    for (let i = 0; i < 2; i++) {
      await page.mouse.move(box.x + 100, box.y + 60)
      await page.mouse.down()
      await page.mouse.move(box.x + 700, box.y + 300, { steps: 5 })
      await page.mouse.up()
    }
    expect(await pinIsClear()).toBe(false)
  }
  await dragAway()
  await press('Zoom in', 2)
  await dragAway()
  await type('-', 2)
})

const unlisted = async (page: Page) => {
  await roadBox(page).fill('')
  await page.getByRole('option', { name: "My road isn't listed" }).click()
  await carBox(page).fill('Honda City')
  await page.getByRole('option', { name: /^Honda City Sedan/ }).click()
  await expect(map(page)).toBeVisible()
}

test('a road that is not listed: a tap shows a level, never Safe, and water hides it', async ({ page }) => {
  await unlisted(page)
  const prompt = page.getByRole('heading', { name: "Tap the map where you're parked" })
  await expect(prompt).toBeVisible()
  // Enter puts the pin in the middle of the map, which is central Bangkok.
  await map(page).focus()
  await page.keyboard.press('Enter')
  await expect(prompt).toHaveCount(0)
  const panel = page.getByRole('region', { name: /Chance of a flood report|Flood reports near this spot|No reports for this spot/ })
  await expect(panel).toContainText(/flood reports? within about 100 m|We have no reports for this spot/)
  await expect(status(page)).not.toHaveAttribute('data-status', 'SAFE')
  await expect(page.getByRole('link', { name: 'Report a flood to the city' })).toBeVisible()
  await noThaiNoSideScroll(page)

  await waterBox(page).check()
  await expectStayAway(page)
  await expect(panel).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Report a flood to the city' })).toHaveCount(0)
})

test('without the reports file, a tap still says Not enough data and shows no panel', async ({ page }) => {
  await page.route('**/data/flood-reports.json', (route) => route.abort())
  await unlisted(page)
  await map(page).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('link', { name: /Directions/ })).toHaveCount(3)
  await expect(status(page)).toHaveAttribute('data-status', 'NOT_ENOUGH_DATA')
  await expect(page.getByRole('heading', { name: /flood report|No reports for this spot|Tap the map/i })).toHaveCount(0)
})

async function chooseChaengWatthanaCity(page: Page) {
  await roadBox(page).fill('Chaeng Watthana')
  await page.getByRole('option', { name: /Chaeng Watthana.*Lak Si/ }).click()
  await carBox(page).fill('Honda City')
  await page.getByRole('option', { name: /^Honda City Sedan/ }).click()
}

test('a copied link opens with the same answer on another page', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await chooseChaengWatthanaCity(page)
  await expect(status(page)).toHaveAttribute('data-status', 'AT_RISK')
  const why = await status(page).locator('.why').innerText()
  await page.getByRole('button', { name: 'Share' }).click()
  await expect(page.getByText('Link copied')).toBeVisible()
  await noThaiNoSideScroll(page)
  const link = await page.evaluate(() => navigator.clipboard.readText())
  expect(link).toBe(`${new URL(page.url()).origin}/#road=lak-si-chaeng-watthana&spot=street&car=honda-city-th`)

  const other = await context.newPage()
  await other.route('**/api/forecast', (route) => route.fulfill({ json: dryForecast() }))
  await other.route(/tiles\.openfreemap\.org/, (route) => route.abort())
  await other.goto(link)
  await expect(status(other)).toHaveAttribute('data-status', 'AT_RISK')
  await expect(status(other).locator('.why')).toHaveText(why)
  await expect(roadBox(other)).toHaveValue('Chaeng Watthana, Lak Si')
  await expect(carBox(other)).toHaveValue('Honda City')
  await expect(waterBox(other)).not.toBeChecked()
  await expect.poll(() => new URL(other.url()).hash).toBe('')
  await noThaiNoSideScroll(other)
})

test('the car is remembered after a reload, until it is forgotten', async ({ page }) => {
  const forget = page.getByRole('button', { name: 'Forget my car' })
  await expect(forget).toHaveCount(0)
  await chooseChaengWatthanaCity(page)
  await page.reload()
  await expect(carBox(page)).toHaveValue('Honda City')
  await expect(roadBox(page)).toHaveValue('')
  await expect(page.getByText("Could a flood reach your parked car in Bangkok? Choose your road and car.")).toBeVisible()
  await expect(forget).toBeVisible()
  await noThaiNoSideScroll(page)

  await forget.click()
  await expect(carBox(page)).toBeFocused()
  await expect(forget).toHaveCount(0)
  await page.reload()
  await expect(page.getByText("Could a flood reach your parked car in Bangkok? Choose your road and car.")).toBeVisible()
  await expect(carBox(page)).toHaveValue('')
  await expect(forget).toHaveCount(0)
})

test('high contrast mode still shows which kind of spot is chosen', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  // Browsers report the page's own colours even when the system replaces them, so ask what keeps its colours.
  const keepsColour = await page.locator('.seg input').evaluateAll((all) =>
    all.map((el) => [(el as HTMLInputElement).checked, getComputedStyle(el.nextElementSibling!).getPropertyValue('forced-color-adjust') === 'none']),
  )
  expect(keepsColour).toEqual([[true, true], [false, false], [false, false]])
})

test('at double zoom on a small phone, the answer and the choices are not cut off', async ({ page }) => {
  await page.setViewportSize({ width: 188, height: 400 })
  await page.getByRole('button', { name: 'See an example' }).click()
  const cut = () =>
    page.evaluate(() => [
      ...[...document.querySelectorAll('.say h2, .seg span, .seg')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent),
      ...(document.documentElement.scrollWidth > innerWidth ? ['the page scrolls sideways'] : []),
    ])
  await page.getByRole('checkbox', { name: 'There is an official flood warning for my area' }).check()
  await expect(page.locator('[data-status=REMOVE_NOW]')).toBeVisible()
  expect(await cut()).toEqual([])
  await page.getByRole('button', { name: 'ไทย' }).click()
  expect(await cut()).toEqual([])
})
