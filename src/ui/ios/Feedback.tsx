import { CircleAlert } from 'lucide-react'

/** Inline validation / error message, placed directly under the group it belongs to. */
export function InlineError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="-mt-5 flex items-start gap-1.5 px-4 text-footnote text-red-text">
      <CircleAlert aria-hidden size={15} strokeWidth={2.4} className="mt-px shrink-0" />
      <span>{message}</span>
    </p>
  )
}
