import { describe, expect, it } from 'vitest'
import { TEXT } from '@/lib/text'
import { stripAllowed } from '../../tests/latin'

const THAI_LETTER = /[\u0e01-\u0e3a\u0e40-\u0e4e]/
const THAI_DIGIT = /[\u0e50-\u0e59]/

// Arguments for functions that need a particular shape, by path such as "panels.years". Each row is one call.
// Every other function is called with numbers.
const SAMPLES: Record<string, unknown[][]> = {}
const GENERIC: unknown[][] = [[41, 53, 67, 79, 83, 89], [2, 3, 4, 5, 6, 7]]

// The two language switch labels are written in their own language on both screens.
const SWITCH_LABELS = ['ไทย', 'English']

type Leaf = { path: string; en: string; th: string }
const leaves: Leaf[] = []
const problems: string[] = []
const kind = (value: unknown) => (Array.isArray(value) ? `array of ${value.length}` : typeof value)

function walk(en: unknown, th: unknown, path: string) {
  if (kind(en) !== kind(th)) return void problems.push(`${path}: en is ${kind(en)}, th is ${kind(th)}`)
  if (typeof en === 'string') return void leaves.push({ path, en, th: th as string })
  if (typeof en === 'function') {
    for (const args of SAMPLES[path] ?? GENERIC) {
      try {
        const [a, b] = [en, th as typeof en].map((fn) => (fn as (...all: unknown[]) => unknown)(...args))
        if (typeof a !== 'string' || typeof b !== 'string' || /undefined|\[object|NaN/.test(a + b)) throw new Error('not a sentence')
        leaves.push({ path: `${path}(${args[0]})`, en: a, th: b })
      } catch (error) {
        problems.push(`${path}: add SAMPLES['${path}'] with arguments this function can take (${(error as Error).message})`)
      }
    }
    return
  }
  if (!en || typeof en !== 'object') return void problems.push(`${path}: not a string, function, array or group`)
  const [a, b] = [Object.keys(en), Object.keys(th as object)]
  for (const key of new Set([...a, ...b])) {
    const next = path ? `${path}.${key}` : key
    if (!a.includes(key) || !b.includes(key)) problems.push(`${next}: only in ${a.includes(key) ? 'en' : 'th'}`)
    else walk((en as Record<string, unknown>)[key], (th as Record<string, unknown>)[key], next)
  }
}
walk(TEXT.en, TEXT.th, '')

const numbers = (text: string) => [...new Set(text.replace(/(\d),(?=\d{3})/g, '$1').match(/\d+(\.\d+)?/g) ?? [])].sort()
const bad = (test: (leaf: Leaf) => boolean) => leaves.filter(test).map((l) => `${l.path}: ${JSON.stringify(l.en)} / ${JSON.stringify(l.th)}`)

describe('TEXT.en and TEXT.th', () => {
  it('have the same entries of the same kind', () => {
    expect(problems).toEqual([])
    expect(leaves.length).toBeGreaterThan(60)
  })
  it('have nothing empty', () => expect(bad((l) => !l.en.trim() || !l.th.trim())).toEqual([]))
  it('say the same numbers', () => expect(bad((l) => numbers(l.en).join() !== numbers(l.th).join())).toEqual([]))
  it('have Thai letters in every Thai entry that has words', () =>
    expect(bad((l) => !THAI_LETTER.test(l.th) && !SWITCH_LABELS.includes(l.th) && /[A-Za-z]{2}/.test(stripAllowed(l.th)))).toEqual([]))
  it('leave no English words or units in Thai', () =>
    expect(bad((l) => !SWITCH_LABELS.includes(l.th) && /[A-Za-z]{2}|\bm\b/.test(stripAllowed(l.th)))).toEqual([]))
  it('give a Thai sentence for every English sentence', () =>
    expect(bad((l) => /[A-Za-z]{2,} [A-Za-z]{2,}/.test(stripAllowed(l.en)) && !THAI_LETTER.test(l.th))).toEqual([]))
  it('have no Thai letters in English', () => expect(bad((l) => !SWITCH_LABELS.includes(l.en) && THAI_LETTER.test(l.en))).toEqual([]))
  it('use normal digits and the same years, not Buddhist ones', () =>
    expect(bad((l) => THAI_DIGIT.test(l.th) || /(?<!\d)25\d\d(?!\d)/.test(l.th))).toEqual([]))
})

// The safety sentences must be orders, not suggestions. Each must stay one whole entry, so it can be found by its English.
const DO_NOT = /ห้าม|อย่า/
const NOW = /ทันที|เดี๋ยวนี้|ตอนนี้/
const MOVE = /ย้าย|เลื่อน|ขับ.*ออก|นำรถ.*ออก|เอารถ.*ออก/
const SOFT = /ควร|อาจ|ถ้าเป็นไปได้|ถ้าสะดวก|หากสะดวก|แนะนำ|ลอง/
const STRONG: [string, RegExp[]][] = [
  ['Stay away', [/ห้าม|อย่า|ให้ห่าง|ออกห่าง/]],
  ['Water is already there. Do not go to your car.', [/น้ำ/, DO_NOT, /รถ/]],
  ['Remove now', [MOVE, /ทันที|เดี๋ยวนี้/]],
  ['If the road is still dry, move your car now.', [/แห้ง/, MOVE, NOW]],
  ['Leave the car where it is', [/รถ/, DO_NOT]],
  ['Based on past floods. This is not a guarantee. Follow official warnings first.', [/ไม่.*(รับประกัน|การันตี)/, /เตือน|ประกาศ/, /ก่อน|เป็นหลัก/]],
]

describe('safety sentences in Thai', () => {
  it.each(STRONG)('%s', (english, needed) => {
    const found = leaves.filter((l) => l.en === english)
    expect(found.length, `no TEXT.en entry is exactly ${JSON.stringify(english)}`).toBeGreaterThan(0)
    for (const { th, path } of found) {
      for (const word of needed) expect(th, path).toMatch(word)
      expect(th, `${path} is too soft`).not.toMatch(SOFT)
    }
  })
})
