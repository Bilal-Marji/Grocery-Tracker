import { useState, type FormEvent } from 'react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { playSound } from '../lib/sound'
import { WEEKDAY_NAMES } from '../domain/schedule'
import { Button } from '../ui/ios/Button'
import { InlineError } from '../ui/ios/Feedback'
import { Cell, InsetGroup, PickerCell, StepperCell, TextFieldCell } from '../ui/ios/List'
import { LargeTitleScreen } from '../ui/ios/Screen'
import { createHousehold } from './api'
import { clearPendingInvite, pendingInviteCode } from './inviteLink'
import { JoinForm, WaitingCard, useMyJoinRequest } from './JoinRequest'

/**
 * Shown after sign-in when the person is not in a household yet: ask to join with a code (and wait
 * for approval), or create one.
 */
export function HouseholdSetup({
  client,
  onDone,
  onSignOut,
  inviteCode,
}: {
  client: Client
  onDone: () => void
  onSignOut: () => void
  /** Overrides the code from the URL or storage (used by the dev preview). */
  inviteCode?: string
}) {
  const [initialCode] = useState(() => inviteCode ?? pendingInviteCode() ?? '')
  const [mode, setMode] = useState<'join' | 'create'>(initialCode ? 'join' : 'create')

  const signOut = (
    <Button variant="plain" onClick={onSignOut}>
      Sign Out
    </Button>
  )
  const done = () => {
    clearPendingInvite()
    onDone()
  }
  // Approved (or declined): reload, which opens the household if they're in.
  const { request, reload, cancel } = useMyJoinRequest(client, onDone)

  if (request === undefined) return <LargeTitleScreen title="Join a Household" trailing={signOut}>{null}</LargeTitleScreen>
  if (request) {
    return (
      <LargeTitleScreen title="Almost There" trailing={signOut}>
        <WaitingCard request={request} onCancel={cancel} />
      </LargeTitleScreen>
    )
  }
  return mode === 'join' ? (
    <LargeTitleScreen title="Join a Household" trailing={signOut}>
      <JoinForm
        client={client}
        initialCode={initialCode}
        onRequested={() => {
          clearPendingInvite()
          void reload()
        }}
      />
      <Button variant="plain" onClick={() => setMode('create')}>
        Create a Household Instead
      </Button>
    </LargeTitleScreen>
  ) : (
    <LargeTitleScreen title="Welcome Home" subtitle="Let's set up your household. Takes ten seconds." trailing={signOut}>
      <CreateForm client={client} onDone={done} />
      <InsetGroup header="Got an invite?">
        <Cell title="Join with a Code" tone="tint" onClick={() => setMode('join')} />
      </InsetGroup>
    </LargeTitleScreen>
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
