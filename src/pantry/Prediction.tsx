import type { Forecast, Confidence } from '../domain/forecast'
import { formatOnHand } from '../domain/format'
import type { HouseholdData } from '../data/useHouseholdData'
import { packageQty, type Item } from '../data/model'
import { playSound } from '../lib/sound'

/** Amount for a row: the logged or estimated amount, with "estimate" underneath when it's a guess. */
export function AmountDetail({ item, forecast }: { item: Item; forecast: Forecast | undefined }) {
  // "Plenty" is what the household said; the minimum behind it isn't a count, so no number.
  if (forecast?.plenty) return <span>Plenty</span>
  const text = formatOnHand(forecast?.estimate ?? null, item.baseUnit, item.pkg, forecast?.isEstimate)
  if (!forecast?.isEstimate) return <span>{text}</span>
  return (
    <span className="flex flex-col items-end leading-tight">
      <span>{text}</span>
      <span className="text-caption text-label-2">estimate</span>
    </span>
  )
}

const CONFIDENCE_TEXT: Record<Confidence, string> = {
  high: 'Confident',
  medium: 'Fairly sure',
  low: 'Rough guess',
}

/** Three-dot confidence meter with words (never colour alone). */
export function ConfidenceMeter({ level }: { level: Confidence }) {
  const filled = level === 'high' ? 3 : level === 'medium' ? 2 : 1
  return (
    <span className="inline-flex items-center gap-1.5 text-footnote text-label-2">
      <span aria-hidden className="flex gap-0.5">
        {[1, 2, 3].map((i) => (
          <span key={i} className={`size-1.5 rounded-full ${i <= filled ? 'bg-tint' : 'bg-label-3'}`} />
        ))}
      </span>
      {CONFIDENCE_TEXT[level]}
    </span>
  )
}

/**
 * One "check these" row: the item, the app's current guess, and three one-tap answers.
 * The predictions learn from the answers: "A little" and "None" are real amounts, "Plenty" is a
 * minimum (at least enough until after the next trip), never an invented count.
 */
export function CheckRow({
  item,
  forecast,
  data,
  onOpen,
  onLogged,
}: {
  item: Item
  forecast: Forecast | undefined
  data: HouseholdData
  onOpen: () => void
  onLogged: (message: string, eventId: string | null | (string | null)[]) => void
}) {
  const pack = packageQty(item)
  // "Plenty" is a minimum, not a count: at least enough until after the next trip.
  const plenty = async () => {
    const qty = Math.ceil(Math.max(forecast?.plentyQty ?? pack, forecast?.estimate ?? 0))
    onLogged(`${item.name}: plenty, got it`, await data.logEvent(item.id, 'plenty', qty, { source: 'review' }))
  }
  const little = async () => {
    const qty = item.baseUnit === 'count' ? Math.max(1, Math.round(pack * 0.25)) : Math.round(pack * 0.25)
    const counted = await data.logEvent(item.id, 'count', qty, { source: 'review' })
    onLogged(`${item.name} is running low`, [counted, await data.logEvent(item.id, 'low', null, { source: 'review' })])
  }
  const none = async () => onLogged(`${item.name} is all gone`, await data.logEvent(item.id, 'empty', null, { source: 'review' }))

  const chip = 'press min-h-9 flex-1 rounded-full bg-fill px-3 text-subhead font-semibold'
  return (
    <div className="group/cell flex flex-col gap-2 border-b border-separator py-3 pr-4 pl-4 last:border-b-0">
      <button type="button" onPointerDown={() => playSound('tap')} onClick={onOpen} className="flex items-baseline justify-between gap-3 text-left">
        <span className="truncate">{item.name}</span>
        <span className="shrink-0 text-subhead text-label-2">
          {forecast?.plenty ? 'Last said: plenty' : forecast?.estimate == null ? 'No idea yet' : `Guess: ${formatOnHand(forecast.estimate, item.baseUnit, item.pkg, true).replace(/^About /, '')}`}
        </span>
      </button>
      <div className="flex gap-2" role="group" aria-label={`How much ${item.name} is there?`}>
        <button type="button" onPointerDown={() => playSound('tick')} onClick={() => void plenty()} className={`${chip} text-tint`}>
          Plenty
        </button>
        <button type="button" onPointerDown={() => playSound('tick')} onClick={() => void little()} className={`${chip} text-orange-text`}>
          A little
        </button>
        <button type="button" onPointerDown={() => playSound('tick')} onClick={() => void none()} className={`${chip} text-red-text`}>
          None
        </button>
      </div>
    </div>
  )
}
