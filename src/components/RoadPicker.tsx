'use client'

import { districtName, roadName } from '@/lib/result'
import { matchRoads } from '@/lib/search'
import type { RoadRecord } from '@/lib/types'
import { Combobox } from './Combobox'
import { useLang } from './LangContext'

export function RoadPicker({ roads, road, onSelect }: { roads: RoadRecord[]; road: RoadRecord | 'unlisted' | null; onSelect: (road: RoadRecord | 'unlisted') => void }) {
  const { lang, t } = useLang()
  return (
    <Combobox
      label={t.ask.road}
      placeholder={t.ask.roadHint}
      unlistedLabel={t.ask.roadUnlisted}
      selected={road}
      match={(text) => matchRoads(roads, text)}
      text={(r) => t.ask.chosenRoad(roadName(r, lang), districtName(r, lang))}
      optionKey={(r) => r.id}
      row={(r) => (
        <>
          <b>{roadName(r, lang)}</b> <span>{districtName(r, lang)}</span>
        </>
      )}
      onSelect={onSelect}
    />
  )
}
