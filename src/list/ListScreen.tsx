import { useState } from 'react'
import { ListChecks, Plus, ShoppingCart, Trash2 } from 'lucide-react'
import type { HouseholdData } from '../data/useHouseholdData'
import type { Item } from '../data/model'
import { formatPackages } from '../domain/format'
import type { ListEntry } from '../domain/list'
import { Button } from '../ui/ios/Button'
import { CheckMark, StatusIcon } from '../ui/ios/Controls'
import { InlineError } from '../ui/ios/Feedback'
import { IconTile } from '../ui/ios/IconTile'
import { Cell, InsetGroup, StepperCell } from '../ui/ios/List'
import { LargeTitleScreen } from '../ui/ios/Screen'
import { Sheet } from '../ui/ios/Sheet'
import { SwipeRow } from '../ui/ios/SwipeRow'
import { CheckRow } from '../pantry/Prediction'

const REASON_TEXT: Record<ListEntry['reason'], string> = { soon: 'Buy soon', out: 'All gone', low: 'Running low', predicted: "Won't last the week", added: 'Added' }

export function ListScreen({
  data,
  ticked,
  onToggle,
  onStartTrip,
  onReview,
  onNewItem,
  onOpenItem,
  onLogged,
}: {
  data: HouseholdData
  ticked: Set<string>
  onToggle: (itemId: string) => void
  onStartTrip: () => void
  onReview: () => void
  onNewItem: () => void
  onOpenItem: (item: Item) => void
  onLogged: (message: string, eventId: string | null | (string | null)[]) => void
}) {
  const [editing, setEditing] = useState<ListEntry | null>(null)
  const [adding, setAdding] = useState(false)
  const shopping = Boolean(data.trip?.startedAt)
  const store = data.trip?.storeId ? data.storeById.get(data.trip.storeId)?.name : null
  // Close calls are already rows on this list (marked "close call"): only ask here about the rest.
  const onList = new Set(data.list.map((e) => e.itemId))
  const checksOffList = data.checks.filter((id) => !onList.has(id))

  // While shopping, group by usual store so the current store's items come first.
  const sections = groupEntries(data, shopping)
  const tickedCount = data.list.filter((e) => ticked.has(e.itemId)).length

  return (
    <LargeTitleScreen
      title={shopping ? 'Shopping' : 'Grocery List'}
      subtitle={shopping ? `${store ? `At ${store} · ` : ''}${tickedCount} of ${data.list.length} in the cart` : data.list.length ? `${data.list.length} thing${data.list.length === 1 ? '' : 's'} to get` : undefined}
      trailing={
        <button type="button" aria-label="Add to list" onClick={() => setAdding(true)} className="press -mr-2 flex size-11 items-center justify-center rounded-full text-tint">
          <Plus size={26} strokeWidth={2.4} />
        </button>
      }
      bottomInset
    >
      <InlineError message={data.error} />

      <Button variant="tinted" icon={<Plus size={20} strokeWidth={2.4} />} onClick={() => setAdding(true)}>
        Add to List
      </Button>

      {!shopping && checksOffList.length > 0 && (
        <InsetGroup header="Check before you go" footer="The app isn't sure about these. A quick look keeps the list honest.">
          {checksOffList.map((id) => {
            const item = data.itemById.get(id)
            return item ? <CheckRow key={id} item={item} forecast={data.forecasts.get(id)} data={data} onOpen={() => onOpenItem(item)} onLogged={onLogged} /> : null
          })}
        </InsetGroup>
      )}

      {data.ready && data.list.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-group bg-surface px-6 py-8 text-center">
          <IconTile icon={ListChecks} color="green" size={56} />
          <p className="text-title3 font-bold">Nothing to buy. Nice!</p>
          <p className="text-subhead text-label-2">Things show up here on their own when they run low or run out. Tap + to add anything else.</p>
        </div>
      )}

      {sections.map(({ title, entries }) => (
        <InsetGroup key={title} header={title}>
          {entries.map((entry) => {
            const item = data.itemById.get(entry.itemId)
            if (!item) return null
            const done = ticked.has(item.id)
            return (
              <SwipeRow
                key={entry.itemId}
                trailing={[{ label: 'Remove', icon: Trash2, color: 'bg-red', onAction: () => void data.setOverride(item.id, 'dismiss') }]}
              >
                <Cell
                  nested
                  leading={
                    shopping ? (
                      <CheckMark checked={done} />
                    ) : (
                      <StatusIcon status={data.forecasts.get(item.id)?.status ?? 'unknown'} />
                    )
                  }
                  title={
                    <span className={done ? 'text-label-2 line-through decoration-label-3' : ''}>
                      {item.name}
                      {shopping && <span className="sr-only">{done ? ', in the cart' : ', not yet'}</span>}
                    </span>
                  }
                  subtitle={[entry.why ?? REASON_TEXT[entry.reason], item.brand].filter(Boolean).join(' · ')}
                  detail={formatPackages(entry.qtyPackages, item.pkg)}
                  onClick={() => (shopping ? onToggle(item.id) : setEditing(entry))}
                />
              </SwipeRow>
            )
          })}
        </InsetGroup>
      ))}

      {data.ready && (
        <div className="flex flex-col gap-2">
          {shopping ? (
            <>
              <Button onClick={onReview} icon={<ShoppingCart size={20} strokeWidth={2.4} />}>
                Finish Trip{tickedCount ? ` (${tickedCount})` : ''}
              </Button>
              <Button variant="plain" onClick={() => void data.stopTrip()}>
                Stop Without Finishing
              </Button>
            </>
          ) : (
            <Button variant={data.list.length ? 'filled' : 'tinted'} onClick={onStartTrip} icon={<ShoppingCart size={20} strokeWidth={2.4} />}>
              Start Trip
            </Button>
          )}
        </div>
      )}

      <EditEntrySheet entry={editing} data={data} onClose={() => setEditing(null)} />
      <AddToListSheet open={adding} data={data} onClose={() => setAdding(false)} onNewItem={onNewItem} />
    </LargeTitleScreen>
  )
}

