import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import type { HouseholdData, Purchase } from '../data/useHouseholdData'
import { packageQty, type Item } from '../data/model'
import { purchasedQty } from '../data/packages'
import { formatPackages, parsePrice } from '../domain/format'
import { formatCad, type PricedPurchase } from '../domain/prices'
import { playSound } from '../lib/sound'
import { Button } from '../ui/ios/Button'
import { InlineError } from '../ui/ios/Feedback'
import { Cell, InsetGroup, PickerCell, StepperCell } from '../ui/ios/List'
import { Sheet } from '../ui/ios/Sheet'

/** Choose where you're shopping, then start. */
export function StartTripSheet({ open, data, onClose, onStarted }: { open: boolean; data: HouseholdData; onClose: () => void; onStarted: () => void }) {
  const [storeId, setStoreId] = useState<string>('')
  useEffect(() => {
    if (open) setStoreId(data.trip?.storeId ?? '')
  }, [open, data.trip?.storeId])

  // Stores the list's items come from, first.
  const listStores = new Set(data.list.map((e) => data.itemById.get(e.itemId)?.storeId).filter(Boolean))
  const stores = [...data.stores].sort((a, b) => Number(listStores.has(b.id)) - Number(listStores.has(a.id)) || a.sort - b.sort)

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Start a Trip"
      leading={
        <Button variant="plain" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      <InsetGroup header="Where are you shopping?" footer="Any day works. Items you tick get added to the pantry when you finish.">
        <Cell title="Not sure / several" trailing={storeId === '' ? <Check size={20} strokeWidth={2.6} className="text-tint" /> : undefined} onClick={() => setStoreId('')} />
        {stores.map((s) => (
          <Cell
            key={s.id}
            title={s.name}
            subtitle={listStores.has(s.id) ? 'Has items on your list' : undefined}
            trailing={storeId === s.id ? <Check size={20} strokeWidth={2.6} className="text-tint" /> : undefined}
            onClick={() => setStoreId(s.id)}
          />
        ))}
      </InsetGroup>
      <Button
        onClick={() => {
          void data.startTrip(storeId || null)
          onClose()
          onStarted()
        }}
      >
        Start Shopping
      </Button>
    </Sheet>
  )
}

interface Line {
  itemId: string
  packs: number
  price: string
  /** Which package size was bought (undefined = the default). */
  pkgId?: string
}

/** "Last paid $5.49 at Costco" from the newest priced purchase of this item, if any. */
function lastPaid(prices: PricedPurchase[] | undefined, itemId: string, storeName: (id: string | null) => string | undefined): string | undefined {
  let last: PricedPurchase | undefined
  for (const p of prices ?? []) if (p.itemId === itemId && (!last || p.occurredAt > last.occurredAt)) last = p
  if (!last) return undefined
  const store = storeName(last.storeId)
  return `Last paid ${formatCad(last.priceCents)}${store ? ` at ${store}` : ''}`
}

