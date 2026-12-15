import { useCallback, useState } from 'react'
import { LogOut, Share, UserPlus } from 'lucide-react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { WEEKDAY_NAMES } from '../domain/schedule'
import { Button } from '../ui/ios/Button'
import { InlineError } from '../ui/ios/Feedback'
import { Avatar, IconTile } from '../ui/ios/IconTile'
import { Cell, InsetGroup, SwitchCell } from '../ui/ios/List'
import { playSound, setSoundsEnabled, soundsEnabled } from '../lib/sound'
import { appReducesMotion, setAppReducesMotion, useSystemReducesMotion } from '../lib/motion'
import { LargeTitleScreen } from '../ui/ios/Screen'
import { answerJoinRequest, createInviteCode, isAdminRole, revokeInviteCode, type Member, type Membership, type Role } from './api'
import { WaitingCard, useMyJoinRequest } from './JoinRequest'
import { inviteLink } from './inviteLink'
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
  const isAdmin = isAdminRole(membership.role)
  const [sheet, setSheet] = useState<SettingsSheet | null>(null)
  const closeSheet = useCallback(() => setSheet(null), [])
  const editHousehold = isAdmin ? () => setSheet({ kind: 'household' }) : undefined
  // A request to join another household: when it's approved, this person moves, so reload.
  const myRequest = useMyJoinRequest(client, onMembershipChanged)
  const [answering, setAnswering] = useState<string | null>(null)
  // The server won't let an owner with other people in the household move elsewhere.
  const ownsShared = membership.role === 'owner' && (members.members?.length ?? 1) > 1

  async function answer(id: string, approve: boolean) {
    setAnswering(id)
    setInviteError(null)
    try {
      await answerJoinRequest(client, id, approve)
      playSound(approve ? 'success' : 'select')
    } catch (err) {
      setInviteError(friendlyError(err))
    } finally {
      setAnswering(null)
      await members.reload()
    }
  }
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
        <Cell title="Name" detail={membership.householdName} chevron={isAdmin} onClick={editHousehold} />
        <Cell title="People Eating" detail={membership.peopleCount} chevron={isAdmin} onClick={editHousehold} />
        <Cell title="Shopping Day" detail={WEEKDAY_NAMES[membership.shoppingDow]} chevron={isAdmin} onClick={editHousehold} />
      </InsetGroup>

      {isAdmin && members.requests.length > 0 && (
        <InsetGroup header="Asking to join" footer="Only let in people you know. Members can share codes, but you decide who joins.">
          {members.requests.map((r) => (
            <Cell
              key={r.id}
              leading={<Avatar name={r.displayName} seed={r.id} size={32} />}
              title={r.displayName}
              wrapTrailing
              subtitle={`Asked ${new Date(r.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`}
              trailing={
                <div className="flex gap-3">
                  <Button variant="destructive" disabled={answering !== null} onClick={() => void answer(r.id, false)} aria-label={`Decline ${r.displayName}`}>
                    Decline
                  </Button>
                  <Button
                    variant="plain"
                    className="font-semibold"
                    busy={answering === r.id}
                    busyLabel="…"
                    disabled={answering !== null}
                    onClick={() => void answer(r.id, true)}
                    aria-label={`Approve ${r.displayName}`}
                  >
                    Approve
                  </Button>
                </div>
              }
            />
          ))}
        </InsetGroup>
      )}

      <InsetGroup
        header="Members"
        footer={isAdmin ? 'Invite codes work for 7 days. Anyone who uses one asks to join, and you or an admin approve them.' : 'Invite codes work for 7 days. The owner or an admin approves everyone who asks to join.'}
      >
        {(members.members ?? []).map((m) => (
          <Cell
            key={m.userId}
            leading={<Avatar name={m.displayName} seed={m.userId} size={32} />}
            title={m.userId === userId ? `${m.displayName} (You)` : m.displayName}
            detail={ROLE_LABEL[m.role]}
            chevron={canManage(membership.role, m, userId)}
            onClick={canManage(membership.role, m, userId) ? () => setSheet({ kind: 'member', member: m }) : undefined}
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
      <ThisPhoneGroup />

      {myRequest.request && <WaitingCard request={myRequest.request} onCancel={myRequest.cancel} />}

      <InsetGroup
        header="Account"
        footer={ownsShared ? 'To join another household, make someone else the owner of this one first.' : undefined}
      >
        <Cell title="Your Name" detail={membership.displayName} chevron onClick={() => setSheet({ kind: 'name' })} />
        <Cell title="Change Password" chevron onClick={() => setSheet({ kind: 'password' })} />
        {!myRequest.request && !ownsShared && (
          <Cell
            title="Join Another Household"
            chevron
            onClick={() => setSheet({ kind: 'join', alone: (members.members?.length ?? 1) <= 1 })}
          />
        )}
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
        onJoinRequested={() => void myRequest.reload()}
        onSignOut={onSignOut}
      />

      <InsetGroup header="About Groceries">
        <Cell title="Privacy Policy" chevron onClick={() => window.location.assign('/privacy')} />
        <Cell title="Terms of Use" chevron onClick={() => window.location.assign('/terms')} />
      </InsetGroup>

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

const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', admin: 'Admin', member: 'Member' }

/** The owner manages everyone else; an admin manages regular members only. */
function canManage(myRole: Role, member: Member, myId: string): boolean {
  if (member.userId === myId) return false
  if (myRole === 'owner') return true
  return myRole === 'admin' && member.role === 'member'
}

/** Per-phone settings: stored on this device only, like the iOS keyboard-clicks switch. */
function ThisPhoneGroup() {
  const [sounds, setSounds] = useState(soundsEnabled)
  const [calm, setCalm] = useState(appReducesMotion)
  const systemCalm = useSystemReducesMotion()
  return (
    <InsetGroup footer="Just for this phone. Sounds follow your silent switch. Reduce Motion fades screens in place instead of sliding them.">
      <SwitchCell
        label="Click Sounds"
        checked={sounds}
        onChange={(next) => {
          setSoundsEnabled(next)
          setSounds(next)
          if (next) playSound('select')
        }}
      />
      <SwitchCell
        label="Reduce Motion"
        subtitle={systemCalm ? "On in your phone's settings" : undefined}
        checked={calm || systemCalm}
        disabled={systemCalm}
        onChange={(next) => {
          setAppReducesMotion(next)
          setCalm(next)
          playSound('select')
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