import { TEXT, type Lang } from '@/lib/text'

export type HeightKind = 'garage' | 'car'
export type HeightProblem = 'missing' | 'invalid' | 'too-high'
export interface HeightReading { limitCm: number | null; problem: HeightProblem | null; suggestCm: number | null }

const TOO_HIGH_CM = 100
// The most ground clearance we accept for a car. Higher is a door sill, not an underside.
export const MAX_CAR_CM = 30

// At most 1 decimal.
export const formatCm = (cm: number, lang: Lang = 'en'): string => TEXT[lang].centimetres(Math.round(cm * 10) / 10)

// Cuts to 1 decimal. Rounding up could turn 19.96 into 20.
export const cutDecimals = (value: number): number => Math.floor(value * 10) / 10

// 100 or more is probably millimetres, so we suggest a tenth of it but never use it.
export function readHeight(text: string, kind: HeightKind): HeightReading {
  const typed = text.trim().replace(/\s*(cm|ซม\.?)$/i, '')
  const problem = (problem: HeightProblem, suggestCm: number | null = null) => ({ limitCm: null, problem, suggestCm })

  if (typed === '') return problem('missing')
  // Digits only: Number() alone would also take "1e1" and "0x10".
  if (!/^(\d+\.?\d*|\.\d+)$/.test(typed)) return problem('invalid')
  const cm = cutDecimals(Number(typed))
  if (cm === 0 && kind === 'car') return problem('invalid')
  const isTooHigh = (height: number) => height >= TOO_HIGH_CM || (kind === 'car' && height > MAX_CAR_CM)
  if (isTooHigh(cm)) {
    const tenth = cutDecimals(cm / 10)
    return problem('too-high', cm >= TOO_HIGH_CM && !isTooHigh(tenth) ? tenth : null)
  }
  return { limitCm: cm, problem: null, suggestCm: null }
}

export function heightMessages({ limitCm, problem, suggestCm }: HeightReading, kind: HeightKind, text: string, lang: Lang = 'en'): string[] {
  const t = TEXT[lang].height
  const isGarage = kind === 'garage'
  if (problem === 'missing') return [isGarage ? t.garageHelp : t.carHelp]
  if (problem === 'invalid') return [t.invalid(isGarage ? 20 : 16.3)]
  if (problem === 'too-high' && !isGarage && suggestCm === null) return [t.carTooHigh]
  if (problem === 'too-high') {
    const size = parseFloat(text) === TOO_HIGH_CM ? t.oneMetre : t.overOneMetre
    const next = suggestCm === null ? t.enterCentimetres : t.didYouMean(formatCm(suggestCm, lang))
    return [`${size} ${next}`, ...(isGarage ? [t.garageTooHigh] : [])]
  }
  if (limitCm === null) return []
  const height = formatCm(limitCm, lang)
  return [isGarage ? t.garageIs(height) : t.carIs(height)]
}
