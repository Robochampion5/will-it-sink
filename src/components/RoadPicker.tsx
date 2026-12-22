'use client'

import { matchRoads } from '@/lib/search'
import type { RoadRecord } from '@/lib/types'
import { Combobox } from './Combobox'

export function RoadPicker({ roads, road, onSelect }: { roads: RoadRecord[]; road: RoadRecord | 'unlisted' | null; onSelect: (road: RoadRecord | 'unlisted') => void }) {
  return (
    <Combobox
      label="Where is it parked?"
      placeholder="Choose your road"
      unlistedLabel="My road isn't listed"
      selected={road}
      match={(text) => matchRoads(roads, text)}
      text={(r) => `${r.roadEn}, ${r.districtEn}`}
      optionKey={(r) => r.id}
      row={(r) => (
        <>
          <b>{r.roadEn}</b> <span>{r.districtEn}</span>
        </>
      )}
      onSelect={onSelect}
    />
  )
}
