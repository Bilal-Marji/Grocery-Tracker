import { useEffect } from 'react'
import { ChevronLeft } from 'lucide-react'
import { LargeTitleScreen } from '../ui/ios/Screen'
import { LAST_UPDATED, LegalDocument, PRIVACY, TERMS, type LegalDoc } from './documents'

/** Privacy Policy or Terms of Use as its own page (/privacy, /terms), signed in or not. */
export function LegalPage({ doc }: { doc: LegalDoc }) {
  useEffect(() => {
    document.title = `${doc.title} · Groceries`
  }, [doc.title])
  const other = doc === PRIVACY ? { href: '/terms', label: TERMS.title } : { href: '/privacy', label: PRIVACY.title }

  return (
    <LargeTitleScreen
      title={doc.title}
      subtitle={`Updated ${LAST_UPDATED}`}
      leading={
        <a href="/" className="press -ml-2 flex min-h-11 items-center gap-0.5 pr-2 text-body text-tint">
          <ChevronLeft aria-hidden size={26} strokeWidth={2.2} />
          Groceries
        </a>
      }
    >
      <LegalDocument doc={doc} />
      <p className="text-footnote text-label-2">
        See also the{' '}
        <a href={other.href} className="text-tint underline underline-offset-2">
          {other.label}
        </a>
        .
      </p>
    </LargeTitleScreen>
  )
}
