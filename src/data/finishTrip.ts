/**
 * Finishing a trip, safe to retry. The review keeps one trip id and one event id per item, so a
 * retry after a lost reply finds its own purchases instead of recording them again on the next trip.
 */

export interface TripPurchaseRow {
  id: string
  item_id: string
  qty_base: number
  price_cents: number | null
}

export type FinishOutcome = 'ok' | 'failed' | 'finished-elsewhere'

export interface FinishCalls {
  /** The finish_trip RPC for the review's trip and these rows. */
  finish(): PromiseLike<{ error: unknown }>
  /** Which of these inventory_event ids already exist. */
  existing(ids: string[]): PromiseLike<{ data: unknown[] | null; error: unknown }>
}

const alreadyFinished = (error: unknown) =>
  !!error && typeof error === 'object' && 'message' in error && /trip already finished/i.test(String(error.message))

/** Throws on network or server errors; 'finished-elsewhere' means someone else closed the trip first. */
export async function finishTripOnce(calls: FinishCalls, purchases: TripPurchaseRow[]): Promise<'ok' | 'finished-elsewhere'> {
  const { error } = await calls.finish()
  if (!error) return 'ok'
  if (!alreadyFinished(error)) throw error
  if (purchases.length === 0) return 'ok'
  // finish_trip is all-or-nothing, so one of our ids being there means the earlier attempt landed.
  const { data, error: readError } = await calls.existing(purchases.map((p) => p.id))
  if (readError) throw readError
  return (data?.length ?? 0) > 0 ? 'ok' : 'finished-elsewhere'
}
