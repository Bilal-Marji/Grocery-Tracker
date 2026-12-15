import { useEffect, useMemo, useState } from 'react'
import { CircleAlert, CircleMinus, Minus, ShoppingBag, Sparkles } from 'lucide-react'
import type { HouseholdData } from '../data/useHouseholdData'
import { lowLineOf, packageQty, priorDaysOf, type Item } from '../data/model'
import { activeEvents, lastRestock, ranOutAt, type InventoryEvent } from '../domain/stock'
import { formatBase, formatOnHand, formatPackages } from '../domain/format'
import { describeDays, LASTS_CHOICES, smartDaysPerPackage } from '../domain/priors'
import { LOCATION_LABEL } from '../domain/staples'
import { formatUnitPrice, priceLine, unitPriceCents, type PricedPurchase } from '../domain/prices'
import type { Member } from '../household/api'
import { playSound } from '../lib/sound'
import { Button } from '../ui/ios/Button'
import { ActionTile, StatusIcon, statusClass, statusText } from '../ui/ios/Controls'
import { Cell, InsetGroup, PickerCell, StepperCell } from '../ui/ios/List'
import { Sheet } from '../ui/ios/Sheet'
import { SummaryCard } from '../ui/ios/SummaryCard'
import { ConfidenceMeter } from './Prediction'

const EVENT_LABEL: Record<string, string> = {
  purchase: 'Bought',
  use: 'Used',
  discard: 'Threw out',
  count: 'Counted',
  empty: 'Ran out',
  low: 'Running low',
  lasted: 'Lasted',
  plenty: 'Said there was plenty',
}

const DAY = 86_400_000

function ago(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  return days === 1 ? 'yesterday' : `${days} days ago`
}

