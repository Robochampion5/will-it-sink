// What may stay in Latin letters on a Thai screen: brand names, car names, and car park names the data only has in English.
import { readFileSync } from 'node:fs'

type CarName = { make: string; model: string }
type Park = { name: string | null; nameEn: string | null; nearRoadEn: string | null; nearRoadTh?: string | null }
const data = <T>(file: string): T[] => JSON.parse(readFileSync(`public/data/${file}.json`, 'utf8'))
const THAI = /[\u0e00-\u0e7f]/

const BRANDS = [
  'Will It Sink?', 'Data from OpenStreetMap', 'OpenStreetMap', 'OpenFreeMap', 'OpenMapTiles', 'ThaiFloodRisk.com',
  'Open-Meteo', 'Traffy Fondue', 'CC BY 4.0', 'Google Maps', 'Gemini', 'Google', 'AI', 'SUV', 'MPV',
]

const cars = data<CarName>('cars').flatMap(({ make, model }) => {
  const full = `${make} ${model}`
  return [full, full.replace(/\s*\([^)]*\)/g, ''), make]
})
const parks = data<Park>('parking').flatMap((p) => [
  p.name && THAI.test(p.name) ? p.name : p.nameEn,
  p.nearRoadTh ? p.nearRoadTh : p.nearRoadEn,
])
// Longest first, so a short name can't break up a longer one.
const ALLOWED = [...new Set([...BRANDS, ...cars, ...parks.filter((name): name is string => !!name && /[A-Za-z]/.test(name))])]
  .sort((a, b) => b.length - a.length)

export const stripAllowed = (text: string): string => ALLOWED.reduce((left, name) => left.split(name).join(' '), text)
