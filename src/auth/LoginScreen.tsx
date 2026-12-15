import { useState, type FormEvent } from 'react'
import { ChevronLeft } from 'lucide-react'
import type { Client } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { Button } from '../ui/ios/Button'
import { InlineError } from '../ui/ios/Feedback'
import { InsetGroup, TextFieldCell } from '../ui/ios/List'
import { Sheet } from '../ui/ios/Sheet'
import { LegalDocument, PRIVACY, TERMS, type LegalDoc } from '../legal/documents'
import { MIN_PASSWORD, passwordProblem } from './password'
import { useTurnstile } from './turnstile'

type Mode = 'signin' | 'signup' | 'verify' | 'forgot' | 'reset'

// Sign in, create an account, confirm it with the emailed code, or reset a forgotten password.
// Codes (not links) keep everything inside the installed app: on iPhone a link opens Safari instead.
// The autocomplete hints let iCloud Keychain fill and save passwords with Face ID. Signing in, signing
// up and sending a code carry a Turnstile token (the "not a robot" check), which Supabase verifies;
// checking a code doesn't need one.
export function LoginScreen({
  client,
  initialMode = 'signin',
  onBack,
}: {
  client: Client
  initialMode?: 'signin' | 'signup'
  /** Back to the welcome page. */
  onBack?: () => void
}) {
  const [mode, setMode] = useState<Mode>(initialMode)
  // The Terms or Privacy Policy, read in a sheet so a half-filled form is kept.
  const [legal, setLegal] = useState<LegalDoc | null>(null)
  const [legalOpen, setLegalOpen] = useState(false)
  const showLegal = (doc: LegalDoc) => {
    setLegal(doc)
    setLegalOpen(true)
  }
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const turnstile = useTurnstile()

  const go = (next: Mode) => {
    setMode(next)
    setError(null)
    setNote(null)
    setCode('')
  }

  async function attempt(work: (captchaToken: string | undefined) => Promise<void>, robotCheck = true) {
    setBusy(true)
    setError(null)
    let usedToken = false
    try {
      const captchaToken = robotCheck ? await turnstile.getToken() : undefined
      usedToken = captchaToken !== undefined
      await work(captchaToken)
    } catch (e) {
      setError(friendlyError(e))
    } finally {
      // A token works once. Without one (still checking), leave the widget be: someone may be
      // about to tap its checkbox.
      if (usedToken) turnstile.reset()
      setBusy(false)
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const addr = email.trim()
    // Check a new password first: a weak one would waste a robot check (sign-up) or the emailed code.
    const problem = mode === 'signup' || mode === 'reset' ? passwordProblem(password) : null
    if (problem) return setError(problem)
    await attempt(async (captchaToken) => {
      if (mode === 'signin') {
        const { error } = await client.auth.signInWithPassword({ email: addr, password, options: { captchaToken } })
        if (error) throw error
      } else if (mode === 'signup') {
        const { data, error } = await client.auth.signUp({ email: addr, password, options: { captchaToken } })
        if (error) throw error
        // With email checks on there is no session yet: the code is in their inbox.
        if (!data.session) {
          go('verify')
          setNote(`We emailed a code to ${addr}.`)
        }
      } else if (mode === 'verify') {
        const { error } = await client.auth.verifyOtp({ email: addr, token: code.trim(), type: 'signup' })
        if (error) throw error
      } else if (mode === 'forgot') {
        const { error } = await client.auth.resetPasswordForEmail(addr, { captchaToken })
        if (error) throw error
        go('reset')
        setNote(`If ${addr} has an account, a code is on its way.`)
      } else {
        const { error } = await client.auth.verifyOtp({ email: addr, token: code.trim(), type: 'recovery' })
        if (error) throw error
        const { error: updateError } = await client.auth.updateUser({ password })
        if (updateError) throw updateError
      }
    }, mode !== 'verify' && mode !== 'reset')
  }

  async function resend() {
    const addr = email.trim()
    await attempt(async (captchaToken) => {
      const { error } =
        mode === 'verify'
          ? await client.auth.resend({ type: 'signup', email: addr, options: { captchaToken } })
          : await client.auth.resetPasswordForEmail(addr, { captchaToken })
      if (error) throw error
      setNote('Sent another code.')
    })
  }

  const title = {
    signin: 'Welcome back!',
    signup: 'Create your account',
    verify: 'Check your email',
    forgot: 'Reset your password',
    reset: 'Choose a new password',
  }[mode]
  const subtitle = {
    signin: "Sign in to see what's in the fridge (without opening it).",
    signup: 'One account per person. You can start a household or join one with an invite code.',
    verify: 'Type the code from the email to finish signing up.',
    forgot: "We'll email you a code to set a new password.",
    reset: 'Type the code from the email and a new password.',
  }[mode]
  const action = {
    signin: ['Sign In', 'Signing In…'],
    signup: ['Create Account', 'Creating…'],
    verify: ['Confirm', 'Checking…'],
    forgot: ['Send Code', 'Sending…'],
    reset: ['Save Password', 'Saving…'],
  }[mode]
  const needsPassword = mode === 'signin' || mode === 'signup' || mode === 'reset'
  const needsCode = mode === 'verify' || mode === 'reset'

  return (
    <main className="relative mx-auto flex min-h-dvh max-w-md flex-col px-4 pt-[calc(env(safe-area-inset-top)+12vh)] pb-[calc(env(safe-area-inset-bottom)+24px)]">
      {onBack && !needsCode && (
        <button
          type="button"
          onClick={onBack}
          className="press absolute top-[env(safe-area-inset-top)] left-2 z-10 flex min-h-11 items-center gap-0.5 pr-2 text-body text-tint"
        >
          <ChevronLeft aria-hidden size={26} strokeWidth={2.2} />
          Welcome
        </button>
      )}
      <div className="flex flex-col items-center text-center">
        <img src="/pwa-192x192.png" alt="" className="size-[88px] rounded-[22%] shadow-card" />
        <h1 className="mt-6 text-title1 font-bold">{title}</h1>
        <p className="mt-2 max-w-[18rem] text-body text-label-2">{subtitle}</p>
      </div>

      <form onSubmit={onSubmit} className="mt-10 flex flex-1 flex-col gap-8">
        <InsetGroup footer={mode === 'signup' ? `At least ${MIN_PASSWORD} characters, with letters and numbers.` : undefined}>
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
            readOnly={needsCode}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {needsCode && (
            <TextFieldCell
              label="Code"
              name="code"
              autoComplete="one-time-code"
              inputMode="numeric"
              placeholder="6 digits"
              required
              maxLength={10}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\s/g, ''))}
            />
          )}
          {needsPassword && (
            <TextFieldCell
              label={mode === 'reset' ? 'New Password' : 'Password'}
              type="password"
              name="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              placeholder="Required"
              required
              minLength={mode === 'signin' ? undefined : MIN_PASSWORD}
              maxLength={72}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </InsetGroup>
        {note && <p className="-mt-4 px-4 text-footnote text-label-2">{note}</p>}
        <InlineError message={error ?? turnstile.error} />

        <div className="mt-auto flex flex-col gap-3">
          {/* Empty unless Cloudflare wants a tap on the robot check. */}
          <div ref={turnstile.containerRef} className={turnstile.compact ? 'flex justify-center' : undefined} />
          <Button type="submit" busy={busy} busyLabel={action[1]}>
            {action[0]}
          </Button>
          {mode === 'signup' && (
            <p className="px-6 text-center text-footnote text-label-2">
              By creating an account, you agree to the{' '}
              <button type="button" onClick={() => showLegal(TERMS)} className="text-tint underline underline-offset-2">
                Terms of Use
              </button>{' '}
              and the{' '}
              <button type="button" onClick={() => showLegal(PRIVACY)} className="text-tint underline underline-offset-2">
                Privacy Policy
              </button>
              .
            </p>
          )}
          {mode === 'signin' && (
            <>
              <Button variant="plain" disabled={busy} onClick={() => go('signup')}>
                Create an Account
              </Button>
              <Button variant="plain" disabled={busy} onClick={() => go('forgot')}>
                Forgot Password?
              </Button>
            </>
          )}
          {needsCode && (
            <Button variant="plain" disabled={busy} onClick={() => void resend()}>
              Send Another Code
            </Button>
          )}
          {mode !== 'signin' && (
            <Button variant="plain" disabled={busy} onClick={() => go('signin')}>
              {mode === 'signup' ? 'I Already Have an Account' : 'Back to Sign In'}
            </Button>
          )}
        </div>
      </form>

      <Sheet
        open={legalOpen}
        onClose={() => setLegalOpen(false)}
        title={legal?.title}
        trailing={
          <Button variant="plain" className="font-semibold" onClick={() => setLegalOpen(false)}>
            Done
          </Button>
        }
      >
        {legal && <LegalDocument doc={legal} />}
      </Sheet>
    </main>
  )
}
