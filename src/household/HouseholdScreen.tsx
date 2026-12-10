import { useCallback, useState, type FormEvent } from 'react'
import { LogOut, UserPlus } from 'lucide-react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { WEEKDAY_NAMES } from '../domain/schedule'
import { Button } from '../ui/ios/Button'
import { InlineError } from '../ui/ios/Feedback'
import { Avatar, IconTile } from '../ui/ios/IconTile'
import { Cell, InsetGroup, SwitchCell, TextFieldCell } from '../ui/ios/List'
import { playSound, setSoundsEnabled, soundsEnabled } from '../lib/sound'
import { LargeTitleScreen } from '../ui/ios/Screen'
import { cancelInvite, inviteMember, type Membership } from './api'
import type { MembersState } from './useMembers'
import { SettingsSheets, type SettingsSheet } from './SettingsSheets'

export function HouseholdScreen({
  client,
  userId,
  membership,
  members,
  onSignOut,
  onMembershipChanged,
}: {
  client: Client
  userId: string
  membership: Membership
  members: MembersState
  onSignOut: () => void
  /** Reload the signed-in user's membership after settings, role or household changes. */
  onMembershipChanged?: () => void
}) {
  const isOwner = membership.role === 'owner'
  const [inviting, setInviting] = useState(false)
  const [sheet, setSheet] = useState<SettingsSheet | null>(null)
  const closeSheet = useCallback(() => setSheet(null), [])
  const editHousehold = isOwner ? () => setSheet({ kind: 'household' }) : undefined

  return (
    <LargeTitleScreen title="Household" bottomInset>
      <InsetGroup>
        <Cell title="Name" detail={membership.householdName} chevron={isOwner} onClick={editHousehold} />
        <Cell title="People Eating" detail={membership.peopleCount} chevron={isOwner} onClick={editHousehold} />
        <Cell title="Shopping Day" detail={WEEKDAY_NAMES[membership.shoppingDow]} chevron={isOwner} onClick={editHousehold} />
      </InsetGroup>

      <InsetGroup
        header="Members"
        footer={
          isOwner
            ? 'No email gets sent. Make their login in Supabase first, invite that same email here, and they tap Join when they sign in.'
            : undefined
        }
      >
        {(members.members ?? []).map((m) => (
          <Cell
            key={m.userId}
            leading={<Avatar name={m.displayName} seed={m.userId} size={32} />}
            title={m.userId === userId ? `${m.displayName} (You)` : m.displayName}
            detail={m.role === 'owner' ? 'Owner' : 'Member'}
            chevron={isOwner && m.userId !== userId}
            onClick={isOwner && m.userId !== userId ? () => setSheet({ kind: 'member', member: m }) : undefined}
          />
        ))}
        {members.invites.map((email) => (
          <Cell
            key={email}
            leading={<IconTile icon={UserPlus} color="gray" size={32} />}
            title={<span data-selectable>{email}</span>}
            subtitle="Invited, waiting to join"
            trailing={
              <Button
                variant="destructive"
                onClick={() =>
                  void cancelInvite(client, membership.householdId, email)
                    .then(members.reload)
                    .catch(() => undefined)
                }
              >
                Cancel
              </Button>
            }
          />
        ))}
        {isOwner && !inviting && (
          <Cell
            leading={<IconTile icon={UserPlus} color="green" size={32} />}
            title="Invite Someone"
            tone="tint"
            onClick={() => setInviting(true)}
          />
        )}
      </InsetGroup>
      <InlineError message={members.error} />

      {isOwner && inviting && (
        <InviteForm
          client={client}
          householdId={membership.householdId}
          userId={userId}
          onDone={() => {
            setInviting(false)
            void members.reload()
          }}
          onCancel={() => setInviting(false)}
        />
      )}

      <SoundsGroup />

      <InsetGroup header="Account">
        <Cell title="Your Name" detail={membership.displayName} chevron onClick={() => setSheet({ kind: 'name' })} />
        <Cell title="Change Password" chevron onClick={() => setSheet({ kind: 'password' })} />
        <Cell title="Leave Household" tone="destructive" onClick={() => setSheet({ kind: 'leave' })} />
        <Cell title="Delete Account" tone="destructive" onClick={() => setSheet({ kind: 'delete' })} />
      </InsetGroup>

      <SettingsSheets
        sheet={sheet}
        onClose={closeSheet}
        client={client}
        userId={userId}
        membership={membership}
        onMembersChanged={() => void members.reload()}
        onMembershipChanged={onMembershipChanged}
        onSignOut={onSignOut}
      />

      <InsetGroup>
        <button
          type="button"
          onPointerDown={() => playSound('tap')}
          onClick={onSignOut}
          className="flex min-h-11 w-full items-center justify-center gap-2 py-2.5 text-red-text active:bg-surface-pressed"
        >
          <LogOut aria-hidden size={18} strokeWidth={2.2} />
          Sign Out
        </button>
      </InsetGroup>
    </LargeTitleScreen>
  )
}

/** Per-phone setting: stored on this device only, like the iOS keyboard-clicks switch. */
function SoundsGroup() {
  const [on, setOn] = useState(soundsEnabled)
  return (
    <InsetGroup footer="Just for this phone. Sounds follow your silent switch.">
      <SwitchCell
        label="Click Sounds"
        checked={on}
        onChange={(next) => {
          setSoundsEnabled(next)
          setOn(next)
          if (next) playSound('select')
        }}
      />
    </InsetGroup>
  )
}

function InviteForm({
  client,
  householdId,
  userId,
  onDone,
  onCancel,
}: {
  client: Client
  householdId: string
  userId: string
  onDone: () => void
  onCancel: () => void
}) {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await inviteMember(client, householdId, email, userId)
      playSound('success')
      onDone()
    } catch (err) {
      setError(friendlyError(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-8">
      <InsetGroup header="Invite someone">
        <TextFieldCell
          label="Email"
          type="email"
          inputMode="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="their@email.com"
          autoFocus
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </InsetGroup>
      <InlineError message={error} />
      <div className="flex flex-col gap-2">
        <Button type="submit" busy={busy} busyLabel="Inviting…">
          Invite
        </Button>
        <Button variant="plain" onClick={onCancel}>
          Not Now
        </Button>
      </div>
    </form>
  )
}
