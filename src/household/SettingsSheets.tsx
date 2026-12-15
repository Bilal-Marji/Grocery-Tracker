import { useState, type FormEvent, type ReactNode } from 'react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { playSound } from '../lib/sound'
import { WEEKDAY_NAMES } from '../domain/schedule'
import { Button } from '../ui/ios/Button'
import { InlineError } from '../ui/ios/Feedback'
import { Cell, InsetGroup, PickerCell, StepperCell, TextFieldCell } from '../ui/ios/List'
import { Sheet } from '../ui/ios/Sheet'
import type { Member, Membership } from './api'
import { JoinForm } from './JoinRequest'
import {
  MIN_PASSWORD_LENGTH,
  changePassword,
  deleteMyAccount,
  leaveHousehold,
  removeMember,
  setMemberRole,
  transferOwnership,
  updateDisplayName,
  updateHousehold,
} from './settingsApi'

export type SettingsSheet =
  | { kind: 'household' }
  | { kind: 'name' }
  | { kind: 'password' }
  | { kind: 'member'; member: Member }
  | { kind: 'leave' }
  | { kind: 'delete' }
  /** Ask to join another household; `alone` when this person is the only one in their current one. */
  | { kind: 'join'; alone: boolean }

const TITLES: Record<SettingsSheet['kind'], string> = {
  household: 'Edit Household',
  name: 'Your Name',
  password: 'Change Password',
  member: 'Member',
  leave: 'Leave Household',
  delete: 'Delete Account',
  join: 'Join Another Household',
}

/**
 * All household and account sheets, driven by one `sheet` value. The last sheet stays rendered
 * while it slides away so the exit animation has content.
 */
export function SettingsSheets({
  sheet,
  onClose,
  client,
  userId,
  membership,
  onMembersChanged,
  onMembershipChanged,
  onJoinRequested,
  onSignOut,
}: {
  sheet: SettingsSheet | null
  onClose: () => void
  client: Client
  userId: string
  membership: Membership
  /** Reload the member list (names, roles). */
  onMembersChanged: () => void
  /** Reload the signed-in user's membership (household settings, role, or no household at all). */
  onMembershipChanged?: () => void
  /** A join request for another household was just filed. */
  onJoinRequested?: () => void
  onSignOut: () => void
}) {
  // Remember the last sheet (adjusting state during render) and count opens so each form starts fresh.
  const [last, setLast] = useState<SettingsSheet | null>(sheet)
  const [opens, setOpens] = useState(0)
  if (sheet && sheet !== last) {
    setLast(sheet)
    setOpens((n) => n + 1)
  }
  const shown = sheet ?? last

  const membershipChanged = () => {
    onMembersChanged()
    onMembershipChanged?.()
  }

  let body: ReactNode = null
  if (shown) {
    const common = { key: opens, onClose }
    switch (shown.kind) {
      case 'household':
        body = <HouseholdForm {...common} client={client} membership={membership} onSaved={membershipChanged} />
        break
      case 'name':
        body = <NameForm {...common} client={client} userId={userId} membership={membership} onSaved={membershipChanged} />
        break
      case 'password':
        body = <PasswordForm {...common} client={client} />
        break
      case 'member':
        body = <MemberActions {...common} client={client} myRole={membership.role} member={shown.member} onSaved={membershipChanged} />
        break
      case 'leave':
        body = <LeaveForm {...common} client={client} membership={membership} onSaved={membershipChanged} />
        break
      case 'delete':
        body = <DeleteForm {...common} client={client} onDeleted={onSignOut} />
        break
      case 'join':
        body = (
          <JoinForm
            key={opens}
            client={client}
            current={{ householdName: membership.householdName, alone: shown.alone }}
            onRequested={() => {
              onClose()
              onJoinRequested?.()
            }}
          />
        )
        break
    }
  }

  return (
    <Sheet
      open={sheet !== null}
      onClose={onClose}
      title={shown ? TITLES[shown.kind] : undefined}
      leading={
        <Button variant="plain" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      {body}
    </Sheet>
  )
}

/** Shared submit plumbing: busy flag, error message, success sound. */
function useSubmit(action: () => Promise<void>, onDone: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e?: FormEvent) => {
    e?.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await action()
      playSound('success')
      onDone()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, submit }
}

function HouseholdForm({
  client,
  membership,
  onSaved,
  onClose,
}: {
  client: Client
  membership: Membership
  onSaved: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(membership.householdName)
  const [peopleCount, setPeopleCount] = useState(membership.peopleCount)
  const [shoppingDow, setShoppingDow] = useState(membership.shoppingDow)
  const { busy, error, submit } = useSubmit(
    () => updateHousehold(client, membership.householdId, { name, peopleCount, shoppingDow }),
    () => {
      onClose()
      onSaved()
    },
  )
  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <InsetGroup footer="People eating helps estimate how fast things run out.">
        <TextFieldCell label="Name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <StepperCell label="People Eating" value={peopleCount} min={1} max={20} onChange={setPeopleCount} />
        <PickerCell
          label="Shopping Day"
          value={shoppingDow}
          options={WEEKDAY_NAMES.map((label, value) => ({ value, label }))}
          onChange={setShoppingDow}
        />
      </InsetGroup>
      <InlineError message={error} />
      <Button type="submit" busy={busy} busyLabel="Saving…" disabled={name.trim() === ''}>
        Save
      </Button>
    </form>
  )
}

