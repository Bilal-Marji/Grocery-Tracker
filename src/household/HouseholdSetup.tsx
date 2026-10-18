import { useEffect, useState, type FormEvent } from 'react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { playSound } from '../lib/sound'
import { WEEKDAY_NAMES } from '../domain/schedule'
import { Button } from '../ui/ios/Button'
import { InlineError } from '../ui/ios/Feedback'
import { Avatar } from '../ui/ios/IconTile'
import { InsetGroup, PickerCell, StepperCell, TextFieldCell } from '../ui/ios/List'
import { LargeTitleScreen, LaunchScreen } from '../ui/ios/Screen'
import { acceptInvite, createHousehold, fetchPendingInvites, type PendingInvite } from './api'

/** Shown after sign-in when the person is not in a household yet: join an invite, or create one. */
export function HouseholdSetup({ client, onDone, onSignOut }: { client: Client; onDone: () => void; onSignOut: () => void }) {
  const [invites, setInvites] = useState<PendingInvite[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    fetchPendingInvites(client)
      .then(setInvites)
      .catch((e: unknown) => {
        setInvites([])
        setLoadError(friendlyError(e))
      })
  }, [client])

  if (invites === null) return <LaunchScreen />

  const invite = invites[0]
  const signOut = (
    <Button variant="plain" onClick={onSignOut}>
      Sign Out
    </Button>
  )
  return invite ? (
    <LargeTitleScreen title="You're Invited" trailing={signOut}>
      <JoinForm client={client} invite={invite} onDone={onDone} />
    </LargeTitleScreen>
  ) : (
    <LargeTitleScreen title="Welcome Home" subtitle="Let's set up your household. Takes ten seconds." trailing={signOut}>
      <InlineError message={loadError} />
      <CreateForm client={client} onDone={onDone} />
    </LargeTitleScreen>
  )
}

function JoinForm({ client, invite, onDone }: { client: Client; invite: PendingInvite; onDone: () => void }) {
  const [displayName, setDisplayName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inviter = invite.invitedByName ?? 'Someone'

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await acceptInvite(client, invite.householdId, displayName.trim())
      playSound('success')
      onDone()
    } catch (err) {
      setError(friendlyError(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-8">
      <div className="flex items-center gap-3 rounded-group bg-surface px-4 py-4">
        <Avatar name={inviter} seed={inviter} size={44} />
        <p>
          <strong className="font-semibold">{inviter}</strong> wants you in <strong className="font-semibold">{invite.householdName}</strong>.
          Join to share one grocery list.
        </p>
      </div>
      <InsetGroup header="About you" footer="This is how you'll show up to everyone else at home.">
        <TextFieldCell
          label="Your Name"
          autoComplete="given-name"
          placeholder="First name"
          required
          maxLength={40}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
      </InsetGroup>
      <InlineError message={error} />
      <Button type="submit" busy={busy} busyLabel="Joining…">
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
      await createHousehold(client, { name: name.trim(), displayName: displayName.trim(), timezone, peopleCount, shoppingDow })
      playSound('success')
      onDone()
    } catch (err) {
      setError(friendlyError(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-8">
      <InsetGroup header="Household" footer="Trips start whenever you tap Start. The shopping day is just your usual one.">
        <TextFieldCell label="Name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <StepperCell
          label="People Eating"
          value={peopleCount}
          min={1}
          max={12}
          onChange={setPeopleCount}
        />
        <PickerCell
          label="Shopping Day"
          value={shoppingDow}
          options={WEEKDAY_NAMES.map((day, i) => ({ value: i, label: day }))}
          onChange={setShoppingDow}
        />
      </InsetGroup>
      <InsetGroup header="About you" footer={`Time zone: ${timezone.replace(/_/g, ' ')}`}>
        <TextFieldCell
          label="Your Name"
          autoComplete="given-name"
          placeholder="First name"
          required
          maxLength={40}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
      </InsetGroup>
      <InlineError message={error} />
      <Button type="submit" busy={busy} busyLabel="Setting Up…">
        Create Household
      </Button>
    </form>
  )
}
