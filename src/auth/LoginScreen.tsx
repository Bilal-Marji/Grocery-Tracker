import { useState, type FormEvent } from 'react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { Screen, Section } from '../ui/Screen'
import { Button, ErrorNote, TextField } from '../ui/controls'

// Accounts are created by the household owner in the Supabase dashboard (public sign-up is off),
// so this screen only signs in. The autocomplete hints let iCloud Keychain fill it with Face ID.
export function LoginScreen({ client }: { client: Client }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) setError(friendlyError(error))
  }

  return (
    <Screen>
      <div className="flex flex-1 flex-col justify-center gap-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <img src="/pwa-192x192.png" alt="" className="size-20 rounded-[1.25rem] shadow-md" />
          <h1 className="text-2xl font-bold">Grocery Tracker</h1>
          <p className="text-sm text-stone-500">Sign in with the account your household owner set up.</p>
        </div>

        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <Section>
            <TextField
              label="Email"
              type="email"
              name="email"
              autoComplete="username"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <TextField
              label="Password"
              type="password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Section>
          <ErrorNote message={error} />
          <Button type="submit" busy={busy}>
            Sign in
          </Button>
        </form>
      </div>
    </Screen>
  )
}
