import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { stripAllowed } from '../latin'

const sukhumvit = JSON.parse(readFileSync('public/data/roads.json', 'utf8')).find((r: { id: string }) => r.id === 'bangkok-watthana|สุขุมวิท')

test.beforeEach(async ({ page }) => {
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: new Date(Date.now() + 7 * 3_600_000 + i * 86_400_000).toISOString().slice(0, 10),
    rainMm: 0,
  }))
  await page.route('**/api/forecast', (route) => route.fulfill({ json: { rainMm: 0, days, fetchedAt: new Date().toISOString() } }))
  await page.route(/tiles\.openfreemap\.org/, (route) => route.abort())
  await page.goto('/')
  await page.getByRole('button', { name: 'ไทย' }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'th')
})

async function thaiFits(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  const clipped = await page.evaluate(() =>
    [...document.body.querySelectorAll<HTMLElement>('*')]
      // Elements with words of their own. Screen reader text and inline boxes have no width to clip.
      .filter((el) => !el.closest('.sr-only, svg') && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()))
      .filter((el) => el.clientWidth > 1 && el.scrollWidth > el.clientWidth)
      .map((el) => `${el.tagName} ${el.textContent!.trim()}`),
  )
  expect(clipped).toEqual([])
  const main = await page.locator('main').innerText()
  expect(main).toMatch(/[\u0e00-\u0e7f]/)
  expect(stripAllowed(main).match(/[A-Za-z]{2,}( +[A-Za-z]{2,})+/g)).toBeNull()
  const labels = await page.locator('main [aria-label]').evaluateAll((all) => all.map((el) => el.getAttribute('aria-label')!))
  expect(labels.filter((text) => /[A-Za-z]{2,} +[A-Za-z]{2,}/.test(stripAllowed(text)))).toEqual([])
}

const status = (page: Page) => page.locator('[data-status]')

test('Thai: first screen, example, then stay away', async ({ page }) => {
  await expect(page.locator('.leaflet-container')).toBeVisible()
  await thaiFits(page)

  await page.locator('.start button').click()
  await expect(status(page)).toHaveAttribute('data-status', 'AT_RISK')
  await expect(page.locator('a[href*="google.com/maps"]')).toHaveCount(3)
  await expect(page.getByRole('combobox').first()).toHaveValue(new RegExp(`${sukhumvit.roadTh}.*${sukhumvit.districtTh}`))
  await thaiFits(page)

  await page.locator('.say input[type=checkbox]').check()
  await expect(status(page)).toHaveAttribute('data-status', 'STAY_AWAY')
  await expect(page.locator('.leaflet-container')).toHaveCount(0)
  await expect(page.locator('.share')).toHaveCount(0)
  await expect(page.locator('a[href*="google.com/maps"]')).toHaveCount(0)
  await thaiFits(page)
})

test('Thai: a road that is not listed, then a tap on the map', async ({ page }) => {
  await page.getByRole('combobox').first().click()
  await page.getByRole('option').last().click()
  await page.getByRole('combobox').nth(1).fill('Honda City')
  await page.getByRole('option', { name: /^Honda City Sedan|^Honda City / }).first().click()
  await expect(page.locator('.leaflet-container')).toBeVisible()
  await thaiFits(page)
  await page.locator('.leaflet-container').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.place h2')).toBeVisible()
  await expect(status(page)).not.toHaveAttribute('data-status', 'SAFE')
  await thaiFits(page)
})

test('changing the language keeps the date list open, the share note and the map, in new words', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.locator('.start button').click()
  const label = page.locator('.mapview-label', { hasText: sukhumvit.roadTh })
  await expect(label.first()).toBeVisible()
  await page.locator('details summary, .history button').first().click()
  await expect(page.locator('.history li, .history tr').first()).toBeVisible()
  await page.getByRole('button', { name: 'แชร์' }).click()
  await expect(page.locator('.share [aria-live], .share .by-hand').filter({ hasText: /\S/ }).first()).toBeVisible()

  await page.getByRole('button', { name: 'English' }).click()
  await expect(label).toHaveCount(0)
  await expect(page.locator('.mapview-label', { hasText: 'Sukhumvit' }).first()).toBeVisible()
  await expect(page.locator('.history li, .history tr').first()).toBeVisible()
  await expect(page.locator('.share [aria-live], .share .by-hand').filter({ hasText: /\S/ }).first()).toBeVisible()
})

test('Thai is kept after a reload, and English comes back', async ({ page }) => {
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'th')
  await expect(page.getByRole('button', { name: 'ไทย' })).toHaveAttribute('aria-pressed', 'true')
  await thaiFits(page)
  const thaiLabels = page.locator('.mapview-label', { hasText: /[\u0e00-\u0e7f]/ })
  await expect(thaiLabels.first()).toBeVisible()
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(thaiLabels).toHaveCount(0)
  await expect(page.locator('.mapview-label').first()).toBeVisible()
  await expect(page.getByText("Could a flood reach your parked car in Bangkok? Choose your road and car.")).toBeVisible()
})