function NameForm({
  client,
  userId,
  membership,
  onSaved,
  onClose,
}: {
  client: Client
  userId: string
  membership: Membership
  onSaved: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(membership.displayName)
  const { busy, error, submit } = useSubmit(
    () => updateDisplayName(client, membership.householdId, userId, name),
    () => {
      onClose()
      onSaved()
    },
  )
  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <InsetGroup footer="This is how the rest of your household sees you.">
        <TextFieldCell label="Name" required maxLength={40} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </InsetGroup>
      <InlineError message={error} />
      <Button type="submit" busy={busy} busyLabel="Saving…" disabled={name.trim() === ''}>
        Save
      </Button>
    </form>
  )
}

function PasswordForm({ client, onClose }: { client: Client; onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const mismatch = confirm !== '' && confirm !== password
  const { busy, error, submit } = useSubmit(async () => {
    if (password !== confirm) throw new Error('The two passwords do not match.')
    await changePassword(client, password)
  }, onClose)
  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <InsetGroup footer={`At least ${MIN_PASSWORD_LENGTH} characters, with letters and numbers.`}>
        <TextFieldCell
          label="New"
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          maxLength={72}
          required
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <TextFieldCell
          label="Confirm"
          type="password"
          autoComplete="new-password"
          maxLength={72}
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </InsetGroup>
      <InlineError message={error ?? (mismatch ? 'The two passwords do not match.' : null)} />
      <Button type="submit" busy={busy} busyLabel="Saving…" disabled={password.length < MIN_PASSWORD_LENGTH || mismatch}>
        Change Password
      </Button>
    </form>
  )
}

function MemberActions({
  client,
  myRole,
  member,
  onSaved,
  onClose,
}: {
  client: Client
  myRole: Membership['role']
  member: Member
  onSaved: () => void
  onClose: () => void
}) {
  const [confirming, setConfirming] = useState<'owner' | 'remove' | null>(null)
  const done = () => {
    onClose()
    onSaved()
  }
  const owner = useSubmit(() => transferOwnership(client, member.userId), done)
  const remove = useSubmit(() => removeMember(client, member.userId), done)
  const role = useSubmit(() => setMemberRole(client, member.userId, member.role === 'admin' ? 'member' : 'admin'), done)
  const isOwner = myRole === 'owner'
  return (
    <div className="flex flex-col gap-6">
      <InsetGroup
        header={member.displayName}
        footer={isOwner ? 'Admins approve people who ask to join, remove regular members and edit the household.' : undefined}
      >
        {isOwner && (
          <Cell
            title={role.busy ? 'Saving…' : member.role === 'admin' ? 'Remove Admin' : 'Make Admin'}
            tone="tint"
            onClick={role.busy ? undefined : () => void role.submit()}
          />
        )}
        {isOwner && <Cell title="Make Owner" tone="tint" onClick={() => setConfirming('owner')} />}
        <Cell title="Remove from Household" tone="destructive" onClick={() => setConfirming('remove')} />
      </InsetGroup>
      <InlineError message={owner.error ?? remove.error ?? role.error} />
      {confirming === 'owner' && (
        <ConfirmBlock
          text={`${member.displayName} becomes the owner and you become an admin. Only they can undo this.`}
          label="Make Owner"
          busy={owner.busy}
          onConfirm={() => void owner.submit()}
        />
      )}
      {confirming === 'remove' && (
        <ConfirmBlock
          text={`${member.displayName} loses access to this household. They can ask to join again with a code.`}
          label="Remove"
          destructive
          busy={remove.busy}
          onConfirm={() => void remove.submit()}
        />
      )}
    </div>
  )
}

function LeaveForm({
  client,
  membership,
  onSaved,
  onClose,
}: {
  client: Client
  membership: Membership
  onSaved: () => void
  onClose: () => void
}) {
  const { busy, error, submit } = useSubmit(
    () => leaveHousehold(client),
    () => {
      onClose()
      onSaved()
    },
  )
  const text =
    membership.role === 'owner'
      ? `You will lose access to ${membership.householdName}. An admin (or else the longest-standing member) becomes the owner. If you are the only member, the household and all its data are deleted.`
      : `You will lose access to ${membership.householdName}. You can ask to join again with an invite code.`
  return (
    <div className="flex flex-col gap-6">
      <ConfirmBlock text={text} label="Leave Household" destructive busy={busy} onConfirm={() => void submit()} />
      <InlineError message={error} />
    </div>
  )
}

const DELETE_WORD = 'DELETE'

function DeleteForm({ client, onDeleted }: { client: Client; onDeleted: () => void; onClose: () => void }) {
  const [typed, setTyped] = useState('')
  const { busy, error, submit } = useSubmit(() => deleteMyAccount(client), onDeleted)
  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <InsetGroup
        footer={`This removes you from your household and deletes your login for good. If you are the only member, the household and its data go too. Type ${DELETE_WORD} to confirm.`}
      >
        <TextFieldCell
          label="Confirm"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          placeholder={DELETE_WORD}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </InsetGroup>
      <InlineError message={error} />
      <Button type="submit" variant="destructive" busy={busy} busyLabel="Deleting…" disabled={typed.trim() !== DELETE_WORD}>
        Delete My Account
      </Button>
    </form>
  )
}

function ConfirmBlock({
  text,
  label,
  destructive = false,
  busy,
  onConfirm,
}: {
  text: string
  label: string
  destructive?: boolean
  busy: boolean
  onConfirm: () => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="px-4 text-subhead text-label-2">{text}</p>
      <Button variant={destructive ? 'destructive' : 'filled'} busy={busy} onClick={onConfirm}>
        {label}
      </Button>
    </div>
  )
}
