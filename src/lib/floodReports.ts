import type { PlaceLevel } from '@/lib/types'

// Public flood reports near a point. The file format is described at the top of scripts/train_places.py.
// The file is fetched, never imported: the app must build and work without it.

export type ReportDepth = 'ankle' | 'shin' | 'knee' | 'waist'
export interface PlaceReports { level: PlaceLevel | null; count: number; years: number[]; depth: ReportDepth | null }
export interface FloodReports {
  from: string; to: string // first and last day of the reports used
  at(point: { lat: number; lon: number }): PlaceReports | null // null: nobody reported anything there
}
interface ReportsFile {
  lat0: number; lon0: number; latStep: number; lonStep: number
  firstYear: number; from: string; to: string
  filled: string[]; squares: string[]
}

const CODE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const LEVELS = ['lower', 'average', 'higher', null] as const
const DEPTHS = [null, 'ankle', 'shin', 'knee', 'waist'] as const
const HAS_FLOODS = 20

// NaN for a missing or unknown character.
const codeAt = (text: string, index: number): number => {
  const code = index < text.length ? CODE.indexOf(text[index]) : -1
  return code < 0 ? NaN : code
}

// The filled squares of one row: column -> where its text starts. null if the row is broken or cut off.
function readRow(filled: string, squares: string): Map<number, number> | null {
  const starts = new Map<number, number>()
  let next = 0
  for (let i = 0; i < filled.length; i++) {
    const bits = codeAt(filled, i)
    if (Number.isNaN(bits)) return null
    for (let bit = 0; bit < 6; bit++) {
      if (!((bits >> bit) & 1)) continue
      const first = codeAt(squares, next)
      const hasFloods = first >= HAS_FLOODS
      if (hasFloods) {
        const years = codeAt(squares, next + 1)
        const count = 64 * codeAt(squares, next + 2) + codeAt(squares, next + 3)
        if (!(first < 2 * HAS_FLOODS && years > 0 && count > 0)) return null
      } else if (!(first < LEVELS.length)) return null // a depth without a flood report
      starts.set(6 * i + bit, next)
      next += hasFloods ? 4 : 1
    }
  }
  return next === squares.length ? starts : null
}

const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every((text) => typeof text === 'string')

function isReportsFile(json: unknown): json is ReportsFile {
  const file = json as Partial<ReportsFile> | null | undefined
  return (
    Number.isFinite(file?.lat0) &&
    Number.isFinite(file?.lon0) &&
    Number.isFinite(file?.latStep) && file!.latStep! > 0 &&
    Number.isFinite(file?.lonStep) && file!.lonStep! > 0 &&
    Number.isInteger(file?.firstYear) &&
    typeof file?.from === 'string' &&
    typeof file.to === 'string' &&
    isTexts(file.filled) &&
    isTexts(file.squares) &&
    file.filled.length > 0 &&
    file.filled.length === file.squares.length
  )
}

// Never throws. One broken row rejects the whole file: its other rows can't be trusted either.
export function readFloodReports(json: unknown): FloodReports | null {
  if (!isReportsFile(json)) return null
  const { lat0, lon0, latStep, lonStep, firstYear, from, to, filled, squares } = json
  const rows: Map<number, number>[] = []
  for (let row = 0; row < filled.length; row++) {
    const starts = readRow(filled[row], squares[row])
    if (!starts) return null
    rows.push(starts)
  }

  return {
    from,
    to,
    at({ lat, lon }) {
      const row = Math.floor((lat - lat0) / latStep)
      const start = rows[row]?.get(Math.floor((lon - lon0) / lonStep))
      if (start === undefined) return null
      const first = codeAt(squares[row], start)
      const [bits, high, low] = first >= HAS_FLOODS ? [1, 2, 3].map((step) => codeAt(squares[row], start + step)) : [0, 0, 0]
      return {
        level: LEVELS[first % 4],
        count: 64 * high + low,
        years: [0, 1, 2, 3, 4, 5].filter((k) => (bits >> k) & 1).map((k) => firstYear + k),
        depth: DEPTHS[Math.floor(first / 4) % 5],
      }
    },
  }
}

// null: the file is missing, late or broken, so we know nothing. at() giving null means nobody reported anything there.
export async function fetchFloodReports(): Promise<FloodReports | null> {
  try {
    // About 300 KB, so a slow phone gets longer than for the forecast.
    const response = await fetch('/data/flood-reports.json', { signal: AbortSignal.timeout(20_000) })
    return response.ok ? readFloodReports(await response.json()) : null
  } catch {
    return null
  }
}
