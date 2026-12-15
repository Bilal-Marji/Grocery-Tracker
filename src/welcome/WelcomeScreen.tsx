import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Share, SquarePlus, UserPlus } from 'lucide-react'
import { canAddToHomeScreen } from '../lib/pages'
import { Button } from '../ui/ios/Button'
import { IconTile } from '../ui/ios/IconTile'
import { Cell, InsetGroup } from '../ui/ios/List'
import { Device, type Shot } from './Device'

/**
 * The front door for anyone signed out: what Groceries does, shown with real screens of a sample
 * household, then Create Account or Sign In. On a phone the two buttons float in a glass bar in
 * the thumb zone until the closing call to action scrolls into view.
 */
export function WelcomeScreen({ invited, onCreate, onSignIn }: { invited: boolean; onCreate: () => void; onSignIn: () => void }) {
  const closingRef = useRef<HTMLElement>(null)
  const [closingInView, setClosingInView] = useState(false)
  const [showHomeScreenSteps] = useState(() =>
    typeof window === 'undefined' ? false : canAddToHomeScreen(navigator, window.matchMedia('(display-mode: standalone)').matches),
  )

  useEffect(() => {
    document.title = 'Groceries: the grocery list that fills itself'
    const el = closingRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setClosingInView(Boolean(entry?.isIntersecting)), { threshold: 0.25 })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="min-h-dvh">
      <main className="mx-auto flex max-w-5xl flex-col gap-24 px-4 pt-[calc(env(safe-area-inset-top)+32px)] pb-[calc(env(safe-area-inset-bottom)+40px)] md:gap-32 md:px-8 md:pt-20 md:pb-16">
        <section className="flex flex-col gap-12 min-[900px]:grid min-[900px]:grid-cols-[minmax(0,1fr)_300px] min-[900px]:items-center min-[900px]:gap-16">
          <div className="max-w-md min-[900px]:max-w-lg">
            <div className="flex items-center gap-3">
              <img src="/pwa-192x192.png" alt="" width={56} height={56} className="size-14 rounded-[22%] shadow-card" />
              <span className="text-title3 font-bold">Groceries</span>
            </div>
            <h1 className="mt-7 text-largetitle font-bold text-balance min-[900px]:text-[2.75rem] min-[900px]:leading-[1.08] min-[900px]:tracking-[-0.025em]">The grocery list that fills itself.</h1>
            <p className="mt-3 text-body text-label-2">
              Tap when something runs low or runs out. Groceries keeps one list for the whole household, and learns what you’ll
              need before it’s gone.
            </p>
            {invited && (
              <p className="mt-5 flex items-start gap-2 text-subhead text-label">
                <UserPlus aria-hidden size={18} strokeWidth={2.2} className="mt-px shrink-0 text-blue" />
                You’ve been invited to a household. Create an account, or sign in, to join it.
              </p>
            )}
            <div className="mt-8 hidden max-w-xs flex-col gap-1 min-[900px]:flex">
              <Button onClick={onCreate}>Create Account</Button>
              <Button variant="plain" onClick={onSignIn}>
                I Already Have an Account
              </Button>
            </div>
            <p className="mt-5 text-footnote text-label-2">Free, with no ads and no analytics.</p>
          </div>
          <Device shot="list" priority label="The Grocery List: seven things to get, grouped by why" className="welcome-hero-device w-[264px] shrink-0 self-center min-[900px]:w-[300px]" />
        </section>

        <Feature shot="pantry" label="The Pantry: each item with what’s left, most of it estimated" title="Swipe once. Done.">
          Swipe left on anything that’s running low or all gone. It goes straight onto the list, and everyone at home sees it.
        </Feature>
        <Feature flip shot="item" label="An item with its prediction: running low, about two days left" title="It learns your household.">
          From the taps you already make, Groceries works out how fast you get through each thing, and says how sure it is.
          When it isn’t sure, it asks: plenty, a little, or none?
        </Feature>
        <Feature shot="today" label="Today: the next trip and a quick check" title="Ready before you are.">
          Today shows your next trip and the few things worth a quick look, so the list is right without a walk around the
          kitchen.
        </Feature>
        <Feature flip shot="trip" label="Shopping: the list grouped by store, ready to tick off" title="Made for the aisle.">
          Start a trip at any store and tick things off as you go. Note what you paid, and Groceries shows where things cost less.
        </Feature>

        {showHomeScreenSteps && (
          <div className="mx-auto w-full max-w-md">
            <InsetGroup header="Put it on your Home Screen" footer="Then open Groceries from your Home Screen, like any other app.">
              <Cell leading={<IconTile icon={Share} color="blue" />} title="Tap Share in Safari" />
              <Cell leading={<IconTile icon={SquarePlus} color="gray" />} title="Choose Add to Home Screen" />
            </InsetGroup>
          </div>
        )}

        <section ref={closingRef} className="mx-auto flex w-full max-w-xs flex-col items-center text-center">
          <img src="/pwa-192x192.png" alt="" width={64} height={64} loading="lazy" className="size-16 rounded-[22%] shadow-card" />
          <h2 className="mt-6 text-title1 font-bold">Start your list.</h2>
          <p className="mt-2 text-body text-label-2">Make an account, set up your household, and invite the others.</p>
          <div className="mt-7 flex w-full flex-col gap-1">
            <Button onClick={onCreate}>Create Account</Button>
            <Button variant="plain" onClick={onSignIn}>
              I Already Have an Account
            </Button>
          </div>
        </section>

        <footer className="flex flex-col items-center gap-3 text-center text-footnote text-label-2">
          <nav className="flex gap-6" aria-label="Legal">
            <a href="/privacy" className="hit-44 text-tint underline-offset-2 hover:underline">
              Privacy Policy
            </a>
            <a href="/terms" className="hit-44 text-tint underline-offset-2 hover:underline">
              Terms of Use
            </a>
          </nav>
          <p>Screens show a sample household. Made in Ontario, Canada.</p>
        </footer>
      </main>

      <div
        className={`fixed inset-x-0 bottom-0 z-30 transition-[translate,opacity] duration-300 ease-ios min-[900px]:hidden motion-reduce:transition-none ${
          closingInView ? 'pointer-events-none translate-y-full opacity-0' : ''
        }`}
        aria-hidden={closingInView || undefined}
      >
        <div className="bg-material px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+8px)] shadow-[0_-0.5px_0_var(--ios-separator)] backdrop-blur-xl backdrop-saturate-[1.8]">
          <div className="mx-auto flex max-w-md flex-col gap-0.5">
            <Button onClick={onCreate} tabIndex={closingInView ? -1 : undefined}>
              Create Account
            </Button>
            <Button variant="plain" onClick={onSignIn} tabIndex={closingInView ? -1 : undefined}>
              I Already Have an Account
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

function Feature({ shot, label, title, flip = false, children }: { shot: Shot; label: string; title: string; flip?: boolean; children: ReactNode }) {
  return (
    <section
      className={`flex flex-col gap-10 min-[900px]:grid min-[900px]:items-center min-[900px]:gap-16 ${
        flip ? 'min-[900px]:grid-cols-[300px_minmax(0,1fr)]' : 'min-[900px]:grid-cols-[minmax(0,1fr)_300px]'
      }`}
    >
      <div className={`max-w-md ${flip ? 'min-[900px]:order-2' : ''}`}>
        <h2 className="text-title1 font-bold text-balance min-[900px]:text-largetitle">{title}</h2>
        <p className="mt-3 text-body text-label-2">{children}</p>
      </div>
      <Device shot={shot} label={label} className="w-[264px] shrink-0 self-center min-[900px]:w-[300px]" />
    </section>
  )
}
