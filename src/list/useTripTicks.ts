import { useCallback, useEffect, useState } from 'react'

const key = (tripId: string) => `groceries.trip.${tripId}.ticked`

function read(tripId: string | null): Set<string> {
  if (!tripId) return new Set()
  try {
    const raw = globalThis.localStorage?.getItem(key(tripId))
    return new Set(raw ? (JSON.parse(raw) as string[]) : [])
  } catch {
    return new Set()
  }
}

/** Items ticked off during a trip, remembered on this phone until the trip is finished. */
export function useTripTicks(tripId: string | null) {
  const [ticked, setTicked] = useState<Set<string>>(() => read(tripId))

  useEffect(() => setTicked(read(tripId)), [tripId])

  const persist = useCallback(
    (next: Set<string>) => {
      setTicked(next)
      if (!tripId) return
      try {
        globalThis.localStorage?.setItem(key(tripId), JSON.stringify([...next]))
      } catch {
        // Storage blocked: ticks just won't survive a reload.
      }
    },
    [tripId],
  )

  const toggle = useCallback(
    (itemId: string) => {
      const next = new Set(ticked)
      if (next.has(itemId)) next.delete(itemId)
      else next.add(itemId)
      persist(next)
    },
    [ticked, persist],
  )

  const clear = useCallback(() => {
    if (tripId) {
      try {
        globalThis.localStorage?.removeItem(key(tripId))
      } catch {
        // ignore
      }
    }
    setTicked(new Set())
  }, [tripId])

  return { ticked, toggle, clear }
}
