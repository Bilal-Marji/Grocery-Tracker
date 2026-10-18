import { useEffect, useMemo, useState } from 'react'
import { CircleAlert, CircleMinus, Minus, ShoppingBag } from 'lucide-react'
import type { HouseholdData } from '../data/useHouseholdData'
import { lowLineOf, packageQty, type Item } from '../data/model'
import { activeEvents, type InventoryEvent } from '../domain/stock'
import { formatBase, formatOnHand, formatPackages } from '../domain/format'
import { LOCATION_LABEL } from '../domain/staples'
import type { Member } from '../household/api'
import { playSound } from '../lib/sound'
import { Button } from '../ui/ios/Button'
import { ActionTile, StatusIcon, statusClass, statusText } from '../ui/ios/Controls'
import { Cell, InsetGroup, StepperCell } from '../ui/ios/List'
import { Sheet } from '../ui/ios/Sheet'

const EVENT_LABEL: Record<string, string> = {
  purchase: 'Bought',
  use: 'Used',
  discard: 'Threw out',
  count: 'Counted',
  empty: 'Finished',
  low: 'Running low',
  lasted: 'Lasted',
}

function ago(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  return days === 1 ? 'yesterday' : `${days} days ago`
}

/** Everything about one item: quick actions, an exact count, the list, and recent history with undo. */
export function ItemSheet({
  item,
  data,
  members,
  userId,
  peopleCount,
  onClose,
  onEdit,
  onLogged,
}: {
  item: Item | null
  data: HouseholdData
  members: Member[]
  userId: string
  peopleCount: number
  onClose: () => void
  onEdit: (item: Item) => void
  onLogged: (message: string, eventId: string | null) => void
}) {
  const [count, setCount] = useState(1)
  const [shown, setShown] = useState<Item | null>(item)
  useEffect(() => {
    if (item) setShown(item)
  }, [item])

  const current = shown ? (data.itemById.get(shown.id) ?? shown) : null
  const stock = current ? data.stock.get(current.id) : undefined
  const pkg = current ? packageQty(current) : 1
  const counted = current?.trackingMode === 'counted' || current?.baseUnit === 'count'

  // Start the exact-count stepper at the current amount each time a different item opens.
  const openedId = item?.id
  useEffect(() => {
    if (!item) return
    const q = data.stock.get(item.id)?.qty ?? 0
    const isCounted = item.trackingMode === 'counted' || item.baseUnit === 'count'
    setCount(isCounted ? Math.round(q) : Math.round((q / packageQty(item)) * 2) / 2)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openedId])

  const history = useMemo(() => {
    if (!current) return []
    return activeEvents(data.events.filter((e) => e.itemId === current.id))
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, 8)
  }, [current, data.events])

  if (!current || !stock) return null

  const name = (id: string | null) => (id === userId ? 'You' : (members.find((m) => m.userId === id)?.displayName ?? 'Someone'))
  const onList = data.list.find((e) => e.itemId === current.id)
  const store = current.storeId ? data.storeById.get(current.storeId)?.name : null

  const log = async (type: InventoryEvent['type'], qty: number | null, message: string) => {
    const id = await data.logEvent(current.id, type, qty)
    onLogged(message, id)
    onClose()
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
        <StatusIcon status={stock.status} size={32} />
        <div className="min-w-0 flex-1">
          <p className={`text-headline font-semibold ${statusClass(stock.status)}`}>{statusText(stock.status)}</p>
          <p className="truncate text-subhead text-label-2">
            {[
              stock.status === 'ok' || stock.status === 'low' ? formatOnHand(stock.qty, current.baseUnit, current.pkg) : null,
              current.brand,
              store,
            ]
              .filter(Boolean)
              .join(' · ') || 'No details yet'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {counted ? (
          <ActionTile icon={Minus} label="Used One" tone="gray" disabled={stock.qty === 0} onClick={() => void log('use', 1, `Used one ${current.name.toLowerCase()}`)} />
        ) : (
          <ActionTile icon={CircleAlert} label="Running Low" tone="orange" onClick={() => void log('low', null, `${current.name} is running low`)} />
        )}
        <ActionTile icon={CircleMinus} label="All Gone" tone="red" onClick={() => void log('empty', null, `${current.name} is all gone`)} />
        {counted && <ActionTile icon={CircleAlert} label="Running Low" tone="orange" onClick={() => void log('low', null, `${current.name} is running low`)} />}
        <ActionTile icon={ShoppingBag} label={`Bought ${current.pkg?.label ?? 'One'}`} tone="green" onClick={() => void log('purchase', pkg, `Added ${current.pkg?.label ?? 'one'} of ${current.name.toLowerCase()}`)} />
      </div>

      <InsetGroup header="Exactly how much is there?" footer="Counting fixes any guesses and helps the app learn.">
        <StepperCell
          label={counted ? 'Count' : current.pkg?.label ?? 'Packs'}
          value={count}
          min={0}
          max={counted ? 999 : 50}
          onChange={setCount}
          format={(n) => (counted ? String(n) : `${n}`)}
        />
        <Cell
          title="Save Count"
          tone="tint"
          onClick={() => {
            playSound('success')
            void log('count', counted ? count : count * pkg, `${current.name} counted`)
          }}
        />
      </InsetGroup>

      <InsetGroup header="Grocery list">
        {onList ? (
          <>
            <Cell title="On the list" detail={formatPackages(onList.qtyPackages, current.pkg)} />
            <Cell title="Not This Time" tone="destructive" onClick={() => void data.setOverride(current.id, 'dismiss')} />
          </>
        ) : (
          <Cell title="Add to List" tone="tint" onClick={() => void data.setOverride(current.id, 'pin')} />
        )}
      </InsetGroup>

      <InsetGroup
        header="Details"
        footer={`"Running low" is sized for your household of ${peopleCount} and updates on its own as amounts change.`}
      >
        <Cell
          title="Running Low At"
          detail={
            lowLineOf(current, peopleCount) === 0
              ? 'When you say so'
              : counted
                ? `${lowLineOf(current, peopleCount)} or fewer`
                : `${formatBase(lowLineOf(current, peopleCount), current.baseUnit)} or less`
          }
        />
        <Cell title="Kept In" detail={LOCATION_LABEL[current.location]} />
        <Cell title="Package" detail={current.pkg?.label ?? 'Single'} />
        <Cell title="Brand" detail={current.brand ?? 'Any'} />
        <Cell title="Usual Store" detail={store ?? 'Anywhere'} />
      </InsetGroup>

      {history.length > 0 && (
        <InsetGroup header="Recently" footer="Made a mistake? Undo removes it as if it never happened.">
          {history.map((e, i) => (
            <Cell
              key={e.id}
              title={`${EVENT_LABEL[e.type] ?? e.type}${e.qtyBase && e.type !== 'count' && e.type !== 'empty' && e.type !== 'low' ? ` ${counted ? e.qtyBase : formatPackages(Math.round((e.qtyBase / pkg) * 10) / 10, current.pkg)}` : ''}${e.type === 'count' && e.qtyBase !== null ? `: ${formatOnHand(e.qtyBase, current.baseUnit, current.pkg)}` : ''}`}
              subtitle={`${name(e.memberId)} · ${ago(e.occurredAt)}`}
              trailing={
                i === 0 ? (
                  <Button variant="plain" onClick={() => void data.undoEvent(e)}>
                    Undo
                  </Button>
                ) : undefined
              }
            />
          ))}
        </InsetGroup>
      )}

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
