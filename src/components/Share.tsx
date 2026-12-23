'use client'

import { useState } from 'react'
import type { Spot } from '@/lib/result'
import { shareHash, type Pin } from '@/lib/share'
import { SITE_NAME } from '@/lib/site'
import { useLang } from './LangContext'

// `pin` is only a pin the driver placed. A tick counts for that pin only, and a note only for the answer and link it was made for.
export function Share({ spot, pin, answer }: { spot: Spot; pin: Pin | null; answer: string }) {
  const { t } = useLang()
  const [agreed, setAgreed] = useState<{ pin: Pin; road: Spot['road'] } | null>(null)
  const [note, setNote] = useState<{ about: string; url: string; copied: boolean } | null>(null)
  const withPin = pin !== null && agreed?.pin === pin && agreed.road === spot.road
  const hash = shareHash(spot, withPin ? pin : null)
  const about = `${hash} ${answer}`
  const done = note?.about === about ? note : null

  const share = async () => {
    setNote(null)
    const url = `${location.origin}${location.pathname}${hash}`
    // A laptop's share menu is awkward, so it is for touch screens only.
    if (window.matchMedia?.('(pointer: coarse)').matches && navigator.share) {
      try {
        return await navigator.share({ title: SITE_NAME, url })
      } catch (error) {
        // The driver closed the menu, or it is already open.
        if (['AbortError', 'InvalidStateError'].includes((error as Error).name)) return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setNote({ about, url, copied: true })
    } catch {
      setNote({ about, url, copied: false })
    }
  }

  return (
    <div className={pin && spot.road === 'unlisted' ? 'share compact' : 'share'}>
      {pin && (
        <label className="tick">
          <input
            type="checkbox"
            checked={withPin}
            onChange={(e) => setAgreed(e.target.checked ? { pin, road: spot.road } : null)}
          />
          <span>
            {t.share.includePin}<small>{t.share.pinNote}</small>
          </span>
        </label>
      )}
      <button type="button" className="btn" onClick={() => void share()}>
        {t.share.button}
      </button>
      {/* Always here, so screen readers read the message out. */}
      <p aria-live="polite">{done?.copied && t.share.copied}</p>
      {done && !done.copied && (
        <label className="by-hand">
          {t.share.copyByHand}
          <input className="box" type="text" readOnly autoFocus value={done.url} onFocus={(e) => e.target.select()} />
        </label>
      )}
    </div>
  )
}
