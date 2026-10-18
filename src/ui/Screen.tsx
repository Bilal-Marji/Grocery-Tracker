import type { ReactNode } from 'react'

/** Full-height page that respects the iPhone notch and home indicator. */
export function Screen({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      {(title || action) && (
        <header className="mb-4 flex items-end justify-between gap-3 pt-2">
          {title && <h1 className="text-3xl font-bold tracking-tight">{title}</h1>}
          {action}
        </header>
      )}
      <main className="flex flex-1 flex-col gap-5">{children}</main>
    </div>
  )
}

/** iOS-style grouped section with an optional caption above it. */
export function Section({ label, footer, children }: { label?: string; footer?: ReactNode; children: ReactNode }) {
  return (
    <section>
      {label && <h2 className="mb-1.5 px-4 text-xs font-medium tracking-wide text-stone-500 uppercase">{label}</h2>}
      <div className="overflow-hidden rounded-2xl bg-white shadow-sm dark:bg-stone-900">{children}</div>
      {footer && <p className="mt-1.5 px-4 text-xs text-stone-500">{footer}</p>}
    </section>
  )
}

export function Row({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center gap-3 border-b border-stone-100 px-4 py-2.5 last:border-b-0 dark:border-stone-800">
      {children}
    </div>
  )
}
