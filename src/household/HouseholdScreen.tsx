import { useState } from 'react'
import { LogOut, Share, UserPlus } from 'lucide-react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { WEEKDAY_NAMES } from '../domain/schedule'
import { Button } from '../ui/ios/Button'
import { InlineError } from '../ui/ios/Feedback'
import { Avatar, IconTile } from '../ui/ios/IconTile'
import { Cell, InsetGroup, SwitchCell } from '../ui/ios/List'
import { playSound, setSoundsEnabled, soundsEnabled } from '../lib/sound'
import { LargeTitleScreen } from '../ui/ios/Screen'
import { createInviteCode, revokeInviteCode, type Membership } from './api'
import { inviteLink } from './inviteLink'
import type { MembersState } from './useMembers'

export function HouseholdScreen({
  client,
  userId,
  membership,
  members,
  onSignOut,
}: {
  client: Client
  userId: string
  membership: Membership
  members: MembersState
  onSignOut: () => void
}) {
  const [inviteBusy, setInviteBusy] = useState(false)
  const [inviteError, setInviteError] = useState<string | null>(null)

  async function invite() {
    setInviteBusy(true)
    setInviteError(null)
    try {
      const code = await createInviteCode(client, membership.householdId)
      await members.reload()
      await shareInvite(code, membership.householdName)
    } catch (err) {
      setInviteError(friendlyError(err))
    } finally {
      setInviteBusy(false)
    }
  }

  return (
    <LargeTitleScreen title="Household" bottomInset>
      <InsetGroup>
        <Cell title="Name" detail={membership.householdName} />
        <Cell title="People Eating" detail={membership.peopleCount} />
        <Cell title="Shopping Day" detail={WEEKDAY_NAMES[membership.shoppingDow]} />
      </InsetGroup>

      <InsetGroup
        header="Members"
        footer="Invite codes work for 7 days and anyone with one can join, so share them only with your household."
      >
        {(members.members ?? []).map((m) => (
          <Cell
            key={m.userId}
            leading={<Avatar name={m.displayName} seed={m.userId} size={32} />}
            title={m.userId === userId ? `${m.displayName} (You)` : m.displayName}
            detail={m.role === 'owner' ? 'Owner' : 'Member'}
          />
        ))}
        {members.invites.map((inv) => (
          <Cell
            key={inv.code}
            leading={<IconTile icon={Share} color="gray" size={32} />}
            title={
              <button
                type="button"
                className="font-mono tracking-wider"
                onClick={() => void shareInvite(inv.code, membership.householdName).catch(() => undefined)}
              >
                {inv.code}
              </button>
            }
            subtitle={`Invite code, expires ${new Date(inv.expiresAt).toLocaleDateString()}`}
            trailing={
              <Button
                variant="destructive"
                onClick={() =>
                  void revokeInviteCode(client, inv.code)
                    .then(members.reload)
                    .catch((err: unknown) => setInviteError(friendlyError(err)))
                }
              >
                Revoke
              </Button>
            }
          />
        ))}
        <Cell
          leading={<IconTile icon={UserPlus} color="green" size={32} />}
          title={inviteBusy ? 'Making a Code…' : 'Invite Someone'}
          tone="tint"
          onClick={inviteBusy ? undefined : () => void invite()}
        />
      </InsetGroup>
      <InlineError message={members.error ?? inviteError} />
      <SoundsGroup />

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

/** Opens the share sheet with the code and link; falls back to copying them. */
async function shareInvite(code: string, householdName: string): Promise<void> {
  const url = inviteLink(code)
  const text = `Join ${householdName} on our grocery list. Code: ${code}`
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: `Join ${householdName}`, text, url })
      return
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
    }
  }
  await navigator.clipboard.writeText(`${text}\n${url}`)
  window.alert(`Copied the invite link:\n${url}`)
}