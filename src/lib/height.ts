export type HeightKind = 'garage' | 'car'
export type HeightProblem = 'missing' | 'invalid' | 'too-high'
export interface HeightReading { limitCm: number | null; problem: HeightProblem | null; suggestCm: number | null }

const TOO_HIGH_CM = 100
// The most ground clearance we accept for a car. Higher is a door sill, not an underside.
export const MAX_CAR_CM = 30

const copy = {
  garage: {
    name: 'Your garage entrance',
    missing: "Measure from the road to the top of the hump or barrier. If it's flat, enter 0.",
    example: 20,
  },
  car: { name: 'Underside of your car', missing: 'Your handbook calls it ground clearance.', example: 16.3 },
}

// At most 1 decimal.
export const formatCm = (cm: number): string => `${Math.round(cm * 10) / 10} cm`

// Cuts to 1 decimal. Rounding up could turn 19.96 into 20.
export const cutDecimals = (value: number): number => Math.floor(value * 10) / 10

// 100 or more is probably millimetres, so we suggest a tenth of it but never use it.
export function readHeight(text: string, kind: HeightKind): HeightReading {
  const typed = text.trim().replace(/\s*cm$/i, '')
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

export function heightMessages({ limitCm, problem, suggestCm }: HeightReading, kind: HeightKind, text: string): string[] {
  const { name, missing, example } = copy[kind]
  if (problem === 'missing') return [missing]
  if (problem === 'invalid') return [`Enter a number in centimetres, such as ${example}.`]
  if (problem === 'too-high' && kind === 'car' && suggestCm === null)
    return ["That's higher than the cars we know. Measure from the road to the lowest part under the car, not the door."]
  if (problem === 'too-high') {
    const size = parseFloat(text) === TOO_HIGH_CM ? "That's 1 metre." : "That's over 1 metre."
    const next = suggestCm === null ? 'Enter the height in centimetres.' : `Did you mean ${formatCm(suggestCm)}?`
    return [`${size} ${next}`, ...(kind === 'garage' ? ["We can't check entrances of 1 metre or higher."] : [])]
  }
  return limitCm === null ? [] : [`${name}: ${formatCm(limitCm)}`]
}
