import { useEffect, useState } from 'react'
import type { Client } from '../lib/supabase'
import type { PricedPurchase } from '../domain/prices'

interface PriceRow {
  id: string
  item_id: string
  qty_base: number | null
  price_cents: number | null
  occurred_at: string
  trip_id: string | null
}

/**
 * Priced purchases for the household, loaded with a small separate query.
 * Refetches when the number of events changes. A null client (the dev preview) returns [].
 */
export function usePrices(client: Client | null, householdId: string, eventCount: number): PricedPurchase[] {
  const [purchases, setPurchases] = useState<PricedPurchase[]>([])
  useEffect(() => {
    if (!client) return
    let cancelled = false
    void (async () => {
      try {
      const res = await client
        .from('inventory_event')
        .select('id, item_id, qty_base, price_cents, occurred_at, trip_id')
        .eq('household_id', householdId)
        .eq('type', 'purchase')
        .not('price_cents', 'is', null)
        .order('occurred_at', { ascending: false })
        .limit(1000)
      if (cancelled || res.error || !res.data) return
      const rows = res.data as PriceRow[]
      const tripIds = [...new Set(rows.map((r) => r.trip_id).filter((t): t is string => t !== null))]
      const storeByTrip = new Map<string, string | null>()
      if (tripIds.length) {
        const trips = await client.from('shopping_trip').select('id, store_id').in('id', tripIds)
        if (cancelled) return
        for (const t of (trips.data ?? []) as { id: string; store_id: string | null }[]) storeByTrip.set(t.id, t.store_id)
      }
      setPurchases(
        rows
          .filter((r) => r.qty_base !== null && r.price_cents !== null)
          .map((r) => ({
            eventId: r.id,
            itemId: r.item_id,
            qtyBase: r.qty_base as number,
            priceCents: r.price_cents as number,
            storeId: r.trip_id ? (storeByTrip.get(r.trip_id) ?? null) : null,
            occurredAt: r.occurred_at,
          })),
      )
      } catch {
        // No prices (offline, or the preview's fake client): leave the list empty.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [client, householdId, eventCount])
  return purchases
}
