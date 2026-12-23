import { expect, test, type Page } from '@playwright/test'

// Gemini's replies are made up here. The build uses a made-up key too, so these tests never ask Google.
const today = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10)
const warning = () => ({ isFloodWarning: true, wholeCity: true, districts: [], startDate: today(), endDate: today(), summary: 'Heavy rain may flood low roads.' })
const status = (page: Page) => page.locator('[data-status]')
const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)

test.beforeEach(async ({ page }) => {
  await page.route('**/api/forecast', (route) =>
    route.fulfill({ json: { rainMm: 0, days: Array.from({ length: 7 }, () => ({ date: today(), rainMm: 0 })), fetchedAt: new Date().toISOString() } }))
  await page.route(/tiles\.openfreemap\.org/, (route) => route.abort())
  await page.goto('/')
})

test('the sample warning, with the keyboard only', async ({ page }) => {
  await page.route('**/api/warning', (route) => route.fulfill({ json: warning() }))
  await page.getByRole('button', { name: 'See an example' }).click()
  const press = async (name: string) => {
    await page.getByRole('button', { name }).focus()
    await page.keyboard.press('Enter')
  }
  await press('Have a flood warning? Paste it or add a screenshot.')
  await press('Try a sample')
  await noSideScroll(page)
  await press('Read the warning')
  await expect(page.getByText('Use this warning?')).toBeVisible()
  await expect(status(page)).toHaveAttribute('data-status', 'AT_RISK')
  await press('Yes')
  await expect(status(page)).toHaveAttribute('data-status', 'REMOVE_NOW')
  await expect(page.getByText('Sample, not a real warning')).toBeVisible()
  await noSideScroll(page)
})

test('a big screenshot is made smaller and sent as a new JPEG', async ({ page }) => {
  let jpeg = ''
  await page.route('**/api/warning', (route) => {
    jpeg = route.request().postDataJSON().jpeg
    return route.fulfill({ json: warning() })
  })
  await page.getByRole('button', { name: 'See an example' }).click()
  await page.getByRole('button', { name: /Have a flood warning/ }).click()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1000
    canvas.height = 3200
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await page.getByLabel('Add a screenshot').setInputFiles({ name: 'line.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByRole('button', { name: 'Read the warning' }).click()
  await expect(page.getByText('Use this warning?')).toBeVisible()
  const size = await page.evaluate(async (data) => {
    const picture = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob())
    // The see-through picture must arrive white, not black.
    const canvas = document.createElement('canvas')
    canvas.getContext('2d')!.drawImage(picture, 0, 0)
    return [picture.width, picture.height, canvas.getContext('2d')!.getImageData(5, 5, 1, 1).data[0]]
  }, jpeg)
  expect(size).toEqual([500, 1600, 255])
})

test('describe it, in English and Thai', async ({ page }) => {
  await page.route('**/api/describe', (route) =>
    route.fulfill({ json: { road: 'Chaeng Watthana', car: 'Honda City', spot: 'basement', entranceCm: 20, waterPresent: false } }))
  await page.getByRole('button', { name: 'Or describe it' }).click()
  await page.getByLabel('Describe where your car is').fill('Honda City, basement, Chaeng Watthana, Lak Si, ramp 20 cm')
  await page.getByRole('button', { name: 'Fill in the form' }).click()
  await expect(page.getByText('Is your car in a basement with an entrance 20 cm high?')).toBeVisible()
  await expect(status(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Yes', exact: true }).click()
  await expect(status(page)).toHaveAttribute('data-status', 'AT_RISK')
  await page.getByRole('button', { name: 'ไทย' }).click()
  await expect(page.getByText('เรากรอกข้อมูลที่พบให้แล้ว')).toBeVisible()
  await expect(status(page)).toHaveAttribute('data-status', 'AT_RISK')
  await noSideScroll(page)
})
