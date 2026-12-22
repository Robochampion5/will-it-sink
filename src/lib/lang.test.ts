// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rememberedLang, rememberLang } from '@/lib/lang'
import '../../tests/jsdomStorage'

const KEY = 'will-it-sink-lang'

beforeEach(() => localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

const broken = () => {
  throw new DOMException('storage is off', 'SecurityError')
}

describe('the remembered language', () => {
  it('is English when nothing is stored', () => expect(rememberedLang()).toBe('en'))
  it.each(['th', 'en'] as const)('keeps %s under its own key and nothing else', (lang) => {
    rememberLang(lang)
    expect(localStorage.getItem(KEY)).toBe(lang)
    expect(localStorage.length).toBe(1)
    expect(rememberedLang()).toBe(lang)
  })
  it('replaces the earlier choice', () => {
    rememberLang('th')
    rememberLang('en')
    expect(rememberedLang()).toBe('en')
  })
  it.each(['', 'TH', 'th ', 'thai', 'fr', '"th"', 'null', '{"lang":"th"}', '__proto__'])('reads junk %j as English', (junk) => {
    localStorage.setItem(KEY, junk)
    expect(rememberedLang()).toBe('en')
  })
  it('is English, with no error, when storage throws', () => {
    vi.stubGlobal('localStorage', { getItem: broken, setItem: broken, removeItem: broken })
    expect(() => rememberLang('th')).not.toThrow()
    expect(rememberedLang()).toBe('en')
  })
  it('is English, with no error, when even reaching storage throws', () => {
    const real = Object.getOwnPropertyDescriptor(window, 'localStorage')!
    Object.defineProperty(window, 'localStorage', { configurable: true, get: broken })
    try {
      expect(() => rememberLang('th')).not.toThrow()
      expect(rememberedLang()).toBe('en')
    } finally {
      Object.defineProperty(window, 'localStorage', real)
    }
  })
})