/** Quick review at the end of a trip: amounts (pre-filled from the list) and optional prices. */
export function ReviewTripSheet({
  open,
  data,
  ticked,
  prices,
  onClose,
  onFinished,
}: {
  open: boolean
  data: HouseholdData
  ticked: Set<string>
  /** Priced purchases (from usePrices), for the "Last paid" hint under each price. */
  prices?: PricedPurchase[]
  onClose: () => void
  onFinished: (count: number) => void
}) {
  const [lines, setLines] = useState<Line[]>([])
  const [extra, setExtra] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Pinned when the review opens, so a retry after a lost reply targets the same trip with the same ids.
  const attempt = useRef<{ tripId: string | null; ids: Map<string, string> }>({ tripId: null, ids: new Map() })

  useEffect(() => {
    if (!open) return
    attempt.current = { tripId: data.trip?.id ?? null, ids: new Map() }
    setError(null)
    setBusy(false)
    setLines(
      [...ticked].map((itemId) => ({
        itemId,
        packs: data.list.find((e) => e.itemId === itemId)?.qtyPackages ?? 1,
        price: '',
      })),
    )
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const update = (itemId: string, patch: Partial<Line>) => setLines((prev) => prev.map((l) => (l.itemId === itemId ? { ...l, ...patch } : l)))
  const others = data.items.filter((i) => !i.archived && !lines.some((l) => l.itemId === i.id))

  async function finish() {
    const purchases: Purchase[] = []
    for (const line of lines) {
      const item = data.itemById.get(line.itemId)
      if (!item || line.packs <= 0) continue
      const price = parsePrice(line.price)
      if (price === undefined) return setError(`Check the price for ${item.name}: use something like 5.49.`)
      const ids = attempt.current.ids
      if (!ids.has(item.id)) ids.set(item.id, crypto.randomUUID())
      purchases.push({ id: ids.get(item.id)!, itemId: item.id, qtyBase: item.pkgs.length > 1 ? purchasedQty(line.packs, item.pkgs, line.pkgId) : line.packs * packageQty(item), priceCents: price })
    }
    const tripId = attempt.current.tripId
    if (!tripId) return setError("Couldn't find this trip. Go back and try again.")
    setBusy(true)
    const outcome = await data.finishTrip(tripId, purchases)
    setBusy(false)
    if (outcome === 'failed') return setError("Couldn't finish the trip just now. Check your connection and try again; nothing was lost.")
    if (outcome === 'finished-elsewhere')
      return setError("Someone already finished this trip on another phone, so these weren't added. Mark them as bought in the Pantry.")
    playSound('success')
    onFinished(purchases.length)
  }

  const store = data.trip?.storeId ? data.storeById.get(data.trip.storeId)?.name : null

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Review Trip"
      leading={
        <Button variant="plain" onClick={onClose}>
          Back
        </Button>
      }
    >
      <p className="-mb-4 px-1 text-subhead text-label-2">
        {lines.length ? 'Check the amounts. Prices are optional and help compare stores later.' : "You didn't tick anything. Add what you bought below, or just finish."}
      </p>
      {lines.map((line) => {
        const item = data.itemById.get(line.itemId)
        if (!item) return null
        return (
          <InsetGroup key={line.itemId} header={item.name} footer={lastPaid(prices, item.id, (id) => (id ? data.storeById.get(id)?.name : undefined))}>
            {item.pkgs.length > 1 && (
              <PickerCell
                label="Size"
                value={line.pkgId ?? item.pkgs.find((p) => p.isDefault)?.id ?? item.pkgs[0]?.id ?? ''}
                options={item.pkgs.map((p) => ({ value: p.id, label: p.label }))}
                onChange={(pkgId) => update(line.itemId, { pkgId })}
              />
            )}
            <StepperCell label={item.pkgs.find((p) => p.id === line.pkgId)?.label ?? item.pkg?.label ?? 'Amount'} value={line.packs} min={0} max={50} onChange={(n) => update(line.itemId, { packs: n })} format={(n) => (n === 0 ? 'Skip' : formatPackages(n, null))} />
            <PriceCell item={item} value={line.price} onChange={(price) => update(line.itemId, { price })} />
          </InsetGroup>
        )
      })}
      {others.length > 0 && (
        <InsetGroup header="Grabbed something else?">
          <PickerCell
            label="Add an Item"
            value={extra}
            options={[{ value: '', label: 'Choose…' }, ...others.map((i) => ({ value: i.id, label: i.name }))]}
            onChange={(id) => {
              if (!id) return
              setLines((prev) => [...prev, { itemId: id, packs: 1, price: '' }])
              setExtra('')
            }}
          />
        </InsetGroup>
      )}
      <InlineError message={error} />
      <Button busy={busy} busyLabel="Updating pantry…" onClick={() => void finish()}>
        Finish Trip{store ? ` at ${store}` : ''}
      </Button>
    </Sheet>
  )
}

function PriceCell({ item, value, onChange }: { item: Item; value: string; onChange: (v: string) => void }) {
  return (
    <div className="group/cell flex w-full items-stretch">
      <label className="ml-4 flex min-h-11 flex-1 items-center gap-3 pr-4">
        <span className="flex-1">Price paid</span>
        <input
          inputMode="decimal"
          placeholder="Optional"
          aria-label={`Price paid for ${item.name}`}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.$]/g, ''))}
          className="w-28 bg-transparent py-2.5 text-right text-label outline-none placeholder:text-label-3"
        />
      </label>
    </div>
  )
}
