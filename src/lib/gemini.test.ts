import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST as describeSpot } from '@/app/api/describe/route'
import { POST as readWarning } from '@/app/api/warning/route'
import { aiIsOn, mayAsk } from '@/lib/gemini'

const KEY = 'made-up-key-for-tests'
const TEXT = 'เตือนน้ำท่วมทั่วกรุงเทพฯ วันนี้'
const WARNING = { talksToAi: false, isFloodWarning: true, wholeCity: true, districts: [], startDate: null, endDate: null, quote: TEXT, summary: 'Floods.' }
const gemini = vi.fn<typeof fetch>()
let visitor = 0

const says = (reply: unknown) => () =>
  Promise.resolve(Response.json({ candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: typeof reply === 'string' ? reply : JSON.stringify(reply) }] } }] }))
const ask = (route: (request: Request) => Promise<Response>, body: unknown, from = `v${++visitor}`) =>
  route(new Request('http://x/', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `${from}, 10.0.0.1` }, body: typeof body === 'string' ? body : JSON.stringify(body) }))

beforeEach(() => {
  vi.stubEnv('GEMINI_API_KEY', KEY)
  vi.stubEnv('VERCEL', '')
  vi.stubGlobal('fetch', gemini)
  gemini.mockReset().mockImplementation(says(WARNING))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the two routes', () => {
  it('sends the key only in a header, the message only as the message, and logs nothing', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) => vi.spyOn(console, name))
    const response = await ask(readWarning, { text: TEXT, lang: 'en' })
    const [url, init] = gemini.mock.calls[0]
    expect(String(url)).not.toContain(KEY)
    expect(new Headers(init!.headers).get('x-goog-api-key')).toBe(KEY)
    const sent = JSON.parse(String(init!.body))
    expect(sent.contents).toEqual([{ role: 'user', parts: [{ text: TEXT }] }])
    expect(JSON.stringify(sent.systemInstruction)).not.toContain(TEXT)
    const text = await response.text()
    expect(JSON.parse(text)).toMatchObject({ wholeCity: true, summary: 'Floods.' })
    expect(text).not.toContain(KEY)
    expect(response.headers.get('cache-control')).toBe('no-store')
    for (const log of logs) expect(log).not.toHaveBeenCalled()
  })
  it('sends a picture as a JPEG, and refuses anything else', async () => {
    await ask(readWarning, { jpeg: '/9j/AAAA', lang: 'th' })
    expect(JSON.parse(String(gemini.mock.calls[0][1]!.body)).contents[0].parts).toEqual([{ inlineData: { mimeType: 'image/jpeg', data: '/9j/AAAA' } }])
    for (const jpeg of ['iVBORw0KGgo=', '/9j/<svg>', `/9j/${'A'.repeat(4_000_000)}`]) expect((await ask(readWarning, { jpeg })).status).toBe(400)
    expect(gemini).toHaveBeenCalledTimes(1)
  })
  it('refuses bad requests without asking Gemini', async () => {
    for (const body of ['{', 'null', '[]', {}, { text: ' ' }, { text: 5 }, { text: 'x'.repeat(5001) }]) expect((await ask(readWarning, body)).status).toBe(400)
    expect((await ask(describeSpot, { text: 'x'.repeat(501) })).status).toBe(400)
    expect(gemini).not.toHaveBeenCalled()
  })
  it('gives an error for a broken, refused or failed reply', async () => {
    const bad = [says('not json'), says({}), () => Promise.resolve(Response.json({ candidates: [] })), () => Promise.resolve(new Response('used up', { status: 429 })), () => Promise.reject(new Error('timeout'))]
    for (const answer of bad) {
      gemini.mockImplementation(answer)
      for (const route of [readWarning, describeSpot]) expect((await ask(route, { text: TEXT })).status).toBe(502)
    }
  })
  it('refuses a request another website could send', async () => {
    const request = new Request('http://x/', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ text: TEXT }) })
    expect((await readWarning(request)).status).toBe(415)
    expect(gemini).not.toHaveBeenCalled()
  })
  it('reads a description', async () => {
    gemini.mockImplementation(says({ road: 'Asok', spot: 'basement', car: 'Honda City', entranceCm: 20, waterPresent: null }))
    expect(await (await ask(describeSpot, { text: 'Honda City, basement near Asok, 20 cm' })).json()).toEqual({ road: 'Asok', spot: 'basement', car: 'Honda City', entranceCm: 20, waterPresent: false })
  })
  it('is off without a key', async () => {
    vi.stubEnv('GEMINI_API_KEY', '')
    expect(aiIsOn()).toBe(false)
    expect((await ask(readWarning, { text: TEXT })).status).toBe(503)
    expect(gemini).not.toHaveBeenCalled()
  })
  it('stops one visitor after 10 questions on either route, not the others', async () => {
    for (let i = 0; i < 10; i++) expect((await ask(readWarning, { text: TEXT }, 'busy')).status).toBe(200)
    for (const route of [readWarning, describeSpot]) expect((await ask(route, { text: TEXT }, 'busy')).status).toBe(429)
    expect((await ask(readWarning, { text: TEXT }, 'other')).status).toBe(200)
  })
})

it('lets a visitor ask again after 10 minutes', () => {
  const request = new Request('http://x/', { headers: { 'x-forwarded-for': 'later' } })
  for (let i = 0; i < 10; i++) expect(mayAsk(request, 1000)).toBe(true)
  expect(mayAsk(request, 1000 + 599_999)).toBe(false)
  expect(mayAsk(request, 1000 + 600_000)).toBe(true)
})

it('only gemini.ts uses the key, and no browser file imports it', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((file) => /\.tsx?$/.test(file) && !file.includes('.test.'))
  const having = (pattern: RegExp) => files.filter((file) => pattern.test(readFileSync(`src/${file}`, 'utf8'))).sort()
  expect(having(/GEMINI_API_KEY/)).toEqual(['lib/gemini.ts'])
  expect(having(/lib\/gemini'|lib\/gemini"/)).toEqual(['app/api/describe/route.ts', 'app/api/warning/route.ts', 'app/page.tsx'])
})
