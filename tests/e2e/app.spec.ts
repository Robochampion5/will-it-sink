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
  expect(await page.evaluate(() => document.body.innerText)).not.toMatch(THAI)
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
  await expect(page.getByText("Choose your road and car to see if it's safe")).toBeVisible()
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
