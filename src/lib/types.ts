export type ParkingType = 'street' | 'basement' | 'upper'
export type Outlook = 'LOW' | 'WATCH' | 'HIGH' | 'UNKNOWN'
export type Status = 'SAFE' | 'AT_RISK' | 'REMOVE_NOW' | 'STAY_AWAY' | 'NOT_ENOUGH_DATA'
// A place's chance of a public flood report, against the average place in Bangkok
export type PlaceLevel = 'lower' | 'average' | 'higher'
export interface Hotspot { nameTh: string; floodDays: number; worstCm: number }
export interface RoadRecord {
  id: string            // "bangkok-lak-si|แจ้งวัฒนะ"
  roadTh: string        // shown on the Thai screen only, through roadName()
  roadEn: string
  searchNames: string[] // other names to find it by, some in Thai. Never shown
  districtSlug: string; districtEn: string; districtTh: string
  floodDays: number; worstCm: number; medianCm: number;
  planWorstCm: number   // worst depth to plan for: with under 5 flood days, the worst on this road in any district
  lastFlood: string // YYYY-MM-DD
  floods: { date: string; depthCm: number }[] // deepest per flood day, by date; length === floodDays
  lat: number; lon: number; precision: 'road' | 'district'
  hotspots: Hotspot[]   // top 5. Thai names, so never shown
}
export interface Car {
  id: string; make: string; model: string; market: 'TH' | 'IN'
  body: 'sedan' | 'hatchback' | 'suv' | 'mpv' | 'pickup'; fuel: 'petrol' | 'diesel' | 'hybrid' | 'electric' | null
  clearanceMm: number; wadingMm: number | null; note: string | null
  sourceUrl: string; sourceType: 'official' | 'spec-site' | 'dealer' | 'review'; checkedOn: string
}
export interface ParkingPlace { id: string; name: string | null /* as on the map. Shown on the Thai screen, if it is in Thai */; nameEn: string | null; nearRoadEn: string | null; nearRoadTh?: string | null; lat: number; lon: number; multistorey: boolean; metresFromFloodRoad: number | null }
export interface AssessInput { parking: ParkingType; limitCm: number | null; road: Pick<RoadRecord, 'floodDays' | 'planWorstCm'> | null; outlook: Outlook; waterPresent: boolean; placeLevel?: PlaceLevel | null; cityWorstCm?: number /* deepest flood on any road we have */ }
export interface Assessment { status: Status; planForCm: number | null; marginCm: 10 | 15 | null }
