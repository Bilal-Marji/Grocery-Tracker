import { ListChecks, Refrigerator, ShoppingCart, Users } from 'lucide-react'
import { addDays, daysBetween, localDateIn, nextShoppingDate } from '../domain/schedule'
import type { HouseholdData } from '../data/useHouseholdData'
import type { Item } from '../data/model'
import { CheckRow } from '../pantry/Prediction'
import { InsetGroup } from '../ui/ios/List'
import { Button } from '../ui/ios/Button'
import { Avatar } from '../ui/ios/IconTile'
import { LargeTitleScreen } from '../ui/ios/Screen'
import { SummaryCard } from '../ui/ios/SummaryCard'
import type { Membership } from './api'
import type { MembersState } from './useMembers'

function formatDay(iso: string, options: Intl.DateTimeFormatOptions): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { ...options, timeZone: 'UTC' })
}

function tripHeadline(today: string, trip: string): string {
  const days = daysBetween(today, trip)
  if (days === 0) return "It's shopping day!"
  if (days === 1) return 'Tomorrow'
  return formatDay(trip, { weekday: 'long' })
}

function tripDetail(today: string, trip: string): string {
  const days = daysBetween(today, trip)
  if (days === 0) return 'Your usual day to shop'
  const date = formatDay(trip, { month: 'long', day: 'numeric' })
  if (days === 1) return `${date} · one more sleep`
  return `${date} · in ${days} days`
}

export function TodayScreen({
  membership,
  members,
  data,
  tickedCount,
  onOpenHousehold,
  onOpenList,
  onOpenPantry,
  onStartTrip,
  onOpenItem,
  onLogged,
}: {
  membership: Membership
  members: MembersState
  data: HouseholdData | null
  tickedCount: number
  onOpenHousehold: () => void
  onOpenList: () => void
  onOpenPantry: () => void
  onStartTrip: () => void
  onOpenItem: (item: Item) => void
  onLogged: (message: string, eventId: string | null | (string | null)[]) => void
}) {
  const today = localDateIn(membership.timezone)
  const trip = nextShoppingDate(today, membership.shoppingDow)
  const following = nextShoppingDate(addDays(trip, 1), membership.shoppingDow)
  const people = members.members ?? []
  const shopping = Boolean(data?.trip?.startedAt)
  const store = data?.trip?.storeId ? data.storeById.get(data.trip.storeId)?.name : null

  const active = data?.items.filter((i) => !i.archived) ?? []
  const out = active.filter((i) => data?.forecasts.get(i.id)?.status === 'out')
  const low = active.filter((i) => data?.forecasts.get(i.id)?.status === 'low')
  const listCount = data?.list.length ?? 0
  const soonCount = data?.list.filter((e) => e.reason === 'soon').length ?? 0

  return (
    <LargeTitleScreen title="Today" subtitle={formatDay(today, { weekday: 'long', month: 'long', day: 'numeric' })} bottomInset>
      <p className="-mt-4 px-1 text-body">
        Hi {membership.displayName}! <span className="text-label-2">Here's how things look at {membership.householdName}.</span>
      </p>

      {shopping ? (
        <SummaryCard icon={ShoppingCart} label="Shopping Now" note={store ?? undefined} onClick={onOpenList}>
          <div>
            <p className="text-title1 font-bold tabular">
              {tickedCount} of {listCount}
            </p>
            <p className="text-subhead text-label-2">in the cart so far. Tap to keep going.</p>
          </div>
        </SummaryCard>
      ) : (
        <SummaryCard icon={ShoppingCart} label="Next Trip">
          <div>
            <p className="text-title1 font-bold">{tripHeadline(today, trip)}</p>
            <p className="text-subhead text-label-2">{tripDetail(today, trip)}</p>
          </div>
          {data && (
            <div className="pt-1">
              <Button variant={daysBetween(today, trip) === 0 ? 'filled' : 'tinted'} onClick={onStartTrip}>
                Start Trip
              </Button>
            </div>
          )}
          <p className="border-t border-separator pt-2.5 text-footnote text-label-2">
            {daysBetween(today, trip) === 0
              ? `Not going today? The next one is ${formatDay(following, { weekday: 'long', month: 'short', day: 'numeric' })}.`
              : 'Trips start whenever you tap Start, so a midweek run works too.'}
          </p>
        </SummaryCard>
      )}

      {data && data.checks.length > 0 && (
        <InsetGroup header="Quick check" footer="The app isn't sure about these. Your answers make the predictions better.">
          {data.checks.map((id) => {
            const item = data.itemById.get(id)
            return item ? <CheckRow key={id} item={item} forecast={data.forecasts.get(id)} data={data} onOpen={() => onOpenItem(item)} onLogged={onLogged} /> : null
          })}
        </InsetGroup>
      )}

      <SummaryCard icon={ListChecks} label="Grocery List" note={soonCount ? <span className="font-semibold text-orange-text">{soonCount} to buy soon</span> : undefined} onClick={onOpenList}>
        <div>
          <p className="text-title1 font-bold tabular">{listCount === 0 ? 'All set' : `${listCount} to get`}</p>
          <p className="truncate text-subhead text-label-2">
            {listCount === 0
              ? "Nothing's running low right now."
              : data?.list
                  .slice(0, 4)
                  .map((e) => data.itemById.get(e.itemId)?.name)
                  .filter(Boolean)
                  .join(', ') + (listCount > 4 ? '…' : '')}
          </p>
        </div>
      </SummaryCard>

      <SummaryCard icon={Refrigerator} label="Pantry" accent="orange" onClick={onOpenPantry}>
        {active.length === 0 ? (
          <div>
            <p className="text-headline font-semibold">Nothing tracked yet</p>
            <p className="text-subhead text-label-2">Add your staples and we'll keep an eye on what's running low, so nobody has to check the fridge.</p>
          </div>
        ) : (
          <div className="flex gap-6">
            <div>
              <p className="text-title1 font-bold text-red-text tabular">{out.length}</p>
              <p className="text-subhead text-label-2">all gone</p>
            </div>
            <div>
              <p className="text-title1 font-bold text-orange-text tabular">{low.length}</p>
              <p className="text-subhead text-label-2">running low</p>
            </div>
            <div>
              <p className="text-title1 font-bold tabular">{active.length - out.length - low.length}</p>
              <p className="text-subhead text-label-2">fine</p>
            </div>
          </div>
        )}
      </SummaryCard>

      <SummaryCard icon={Users} label="Household" accent="blue" onClick={onOpenHousehold}>
        <div className="flex items-center gap-3">
          <div className="flex -space-x-2">
            {people.slice(0, 4).map((m) => (
              <span key={m.userId} className="rounded-full ring-2 ring-surface">
                <Avatar name={m.displayName} seed={m.userId} size={32} />
              </span>
            ))}
          </div>
          <p className="min-w-0 flex-1 truncate text-subhead text-label-2">
            {people.length === 0 ? 'Loading…' : people.length === 1 ? 'Just you so far. Invite the others!' : people.map((m) => m.displayName).join(', ')}
          </p>
        </div>
      </SummaryCard>
    </LargeTitleScreen>
  )
}
