import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { WEEKDAY_NAMES, localDateIn, nextShoppingDate, relativeDayLabel } from '../domain/schedule'
import { Row, Screen, Section } from '../ui/Screen'
import { Button, ErrorNote, TextField } from '../ui/controls'
import { cancelInvite, fetchInvites, fetchMembers, inviteMember, type Member, type Membership } from './api'

// Phase 0 home: proves sign-in, household data and RLS work end to end on a real iPhone.
// Inventory, quick logging and the living grocery list replace the placeholder in Phase 1.
export function HomeScreen({
  client,
  userId,
  membership,
  onSignOut,
}: {
  client: Client
  userId: string
  membership: Membership
  onSignOut: () => void
}) {
  const today = localDateIn(membership.timezone)
  const nextTrip = nextShoppingDate(today, membership.shoppingDow)
  const tripLabel = new Date(`${nextTrip}T12:00:00Z`).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })

  return (
    <Screen title={membership.householdName} action={<Button variant="plain" onClick={onSignOut}>Sign out</Button>}>
      <p className="-mt-3 px-1 text-stone-500">Hi {membership.displayName}.</p>

      <Section label="Next shopping trip" footer={`Regular day: ${WEEKDAY_NAMES[membership.shoppingDow]}`}>
        <Row>
          <span className="flex-1 font-medium">{tripLabel}</span>
          <span className="text-stone-500">{relativeDayLabel(today, nextTrip)}</span>
        </Row>
      </Section>

      <Section label="Coming next">
        <Row>
          <span className="text-stone-600 dark:text-stone-300">
            Inventory, one-tap logging and the automatic grocery list arrive in the next milestone.
          </span>
        </Row>
      </Section>

      <MembersSection client={client} userId={userId} membership={membership} />
    </Screen>
  )
}

function MembersSection({ client, userId, membership }: { client: Client; userId: string; membership: Membership }) {
  const [members, setMembers] = useState<Member[]>([])
  const [invites, setInvites] = useState<string[]>([])
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isOwner = membership.role === 'owner'

  const load = useCallback(async () => {
    try {
      setMembers(await fetchMembers(client, membership.householdId))
      if (isOwner) setInvites(await fetchInvites(client, membership.householdId))
    } catch (e) {
      setError(friendlyError(e))
    }
  }, [client, membership.householdId, isOwner])

  useEffect(() => {
    void load()
  }, [load])

  async function onInvite(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await inviteMember(client, membership.householdId, email, userId)
      setEmail('')
      await load()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  async function onCancel(inviteEmail: string) {
    setError(null)
    try {
      await cancelInvite(client, membership.householdId, inviteEmail)
      await load()
    } catch (err) {
      setError(friendlyError(err))
    }
  }

  return (
    <>
      <Section label="Household members">
        {members.map((m) => (
          <Row key={m.userId}>
            <span className="flex-1">
              {m.displayName}
              {m.userId === userId && <span className="text-stone-400"> (you)</span>}
            </span>
            <span className="text-sm text-stone-500 capitalize">{m.role}</span>
          </Row>
        ))}
        {invites.map((inviteEmail) => (
          <Row key={inviteEmail}>
            <span className="flex-1 truncate text-stone-500">{inviteEmail} (invited)</span>
            <Button variant="danger" onClick={() => void onCancel(inviteEmail)}>
              Cancel
            </Button>
          </Row>
        ))}
      </Section>

      {isOwner && (
        <form onSubmit={onInvite} className="flex flex-col gap-3">
          <Section
            label="Invite someone"
            footer="No email is sent. Create their login in Supabase (Authentication > Users), invite the same email here, and they will see the invitation when they sign in."
          >
            <TextField
              label="Email"
              type="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Section>
          <ErrorNote message={error} />
          <Button type="submit" variant="secondary" busy={busy}>
            Invite
          </Button>
        </form>
      )}
      {!isOwner && <ErrorNote message={error} />}
    </>
  )
}