/** Everything about one item: its prediction, quick actions, an exact count, teaching the app, the list, history. */
export function ItemSheet({
  item,
  data,
  members,
  userId,
  peopleCount,
  prices = NO_PRICES,
  onClose,
  onEdit,
  onLogged,
}: {
  item: Item | null
  data: HouseholdData
  members: Member[]
  userId: string
  peopleCount: number
  /** Priced purchases for the whole household (from usePrices). */
  prices?: PricedPurchase[]
  onClose: () => void
  onEdit: (item: Item) => void
  onLogged: (message: string, eventId: string | null | (string | null)[]) => void
}) {
  const [count, setCount] = useState(1)
  const [lastedDays, setLastedDays] = useState(3)
  const [askWhen, setAskWhen] = useState(false)
  const [shown, setShown] = useState<Item | null>(item)
  useEffect(() => {
    if (item) setShown(item)
  }, [item])

  const current = shown ? (data.itemById.get(shown.id) ?? shown) : null
  const forecast = current ? data.forecasts.get(current.id) : undefined
  const pkg = current ? packageQty(current) : 1
  const counted = current?.trackingMode === 'counted' || current?.baseUnit === 'count'

  // Reset the per-item controls each time a different item opens.
  const openedId = item?.id
  useEffect(() => {
    if (!item) return
    const f = data.forecasts.get(item.id)
    const q = f?.estimate ?? 0
    const isCounted = item.trackingMode === 'counted' || item.baseUnit === 'count'
    setCount(isCounted ? Math.round(q) : Math.round((q / packageQty(item)) * 2) / 2)
    setLastedDays(Math.max(1, Math.round(f && f.rate > 0 ? packageQty(item) / f.rate : priorDaysOf(item, peopleCount))))
    setAskWhen(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openedId])

  const history = useMemo(() => {
    if (!current) return []
    return activeEvents(data.events.filter((e) => e.itemId === current.id))
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, 8)
  }, [current, data.events])

  if (!current || !forecast) return null

  const name = (id: string | null) => (id === userId ? 'You' : (members.find((m) => m.userId === id)?.displayName ?? 'Someone'))
  const onList = data.list.find((e) => e.itemId === current.id)
  const store = current.storeId ? data.storeById.get(current.storeId)?.name : null
  const amount = formatOnHand(forecast.estimate, current.baseUnit, current.pkg, forecast.isEstimate)
  const daysPerPack = forecast.rate > 0 ? pkg / forecast.rate : null
  const smartDays = smartDaysPerPackage(current, peopleCount)

  const log = async (type: InventoryEvent['type'], qty: number | null, message: string, occurredAt?: string) => {
    const id = await data.logEvent(current.id, type, qty, occurredAt ? { occurredAt } : {})
    onLogged(message, id)
    onClose()
  }
  // "All gone" dated before the latest purchase, count or "plenty" would be undone by it, so it lands midway
  // between that and now instead. Those choices say so rather than hiding.
  const lastRestocked = lastRestock(current.id, data.events)
  const whenNote = (daysAgo: number) => {
    const now = Date.now()
    if (!ranOutAt(current.id, data.events, now - daysAgo * DAY, now).adjusted) return undefined
    const what = lastRestocked?.type === 'count' ? 'it was counted' : lastRestocked?.type === 'plenty' ? 'someone said there was plenty' : 'it was bought'
    return `That's before ${what}`
  }
  const ranOut = (daysAgo: number, label: string) => {
    playSound('select')
    const now = Date.now()
    const at = ranOutAt(current.id, data.events, now - daysAgo * DAY, now)
    void log('empty', null, at.adjusted ? `${current.name} is all gone` : `${current.name} ran out ${label}`, new Date(at.ms).toISOString())
  }

  return (
    <Sheet
      open={item !== null}
      onClose={onClose}
      title={current.name}
      leading={
        <Button variant="plain" onClick={onClose}>
          Close
        </Button>
      }
      trailing={
        <Button variant="plain" onClick={() => onEdit(current)}>
          Edit
        </Button>
      }
    >
      <div className="flex items-center gap-3 rounded-group bg-surface px-4 py-3.5">
        <StatusIcon status={forecast.status} size={32} />
        <div className="min-w-0 flex-1">
          <p className={`text-headline font-semibold ${statusClass(forecast.status)}`}>{statusText(forecast.status)}</p>
          <p className="truncate text-subhead text-label-2">
            {[forecast.plenty ? 'Plenty' : forecast.estimate !== null ? amount + (forecast.isEstimate ? ' (estimate)' : '') : null, current.brand, store].filter(Boolean).join(' · ') || 'No details yet'}
          </p>
        </div>
      </div>

      <SummaryCard icon={Sparkles} label="Prediction" note={<ConfidenceMeter level={forecast.confidence} />}>
        <div>
          <p className="text-title3 font-bold">{forecast.reason}</p>
          <p className="mt-1 text-subhead text-label-2">
            {daysPerPack
              ? `One ${current.pkg?.label ?? 'pack'} lasts you ${describeDays(daysPerPack)}`
              : 'Not enough to go on yet'}
            {forecast.rateSource === 'guess' ? ', based on the starting guess.' : `, learned from ${forecast.observations} time${forecast.observations === 1 ? '' : 's'}.`}
          </p>
        </div>
      </SummaryCard>

      {askWhen ? (
        <InsetGroup header={`When did the ${current.name.toLowerCase()} run out?`} footer="Saying when helps the app learn how fast you really use it.">
          <Cell title="Just now" subtitle={whenNote(0)} onClick={() => ranOut(0, 'just now')} />
          <Cell title="Earlier today" subtitle={whenNote(0.25)} onClick={() => ranOut(0.25, 'earlier today')} />
          <Cell title="Yesterday" subtitle={whenNote(1)} onClick={() => ranOut(1, 'yesterday')} />
          <Cell title="A few days ago" subtitle={whenNote(3)} onClick={() => ranOut(3, 'a few days ago')} />
          <Cell title="Never mind" tone="tint" onClick={() => setAskWhen(false)} />
        </InsetGroup>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {counted ? (
            <ActionTile icon={Minus} label="Used One" tone="gray" disabled={forecast.status === 'out'} onClick={() => void log('use', 1, `Used one ${current.name.toLowerCase()}`)} />
          ) : (
            <ActionTile icon={CircleAlert} label="Running Low" tone="orange" onClick={() => void log('low', null, `${current.name} is running low`)} />
          )}
          <ActionTile icon={CircleMinus} label="All Gone" tone="red" onClick={() => setAskWhen(true)} />
          {counted && <ActionTile icon={CircleAlert} label="Running Low" tone="orange" onClick={() => void log('low', null, `${current.name} is running low`)} />}
          <ActionTile icon={ShoppingBag} label={`Bought ${current.pkg?.label ?? 'One'}`} tone="green" onClick={() => void log('purchase', pkg, `Added ${current.pkg?.label ?? 'one'} of ${current.name.toLowerCase()}`)} />
        </div>
      )}

      <InsetGroup header="Exactly how much is there?" footer="A real count replaces any guess and teaches the app.">
        <StepperCell label={counted ? 'Count' : current.pkg?.label ?? 'Packs'} value={count} min={0} max={counted ? 999 : 50} onChange={setCount} />
        <Cell
          title="Save Count"
          tone="tint"
          onClick={() => {
            playSound('success')
            void log('count', counted ? count : count * pkg, `${current.name} counted`)
          }}
        />
      </InsetGroup>

      <InsetGroup header="Teach the app" footer={`Your starting guess is used until there's real history. The smart guess for ${peopleCount} people is ${describeDays(smartDays)}.`}>
        <PickerCell
          label="One Lasts"
          value={current.priorDaysPerPackage ?? 0}
          options={[
            { value: 0, label: `Smart: ${describeDays(smartDays).replace('about ', '')}` },
            ...LASTS_CHOICES.map((d) => ({ value: d, label: describeDays(d).replace('about ', '') })),
          ]}
          onChange={(v) => void data.updateItem(current, { priorDaysPerPackage: v === 0 ? null : v })}
        />
        <StepperCell label="Last One Lasted" value={lastedDays} min={1} max={90} onChange={setLastedDays} format={(n) => `${n} day${n === 1 ? '' : 's'}`} />
        <Cell
          title="Save How Long It Lasted"
          tone="tint"
          onClick={() => {
            playSound('success')
            void data.logEvent(current.id, 'lasted', pkg, { durationDays: lastedDays }).then((id) => onLogged(`Noted: one ${current.pkg?.label ?? 'pack'} lasted ${lastedDays} days`, id))
          }}
        />
      </InsetGroup>

      <InsetGroup header="Grocery list">
        {onList ? (
          <>
            <Cell title="On the list" subtitle={onList.why ?? undefined} detail={formatPackages(onList.qtyPackages, current.pkg)} />
            <Cell title="Not This Time" tone="destructive" onClick={() => void data.setOverride(current.id, 'dismiss')} />
          </>
        ) : (
          <Cell title="Add to List" tone="tint" onClick={() => void data.setOverride(current.id, 'pin')} />
        )}
      </InsetGroup>

      <InsetGroup
        header="Details"
        footer={`"Running low" turns on by itself when the amount drops to this line (auto is sized for your household of ${peopleCount}) or when the app predicts it runs out within 2 days.`}
      >
        <PickerCell
          label="Running Low At"
          value={current.minOnHand}
          options={lowLineOptions(current, peopleCount, counted)}
          onChange={(v) => void data.updateItem(current, { minOnHand: v })}
        />
        <Cell title="Kept In" detail={LOCATION_LABEL[current.location]} />
        <Cell title="Package" detail={current.pkg?.label ?? 'Single'} />
        <Cell title="Brand" detail={current.brand ?? 'Any'} />
        <Cell title="Usual Store" detail={store ?? 'Anywhere'} />
      </InsetGroup>

      {history.length > 0 && (
        <InsetGroup header="Recently" footer="Made a mistake? Undo removes it as if it never happened.">
          {history.map((e, i) => (
            <Cell key={e.id} title={describeEvent(e, counted, pkg, current)} subtitle={`${name(e.memberId)} · ${ago(e.occurredAt)}`} trailing={i === 0 ? <Button variant="plain" onClick={() => void data.undoEvent(e)}>Undo</Button> : undefined} />
          ))}
        </InsetGroup>
      )}

      <PricesGroup item={current} prices={prices} storeName={(id) => (id ? (data.storeById.get(id)?.name ?? 'A store') : 'Unknown store')} />

      <Button
        variant="destructive"
        onClick={() => {
          void data.archiveItem(current.id)
          onClose()
        }}
      >
        Stop Tracking {current.name}
      </Button>
    </Sheet>
  )
}

