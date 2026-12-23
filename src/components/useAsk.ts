import { useEffect, useRef, useState } from 'react'
import { askAi } from '@/lib/askAi'

/** One question at a time. A late reply is dropped after a cancel, when the box goes away, or when the spot or the pin changes. */
export function useAsk<T>(path: '/api/warning' | '/api/describe', spot?: unknown, pin?: unknown) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  const running = useRef<AbortController | null>(null)

  const cancel = () => {
    running.current?.abort()
    running.current = null
    setState('idle')
  }
  useEffect(() => () => {
    if (!running.current) return
    running.current.abort()
    running.current = null
    setState('idle')
  }, [spot, pin])

  const ask = async (body: object | Promise<object | null>, onReply: (reply: T) => void) => {
    running.current?.abort()
    const mine = new AbortController()
    running.current = mine
    setState('busy')
    const ready = await body
    const reply = ready && !mine.signal.aborted ? await askAi<T>(path, ready, mine.signal) : null
    if (running.current !== mine) return
    running.current = null
    setState(reply ? 'idle' : 'failed')
    if (reply) onReply(reply)
  }
  return { state, ask, cancel, clear: () => setState('idle') }
}