function groupEntries(data: HouseholdData, byStore: boolean): { title: string; entries: ListEntry[] }[] {
  if (!byStore) {
    const order: ListEntry['reason'][] = ['soon', 'out', 'low', 'predicted', 'added']
    const titles: Record<ListEntry['reason'], string> = { soon: 'Buy soon', out: 'All gone', low: 'Running low', predicted: "Won't last the week", added: 'Also getting' }
    return order.map((r) => ({ title: titles[r], entries: data.list.filter((e) => e.reason === r) })).filter((s) => s.entries.length)
  }
  const current = data.trip?.storeId ?? null
  const groups = new Map<string, ListEntry[]>()
  for (const e of data.list) {
    const sid = data.itemById.get(e.itemId)?.storeId ?? ''
    const key = sid === current ? '0' : sid ? `1${data.storeById.get(sid)?.name ?? ''}` : '2'
    groups.set(key, [...(groups.get(key) ?? []), e])
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, entries]) => ({
      title: key === '0' ? (current ? `Usually from ${data.storeById.get(current)?.name ?? 'here'}` : 'Anywhere') : key === '2' ? 'Anywhere' : `Usually from ${key.slice(1)}`,
      entries,
    }))
}

function EditEntrySheet({ entry, data, onClose }: { entry: ListEntry | null; data: HouseholdData; onClose: () => void }) {
  const item = entry ? data.itemById.get(entry.itemId) : null
  const live = entry ? (data.list.find((e) => e.itemId === entry.itemId) ?? entry) : null
  return (
    <Sheet
      open={Boolean(entry && item)}
      onClose={onClose}
      title={item?.name}
      leading={
        <Button variant="plain" onClick={onClose}>
          Done
        </Button>
      }
    >
      {item && live && (
        <>
          <InsetGroup
            footer={
              live.reason === 'added'
                ? 'Added by hand.'
                : `${live.why ?? REASON_TEXT[live.reason]}.${live.adjusted ? '' : ' The amount is the app’s suggestion; change it if you like.'}`
            }
          >
            <StepperCell
              label={item.pkg?.label ?? 'How many'}
              value={live.qtyPackages}
              min={1}
              max={50}
              onChange={(n) => void data.setOverride(item.id, live.reason === 'added' ? 'pin' : 'adjust', n)}
            />
          </InsetGroup>
          <Button
            variant="destructive"
            onClick={() => {
              void data.setOverride(item.id, 'dismiss')
              onClose()
            }}
          >
            Not This Time
          </Button>
        </>
      )}
    </Sheet>
  )
}

function AddToListSheet({ open, data, onClose, onNewItem }: { open: boolean; data: HouseholdData; onClose: () => void; onNewItem: () => void }) {
  const onList = new Set(data.list.map((e) => e.itemId))
  const candidates: Item[] = data.items.filter((i) => !i.archived && !onList.has(i.id))
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add to List"
      leading={
        <Button variant="plain" onClick={onClose}>
          Done
        </Button>
      }
    >
      {candidates.length > 0 && (
        <InsetGroup header="From your pantry">
          {candidates.map((i) => (
            <Cell key={i.id} title={i.name} subtitle={i.brand ?? undefined} trailing={<Plus size={20} strokeWidth={2.4} className="text-tint" />} onClick={() => void data.setOverride(i.id, 'pin')} />
          ))}
        </InsetGroup>
      )}
      <InsetGroup>
        <Cell
          title="Something New…"
          tone="tint"
          onClick={() => {
            onClose()
            onNewItem()
          }}
        />
      </InsetGroup>
      {candidates.length === 0 && <p className="-mt-4 px-4 text-footnote text-label-2">Everything you track is already on the list.</p>}
    </Sheet>
  )
}


