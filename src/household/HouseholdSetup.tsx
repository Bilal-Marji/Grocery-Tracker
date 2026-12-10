import { useEffect, useState, type FormEvent } from 'react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { playSound } from '../lib/sound'
import { WEEKDAY_NAMES } from '../domain/schedule'
import { Button } from '../ui/ios/Button'
import { InlineError } from '../ui/ios/Feedback'
import { Avatar } from '../ui/ios/IconTile'
import { Cell, InsetGroup, PickerCell, StepperCell, TextFieldCell } from '../ui/ios/List'
import { LargeTitleScreen } from '../ui/ios/Screen'
import { createHousehold, joinWithCode, previewInvite, type InvitePreview } from './api'
import { clearPendingInvite, isValidCode, normalizeCode, pendingInviteCode } from './inviteLink'

/** Shown after sign-in when the person is not in a household yet: join with a code, or create one. */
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
  return mode === 'join' ? (
    <LargeTitleScreen title="Join a Household" trailing={signOut}>
      <JoinForm client={client} initialCode={initialCode} onDone={done} />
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

function JoinForm({ client, initialCode, onDone }: { client: Client; initialCode: string; onDone: () => void }) {
  const [code, setCode] = useState(initialCode)
  const [preview, setPreview] = useState<InvitePreview | null | undefined>(undefined)
  const [displayName, setDisplayName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const normalized = normalizeCode(code)
  const complete = isValidCode(normalized)

  useEffect(() => {
    if (!complete) {
      setPreview(undefined)
      return
    }
    let live = true
    previewInvite(client, normalized)
      .then((p) => live && setPreview(p))
      .catch(() => live && setPreview(null))
    return () => {
      live = false
    }
  }, [client, normalized, complete])

  const inviter = preview?.invitedByName ?? 'Someone'

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await joinWithCode(client, normalized, displayName.trim())
      playSound('success')
      onDone()
    } catch (err) {
      setError(friendlyError(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-8">
      <InsetGroup
        header="Invite code"
        footer={complete && preview === null ? 'That code is not valid or has expired. Ask for a new one.' : 'Eight letters and numbers, from the invite link.'}
      >
        <TextFieldCell
          label="Code"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          placeholder="ABCD2345"
          required
          maxLength={12}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
      </InsetGroup>
      {preview && (
        <div className="flex items-center gap-3 rounded-group bg-surface px-4 py-4">
          <Avatar name={inviter} seed={inviter} size={44} />
          <p>
            <strong className="font-semibold">{inviter}</strong> invited you to{' '}
            <strong className="font-semibold">{preview.householdName}</strong>. Join to share one grocery list.
          </p>
        </div>
      )}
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
      <Button type="submit" busy={busy} busyLabel="Joining…" disabled={!preview}>
        {preview ? `Join ${preview.householdName}` : 'Join'}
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
