import { quietly } from '@/lib/rememberCar'
import type { Lang } from '@/lib/text'

const KEY = 'will-it-sink-lang'

export const rememberLang = (lang: Lang): void => void quietly(() => localStorage.setItem(KEY, lang))

// English for anything but a stored 'th'.
export const rememberedLang = (): Lang => (quietly(() => localStorage.getItem(KEY)) === 'th' ? 'th' : 'en')
