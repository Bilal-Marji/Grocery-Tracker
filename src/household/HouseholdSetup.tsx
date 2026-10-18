import { useEffect, useState, type FormEvent } from 'react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { WEEKDAY_NAMES } from '../domain/schedule'
import { Screen, Section } from '../ui/Screen'
import { Button, CenteredMessage, ErrorNote, SelectField, TextField } from '../ui/controls'
import { acceptInvite, createHousehold, fetchPendingInvites, type PendingInvite } from './api'

/** Shown after sign-in when the person is not in a household yet: join an invite, or create one. */
export function HouseholdSetup({ client, onDone, onSignOut }: { client: Client; onDone: () => void; onSignOut: () => void }) {
  const [invites, setInvites] = useState<PendingInvite[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchPendingInvites(client)
      .then(setInvites)
      .catch((e: unknown) => {
        setInvites([])
        setError(friendlyError(e))
      })
  }, [client])

  if (invites === null) return <CenteredMessage>Loading…</CenteredMessage>

  const invite = invites[0]
  return (
    <Screen title="Welcome" action={<Button variant="plain" onClick={onSignOut}>Sign out</Button>}>
      <ErrorNote message={error} />
      {invite ? (
        <JoinForm client={client} invite={invite} onDone={onDone} />
      ) : (
        <CreateForm client={client} onDone={onDone} />
      )}
    </Screen>
  )
}

function JoinForm({ client, invite, onDone }: { client: Client; invite: PendingInvite; onDone: () => void }) {
  const [displayName, setDisplayName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await acceptInvite(client, invite.householdId, displayName.trim())
      onDone()
    } catch (err) {
      setError(friendlyError(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <p className="px-1 text-stone-600 dark:text-stone-300">
        {invite.invitedByName ?? 'Someone'} invited you to <strong>{invite.householdName}</strong>.
      </p>
      <Section label="About you">
        <TextField
          label="Your name"
          autoComplete="given-name"
          required
          maxLength={40}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
      </Section>
      <ErrorNote message={error} />
      <Button type="submit" busy={busy}>
        Join {invite.householdName}
      </Button>
    </form>
  )
}

function CreateForm({ client, onDone }: { client: Client; onDone: () => void }) {
  const [name, setName] = useState('Home')
  const [displayName, setDisplayName] = useState('')
  const [peopleCount, setPeopleCount] = useState(4)
  const [shoppingDow, setShoppingDow] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await createHousehold(client, {
        name: name.trim(),
        displayName: displayName.trim(),
        timezone,
        peopleCount,
        shoppingDow,
      })
      onDone()
    } catch (err) {
      setError(friendlyError(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <p className="px-1 text-stone-600 dark:text-stone-300">
        Set up your household. You can invite the others once it exists.
      </p>
      <Section label="Household" footer={`Time zone: ${timezone}`}>
        <TextField label="Name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <SelectField
          label="People eating"
          value={peopleCount}
          onChange={(e) => setPeopleCount(Number(e.target.value))}
        >
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Shopping day"
          value={shoppingDow}
          onChange={(e) => setShoppingDow(Number(e.target.value))}
        >
          {WEEKDAY_NAMES.map((day, i) => (
            <option key={day} value={i}>
              {day}
            </option>
          ))}
        </SelectField>
      </Section>
      <Section label="About you">
        <TextField
          label="Your name"
          autoComplete="given-name"
          required
          maxLength={40}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
      </Section>
      <ErrorNote message={error} />
      <Button type="submit" busy={busy}>
        Create household
      </Button>
    </form>
  )
}
