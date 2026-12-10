/**
 * Offline outbox: inventory_event inserts waiting to reach the server.
 * Rows carry client-generated ids, so replays upsert with ignoreDuplicates and never double up.
 */

export interface OutboxRow {
  id: string
  household_id: string
  item_id: string
  type: string
  occurred_at: string
  qty_base?: number | null
  duration_days?: number | null
  voids_event_id?: string | null
  source?: string
}

export interface OutboxEntry {
  row: OutboxRow
  /** When it was queued (used as recorded_at for the optimistic copy). */
  queuedAt: string
}

export interface OutboxStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

interface UpsertClient {
  from(table: 'inventory_event'): {
    upsert(row: OutboxRow, options: { onConflict: string; ignoreDuplicates: boolean }): PromiseLike<{ error: unknown }>
  }
}

export interface FlushResult {
  sent: number
  dropped: { row: OutboxRow; error: unknown }[]
  /** True when a network-ish error stopped the flush; remaining rows stay queued. */
  offline: boolean
}

export const outboxKey = (householdId: string) => `outbox:${householdId}`

export function defaultStorage(): OutboxStorage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
  } catch {
    return null
  }
}

export function list(storage: OutboxStorage | null, householdId: string): OutboxEntry[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(outboxKey(householdId))
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? (parsed as OutboxEntry[]) : []
  } catch {
    return []
  }
}

function save(storage: OutboxStorage | null, householdId: string, entries: OutboxEntry[]) {
  if (!storage) return
  try {
    if (entries.length === 0) storage.removeItem(outboxKey(householdId))
    else storage.setItem(outboxKey(householdId), JSON.stringify(entries))
  } catch {
    // storage full or blocked: nothing more we can do locally
  }
}

export function enqueue(storage: OutboxStorage | null, householdId: string, row: OutboxRow, queuedAt = new Date().toISOString()) {
  const entries = list(storage, householdId).filter((e) => e.row.id !== row.id)
  entries.push({ row, queuedAt })
  save(storage, householdId, entries)
}

export function remove(storage: OutboxStorage | null, householdId: string, id: string) {
  save(
    storage,
    householdId,
    list(storage, householdId).filter((e) => e.row.id !== id),
  )
}

/** Postgres / PostgREST errors that will never succeed on retry (constraint, RLS, bad column...). */
export function isPermanentError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const code = (error as { code?: unknown }).code
  if (typeof code !== 'string') return false
  return /^(22|23|42)[0-9A-Z]{3}$/.test(code)
}

let flushing: Promise<FlushResult> | null = null

/** Sends every queued row in order. Stops at the first network failure, dropping only permanent failures. */
export function flush(client: UpsertClient, storage: OutboxStorage | null, householdId: string): Promise<FlushResult> {
  // One flush at a time; a caller arriving mid-flush (e.g. a fresh log) runs another pass afterwards.
  if (flushing) return flushing.then(() => flush(client, storage, householdId))
  flushing = (async () => {
    const result: FlushResult = { sent: 0, dropped: [], offline: false }
    for (const entry of list(storage, householdId)) {
      let error: unknown
      try {
        ;({ error } = await client.from('inventory_event').upsert(entry.row, { onConflict: 'id', ignoreDuplicates: true }))
      } catch (e) {
        error = e
      }
      if (!error) {
        remove(storage, householdId, entry.row.id)
        result.sent++
      } else if (isPermanentError(error)) {
        remove(storage, householdId, entry.row.id)
        result.dropped.push({ row: entry.row, error })
      } else {
        result.offline = true
        break
      }
    }
    return result
  })().finally(() => {
    flushing = null
  })
  return flushing
}
