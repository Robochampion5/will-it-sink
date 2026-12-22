import { isInBangkok, loadRoads } from '@/lib/data'
import type { RoadRecord } from '@/lib/types'
import linesJson from '../../public/data/road-lines.json'

// Kept apart from data.ts so that only the map loads this file.

export type RoadLines = Record<string, [number, number][][]> // road id -> lines of [lat, lon]

const isPoint = (point: unknown) => Array.isArray(point) && point.length === 2 && isInBangkok(point[0], point[1])

export function checkRoadLines(value: unknown, roads: RoadRecord[]): RoadLines {
  if (typeof value !== 'object' || value === null) throw new Error('road-lines.json: expected lines for each road')
  const ids = new Set(roads.map((road) => road.id))
  for (const [id, lines] of Object.entries(value)) {
    if (!ids.has(id)) throw new Error(`road-lines.json: "${id}" is not one of our roads`)
    if (!Array.isArray(lines) || !lines.every((line) => Array.isArray(line) && line.length >= 2 && line.every(isPoint)))
      throw new Error(`road-lines.json: "${id}" needs lines of 2 or more points in Bangkok`)
  }
  return value as RoadLines
}

export const loadRoadLines = (): RoadLines => checkRoadLines(linesJson, loadRoads())