const NO_PRICES: PricedPurchase[] = []

/** What this item has cost at each store, from the household's own receipts. */
function PricesGroup({ item, prices, storeName }: { item: Item; prices: PricedPurchase[]; storeName: (id: string | null) => string }) {
  const mine = prices.filter((p) => p.itemId === item.id).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
  if (mine.length === 0) return null
  const line = priceLine(mine, item.baseUnit, storeName)
  return (
    <InsetGroup header="Prices" footer={line ?? undefined}>
      {mine.slice(0, 4).map((p, i) => {
        const unit = unitPriceCents(p, item.baseUnit)
        return (
          <Cell
            key={`${p.occurredAt}-${i}`}
            title={storeName(p.storeId)}
            subtitle={new Date(p.occurredAt).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}
            detail={unit === null ? '' : formatUnitPrice(unit, item.baseUnit)}
          />
        )
      })}
    </InsetGroup>
  )
}

/** Choices for the running-low line: automatic (household-sized) or a hand-set amount. */
function lowLineOptions(item: Item, peopleCount: number, counted: boolean): { value: number; label: string }[] {
  const pack = packageQty(item)
  const auto = lowLineOf({ ...item, minOnHand: 0 }, peopleCount)
  const fmt = (n: number) => (counted ? `${n} or fewer` : `${formatBase(n, item.baseUnit)} or less`)
  const values = counted
    ? Array.from({ length: Math.min(24, Math.max(6, pack * 2)) }, (_, i) => i + 1)
    : [0.25, 0.5, 0.75, 1, 1.5, 2].map((f) => Math.round(pack * f))
  const options = [{ value: 0, label: `Auto: ${fmt(auto)}` }, ...values.map((n) => ({ value: n, label: fmt(n) }))]
  // Keep a previously chosen custom line selectable even if it isn't one of the presets.
  if (item.minOnHand > 0 && !values.includes(item.minOnHand)) options.push({ value: item.minOnHand, label: fmt(item.minOnHand) })
  return options
}

function describeEvent(e: InventoryEvent, counted: boolean, pkg: number, item: Item): string {
  const label = EVENT_LABEL[e.type] ?? e.type
  if (e.type === 'lasted') return `One ${item.pkg?.label ?? 'pack'} lasted ${e.durationDays ?? '?'} days`
  if (e.type === 'count' && e.qtyBase !== null) return `${label}: ${formatOnHand(e.qtyBase, item.baseUnit, item.pkg)}`
  if (e.qtyBase && (e.type === 'purchase' || e.type === 'use' || e.type === 'discard')) {
    return `${label} ${counted ? e.qtyBase : formatPackages(Math.round((e.qtyBase / pkg) * 10) / 10, item.pkg)}`
  }
  return label
}
