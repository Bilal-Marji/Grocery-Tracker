import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { playSound } from '../lib/sound'
import { Button } from '../ui/ios/Button'
import { InlineError } from '../ui/ios/Feedback'
import { Avatar } from '../ui/ios/IconTile'
import { InsetGroup, TextFieldCell } from '../ui/ios/List'
import { cancelJoinRequest, fetchMyJoinRequest, previewInvite, requestToJoin, type InvitePreview, type MyJoinRequest } from './api'
import { isValidCode, normalizeCode } from './inviteLink'

/** The signed-in person's waiting join request, re-checked every 10 seconds and when the app comes back. */
export function useMyJoinRequest(client: Client, onResolved?: () => void) {
  // undefined: still loading; null: nothing waiting.
  const [request, setRequest] = useState<MyJoinRequest | null | undefined>(undefined)

  const reload = useCallback(async () => {
    try {
      setRequest(await fetchMyJoinRequest(client))
    } catch {
      // Offline or a hiccup: keep what we had (or, on the first load, show the form) and try again later.
      setRequest((prev) => (prev === undefined ? null : prev))
    }
  }, [client])

  useEffect(() => {
    void reload()
  }, [reload])

  // Only poll while a request is waiting; when it disappears it was approved, declined or cancelled.
  const waiting = request != null
  useEffect(() => {
    if (!waiting) return
    const tick = () => document.visibilityState === 'visible' && void reload()
    const id = setInterval(tick, 10_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [waiting, reload])

  const [wasWaiting, setWasWaiting] = useState(false)
  useEffect(() => {
    if (waiting) setWasWaiting(true)
    else if (request === null && wasWaiting) {
      setWasWaiting(false)
      onResolved?.()
    }
  }, [waiting, request, wasWaiting, onResolved])

  const cancel = useCallback(async () => {
    await cancelJoinRequest(client)
    setWasWaiting(false)
    setRequest(null)
  }, [client])

  return { request, reload, cancel }
}

/** "Waiting for Home to let you in", with a way to take the request back. */
export function WaitingCard({ request, onCancel }: { request: MyJoinRequest; onCancel: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="flex flex-col gap-3">
      <InsetGroup
        header="Waiting for approval"
        footer="Someone who runs the household needs to approve you. This updates on its own when they do."
      >
        <div className="flex items-center gap-3 px-4 py-3">
          <Avatar name={request.householdName} seed={request.householdName} size={40} />
          <p>
            You asked to join <strong className="font-semibold">{request.householdName}</strong>.
          </p>
        </div>
      </InsetGroup>
      <InlineError message={error} />
      <Button
        variant="plain"
        busy={busy}
        busyLabel="Cancelling…"
        onClick={() => {
          setBusy(true)
          setError(null)
          onCancel()
            .catch((e: unknown) => setError(friendlyError(e)))
            .finally(() => setBusy(false))
        }}
      >
        Cancel Request
      </Button>
    </div>
  )
}

/**
 * Code + name, then a join request. `current` is the household the person is in now, if any: they
 * leave it when approved, so the form says so.
 */
export function JoinForm({
  client,
  initialCode = '',
  current,
  onRequested,
}: {
  client: Client
  initialCode?: string
  current?: { householdName: string; alone: boolean }
  onRequested: () => void
}) {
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
      .catch((e: unknown) => {
        if (!live) return
        setPreview(null)
        setError(friendlyError(e))
      })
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
      await requestToJoin(client, normalized, displayName.trim())
      playSound('success')
      onRequested()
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
            <strong className="font-semibold">{inviter}</strong> invited you to <strong className="font-semibold">{preview.householdName}</strong>. Ask to
            join and they'll let you in.
          </p>
        </div>
      )}
      <InsetGroup
        header="About you"
        footer={
          current
            ? `When they approve, you leave ${current.householdName}${current.alone ? ', and since you are the only one in it, its list and pantry are deleted' : ''}.`
            : "This is how you'll show up to everyone else at home."
        }
      >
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
      <Button type="submit" busy={busy} busyLabel="Asking…" disabled={!preview}>
        {preview ? `Ask to Join ${preview.householdName}` : 'Ask to Join'}
      </Button>
    </form>
  )
}
