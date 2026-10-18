import { useState, type FormEvent } from 'react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { Button } from '../ui/ios/Button'
import { InlineError } from '../ui/ios/Feedback'
import { InsetGroup, TextFieldCell } from '../ui/ios/List'

// Accounts are created by the household owner (public sign-up is off), so this screen only signs in.
// The autocomplete hints let iCloud Keychain fill it with Face ID.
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
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-4 pt-[calc(env(safe-area-inset-top)+12vh)] pb-[calc(env(safe-area-inset-bottom)+24px)]">
      <div className="flex flex-col items-center text-center">
        <img src="/pwa-192x192.png" alt="" className="size-[88px] rounded-[22%] shadow-card" />
        <h1 className="mt-6 text-title1 font-bold">Welcome back!</h1>
        <p className="mt-2 max-w-[18rem] text-body text-label-2">Sign in to see what's in the fridge (without opening it).</p>
      </div>

      <form onSubmit={onSubmit} className="mt-10 flex flex-1 flex-col gap-8">
        <InsetGroup>
          <TextFieldCell
            label="Email"
            type="email"
            name="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="you@example.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <TextFieldCell
            label="Password"
            type="password"
            name="password"
            autoComplete="current-password"
            placeholder="Required"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </InsetGroup>
        <InlineError message={error} />

        <div className="mt-auto flex flex-col gap-3">
          <Button type="submit" busy={busy} busyLabel="Signing In…">
            Sign In
          </Button>
          <p className="px-6 text-center text-footnote text-label-2">
            No account yet? Ask whoever runs your household to make you one.
          </p>
        </div>
      </form>
    </div>
  )
}
