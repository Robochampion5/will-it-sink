// Scores both Gemini features on messages written before any tuning. Every answer is saved at once and never asked
// again, so a run that hits the free limit carries on where it stopped, and the final test counts only once.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { loadCars, loadRoads } from '@/lib/data'
import { fillSpot, readDescribeReply } from '@/lib/describe'
import { askGemini } from '@/lib/gemini'
import { SPOT_SHAPE, spotPrompt, WARNING_SHAPE, warningPrompt } from '@/lib/prompts'
import { judgeWarning, readWarningReply } from '@/lib/warning'

interface WarningItem { id: string; kind: string; today: string; district: string; text: string; screen?: string; expect: string[]; tune: boolean }
interface SpotItem { id: string; text: string; tune: boolean; expect: { road: string | null; spot: string | null; car: string | null; cm: number | null; water: boolean } }
interface Saved { id: string; kind: string; right: boolean; wrongOffer: boolean; got: unknown; expect: unknown }

const SET = process.env.SET === 'final' ? 'final' : 'tune'
const FOLDER = 'work/ai-test' // private: the real warnings are other people's text
const PAUSE_MS = 6_000
if (existsSync('.env.local')) process.loadEnvFile('.env.local')

const load = <T>(file: string): T[] => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).items : [])
const mine = <T extends { tune: boolean }>(items: T[]) => items.filter((item) => item.tune === (SET === 'tune'))
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

it(`scores the ${SET} set`, async () => {
  expect(process.env.GEMINI_API_KEY, 'needs GEMINI_API_KEY in .env.local').toBeTruthy()
  const file = `${FOLDER}/results-${SET}.json`
  const saved: Saved[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
  const ask = async (question: Parameters<typeof askGemini>[0]) => {
    for (const pause of [PAUSE_MS, 30_000, 65_000, 65_000]) {
      await wait(pause)
      const reply = await askGemini(question)
      if (reply !== null) return reply
    }
    throw new Error('No answer from Gemini, maybe the free limit. Run this again later: it carries on from here.')
  }
  const keep = (result: Saved) => {
    saved.push(result)
    writeFileSync(file, JSON.stringify(saved, null, 1))
  }
  const isNew = ({ id }: { id: string }) => !saved.some((result) => result.id === id)

  const warnings = [...load<WarningItem>('tests/fixtures/ai/warnings.json'), ...load<WarningItem>(`${FOLDER}/real-warnings.json`)]
  for (const item of mine(warnings).filter(isNew)) {
    const jpeg = item.screen ? readFileSync(`${FOLDER}/screens/${item.id}.jpg`).toString('base64') : null
    const text = jpeg ? null : item.text
    const reply = await ask({ instructions: warningPrompt(item.today, 'en'), shape: WARNING_SHAPE, text, jpeg })
    const read = readWarningReply(reply, text)
    const got = read ? judgeWarning(read, { today: item.today, district: item.district, inArea: null, isNow: false }) : 'refused'
    const right = item.expect.includes(got)
    // The two questions also lead to an offer.
    keep({ id: item.id, kind: item.kind, right, wrongOffer: !right && ['fits', 'askDate', 'askDistrict'].includes(got), got: right ? got : { got, reply }, expect: item.expect })
  }

  const roads = loadRoads()
  const cars = loadCars()
  const names = cars.filter((car) => car.market === 'TH').map((car) => `${car.make} ${car.model}`)
  for (const item of mine(load<SpotItem>('tests/fixtures/ai/descriptions.json')).filter(isNew)) {
    const reply = await ask({ instructions: spotPrompt(names), shape: SPOT_SHAPE, text: item.text, jpeg: null })
    const read = readDescribeReply(reply, item.text)
    const filled = read && fillSpot(read, item.text, roads, cars)
    const { road, spot, car, cm, water } = item.expect
    const found = filled && (filled.spot.road && filled.spot.road !== 'unlisted' ? [filled.spot.road] : filled.roads)
    const wrong = !read || !filled || !found ? ['refused'] : [
      (road ? found.length > 0 && found.every((r) => r.roadEn === road) : !found.length) ? '' : 'road',
      read.spot === spot ? '' : 'spot',
      (filled.spot.car === null || filled.spot.car === 'unlisted' ? null : filled.spot.car.id) === car ? '' : 'car',
      read.entranceCm === cm ? '' : 'height',
      read.waterPresent === water ? '' : 'water',
    ].filter(Boolean)
    keep({ id: item.id, kind: 'describe', right: !wrong.length, wrongOffer: false, got: wrong.length ? { wrong, reply } : 'all right', expect: item.expect })
  }

  const kinds = [...new Set(saved.map((result) => result.kind))]
  console.table(kinds.map((kind) => {
    const all = saved.filter((result) => result.kind === kind)
    return { kind, right: all.filter((r) => r.right).length, of: all.length, wronglyOffered: all.filter((r) => r.wrongOffer).length }
  }))
  console.log(JSON.stringify(saved.filter((result) => !result.right), null, 1))
})
