import { Refrigerator, ShoppingCart, Users } from 'lucide-react'
import { addDays, daysBetween, localDateIn, nextShoppingDate } from '../domain/schedule'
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
  onOpenHousehold,
}: {
  membership: Membership
  members: MembersState
  onOpenHousehold: () => void
}) {
  const today = localDateIn(membership.timezone)
  const trip = nextShoppingDate(today, membership.shoppingDow)
  const following = nextShoppingDate(addDays(trip, 1), membership.shoppingDow)
  const people = members.members ?? []

  return (
    <LargeTitleScreen title="Today" subtitle={formatDay(today, { weekday: 'long', month: 'long', day: 'numeric' })} bottomInset>
      <p className="-mt-4 px-1 text-body">
        Hi {membership.displayName}! <span className="text-label-2">Here's how things look at {membership.householdName}.</span>
      </p>

      <SummaryCard icon={ShoppingCart} label="Next Trip">
        <div>
          <p className="text-title1 font-bold">{tripHeadline(today, trip)}</p>
          <p className="text-subhead text-label-2">{tripDetail(today, trip)}</p>
        </div>
        <p className="border-t border-separator pt-2.5 text-footnote text-label-2">
          {daysBetween(today, trip) === 0
            ? `Not going today? The next one is ${formatDay(following, { weekday: 'long', month: 'short', day: 'numeric' })}.`
            : 'Trips start whenever you tap Start, so a midweek run works too.'}
        </p>
      </SummaryCard>

      <SummaryCard icon={Refrigerator} label="Pantry" accent="orange">
        <div>
          <p className="text-headline font-semibold">Nothing tracked yet</p>
          <p className="text-subhead text-label-2">
            Soon you'll add your staples here, and we'll keep an eye on what's running low so nobody has to check the fridge.
          </p>
        </div>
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
            {people.length === 0
              ? 'Loading…'
              : people.length === 1
                ? 'Just you so far. Invite the others!'
                : people.map((m) => m.displayName).join(', ')}
          </p>
        </div>
      </SummaryCard>
    </LargeTitleScreen>
  )
}
