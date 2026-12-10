import { useState } from 'react'
import { CircleAlert, CircleMinus, CircleX, Plus, Refrigerator, Search, ShoppingBag } from 'lucide-react'
import type { HouseholdData } from '../data/useHouseholdData'
import { packageQty, type Item } from '../data/model'
import { LOCATION_LABEL, type Location } from '../domain/staples'
import { Button } from '../ui/ios/Button'
import { StatusIcon } from '../ui/ios/Controls'
import { AmountDetail } from './Prediction'
import { InlineError } from '../ui/ios/Feedback'
import { IconTile } from '../ui/ios/IconTile'
import { Cell, InsetGroup } from '../ui/ios/List'
import { LargeTitleScreen } from '../ui/ios/Screen'
import { SwipeRow } from '../ui/ios/SwipeRow'

const ORDER: Location[] = ['fridge', 'freezer', 'pantry', 'other']

export function PantryScreen({
  data,
  onOpenItem,
  onAddItem,
  onSetUpStaples,
  onLogged,
}: {
  data: HouseholdData
  onOpenItem: (item: Item) => void
  onAddItem: () => void
  onSetUpStaples: () => void
  onLogged: (message: string, eventId: string | null | (string | null)[]) => void
}) {
  const active = data.items.filter((i) => !i.archived)
  const outCount = active.filter((i) => data.forecasts.get(i.id)?.status === 'out').length
  const lowCount = active.filter((i) => data.forecasts.get(i.id)?.status === 'low').length
  const [query, setQuery] = useState('')
  const showSearch = active.length > 6
  const q = showSearch ? query.trim().toLowerCase() : ''
  const shown = q
    ? active.filter((i) => i.name.toLowerCase().includes(q) || (i.brand ?? '').toLowerCase().includes(q))
    : active

  const quick = async (item: Item, type: 'purchase' | 'empty' | 'low', message: string) => {
    const id = await data.logEvent(item.id, type, type === 'purchase' ? packageQty(item) : null)
    onLogged(message, id)
  }

  return (
    <LargeTitleScreen
      title="Pantry"
      subtitle={active.length ? `${active.length} items · ${outCount} gone · ${lowCount} running low` : undefined}
      trailing={
        <button
          type="button"
          aria-label="Add item"
          onClick={onAddItem}
          className="press -mr-2 flex size-11 items-center justify-center rounded-full text-tint"
        >
          <Plus size={26} strokeWidth={2.4} />
        </button>
      }
      bottomInset
    >
      <InlineError message={data.error} />

      {showSearch && (
        <div role="search" className="flex items-center gap-1.5 rounded-[10px] bg-fill px-2">
          <Search size={18} strokeWidth={2.2} className="shrink-0 text-label-2" aria-hidden />
          <input
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Search pantry"
            placeholder="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('')
            }}
            className="min-w-0 flex-1 appearance-none bg-transparent py-2 text-body text-label outline-none placeholder:text-label-2 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery('')}
              className="press -mr-1 flex size-9 shrink-0 items-center justify-center text-label-2"
            >
              <CircleX size={18} strokeWidth={2.2} />
            </button>
          )}
        </div>
      )}

      {q && shown.length === 0 && (
        <p className="px-4 py-6 text-center text-subhead text-label-2">No items match &ldquo;{query.trim()}&rdquo;</p>
      )}

      {data.ready && active.length === 0 && (
        <div className="flex flex-col items-center gap-4 rounded-group bg-surface px-6 py-8 text-center">
          <IconTile icon={Refrigerator} color="orange" size={56} />
          <div>
            <p className="text-title3 font-bold">Your pantry is empty</p>
            <p className="mt-1 text-subhead text-label-2">Add the things you buy every week and we'll keep track, so nobody has to run downstairs to check.</p>
          </div>
          <Button onClick={onSetUpStaples}>Set Up My Staples</Button>
          <Button variant="plain" onClick={onAddItem}>
            Add One Item
          </Button>
        </div>
      )}

      {ORDER.map((loc) => {
        const here = shown.filter((i) => i.location === loc)
        if (here.length === 0) return null
        return (
          <InsetGroup key={loc} header={LOCATION_LABEL[loc]}>
            {here.map((item) => {
              const forecast = data.forecasts.get(item.id)
              const status = forecast?.status ?? 'unknown'
              const store = item.storeId ? data.storeById.get(item.storeId)?.name : null
              return (
                <SwipeRow
                  key={item.id}
                  leading={[{ label: 'Bought', icon: ShoppingBag, color: 'bg-tint-button', onAction: () => void quick(item, 'purchase', `Added ${item.pkg?.label ?? 'one'} of ${item.name.toLowerCase()}`) }]}
                  trailing={[
                    { label: 'All Gone', icon: CircleMinus, color: 'bg-red', onAction: () => void quick(item, 'empty', `${item.name} is all gone`) },
                    { label: 'Low', icon: CircleAlert, color: 'bg-orange', onAction: () => void quick(item, 'low', `${item.name} is running low`) },
                  ]}
                >
                  <Cell
                    nested
                    leading={<StatusIcon status={status} />}
                    title={item.name}
                    subtitle={[item.brand, store].filter(Boolean).join(' · ') || undefined}
                    detail={<AmountDetail item={item} forecast={forecast} />}
                    chevron
                    onClick={() => onOpenItem(item)}
                  />
                </SwipeRow>
              )
            })}
          </InsetGroup>
        )
      })}

      {active.length > 0 && (
        <Button variant="plain" icon={<Plus size={20} strokeWidth={2.4} />} onClick={onAddItem} className="-mt-4 self-center">
          Add an Item
        </Button>
      )}

      {active.length > 0 && (
        <p className="-mt-4 px-4 text-center text-footnote text-label-2">Swipe left when something runs low or runs out, right when you buy it. Tap for more.</p>
      )}
    </LargeTitleScreen>
  )
}
