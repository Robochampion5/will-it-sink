import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The flood reports come from files with personal data. None of it may reach the public repo.
const tracked = execFileSync('git', ['ls-files', '-z', 'public', 'data', 'docs', 'README.md', 'scripts'], { encoding: 'utf-8' })
  .split('\0')
  .filter((file) => file && !/\.(png|jpe?g|webp|ico)$/i.test(file) && existsSync(file))

const patterns: [string, RegExp][] = [
  // Not part of a longer number, id or decimal, so coordinates don't count.
  ['a Thai phone number', /(?<![\w.-])(?:0\d{8,9}|(?:\+66[- ]?|0)\d{1,2}[- ]\d{3}[- ]?\d{3,4})(?![\w-]|\.\d)/g],
  ['an e-mail address', /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}/g],
  ['a Traffy ticket id', /(?<![\w-])20\d\d-[A-Z0-9]{6}(?![\w-])/g],
  ['a Traffy photo link', /storage\.googleapis\.com\/[^\s"',]*traffy/gi],
]

// Made-up values in our own tests: example.com is reserved, and a phone of all zeros after the prefix is nobody's.
const madeUp = (found: string) => /@example\.(com|org)$/.test(found) || /^0\d0{7,8}$/.test(found)

const findings = (text: string) =>
  patterns.flatMap(([what, pattern]) => [...text.matchAll(pattern)].filter(([found]) => !madeUp(found)).map(([found]) => `${what}: ${found}`))

describe('no personal data in public files', () => {
  it('would catch each kind', () => {
    const planted = ['081' + '2345678', '02-' + '123-4567', '+66 81 ' + '234 5678', 'someone@' + 'mail.co.th', '2024-' + 'AB12CD', 'https://storage.googleapis.com/' + 'traffy_public_bucket/x.jpg']
    for (const value of planted) expect(findings(`x ${value} y`), value).toHaveLength(1)
    expect(findings('13.0812345678,100.5023456789 2026-10-01 id-0812345678')).toEqual([])
  })

  it('finds none in any tracked file', () => {
    expect(tracked).toContain('README.md')
    expect(tracked.flatMap((file) => findings(readFileSync(file, 'utf-8')).map((found) => `${file}: ${found}`))).toEqual([])
  })

  const file = 'public/data/flood-reports.json'
  it.skipIf(!existsSync(file))('flood-reports.json holds only counts and codes', () => {
    const text = readFileSync(file, 'utf-8')
    const data = JSON.parse(text)
    expect(Object.keys(data).sort()).toEqual(['filled', 'firstYear', 'from', 'lat0', 'latStep', 'lon0', 'lonStep', 'squares', 'to'])
    for (const row of [...data.filled, ...data.squares]) expect(row).toMatch(/^[A-Za-z0-9_-]*$/)
    expect(text).not.toMatch(/[\u0e00-\u0e7f]|\\u0e/i)
  })
})
