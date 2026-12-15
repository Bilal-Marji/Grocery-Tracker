import { useEffect, useRef, useState } from 'react'
import type { NewItem } from '../data/useHouseholdData'
import { describeDays, LASTS_CHOICES, smartDaysPerPackage } from '../domain/priors'
import { STAPLES, type StapleTemplate } from '../domain/staples'
import { Button } from '../ui/ios/Button'
import { CheckCircle, Segmented } from '../ui/ios/Controls'
import { InlineError } from '../ui/ios/Feedback'
import { InsetGroup, PickerCell } from '../ui/ios/List'
import { Sheet } from '../ui/ios/Sheet'
import { playSound } from '../lib/sound'

type Initial = NewItem['initial']
type Step = 'pick' | 'state' | 'lasts'

const TITLES: Record<Step, string> = { pick: 'Your Staples', state: 'What You Have', lasts: 'How Long Things Last' }

/**
 * First-run setup: pick the household's staples, say roughly what's in the house today, then how
 * long one of each usually lasts (or take the smart guesses with one tap).
 */
export function StaplesSheet({
  open,
  onClose,
  onAdd,
  peopleCount,
}: {
  open: boolean
  onClose: () => void
  onAdd: (items: NewItem[]) => Promise<string | null>
  peopleCount: number
}) {
  const [step, setStep] = useState<Step>('pick')
  const [picked, setPicked] = useState<Set<string>>(() => new Set(STAPLES.map((s) => s.key)))
  const [initial, setInitial] = useState<Record<string, Initial>>({})
  /** Days one package lasts, per staple; missing = smart guess. */
  const [lasts, setLasts] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const errorRef = useRef<HTMLDivElement>(null)
  /** One id per staple while the sheet is open, so a retry after a lost answer doesn't add it twice. */
  const ids = useRef(new Map<string, string>())
  const idFor = (key: string) => {
    let id = ids.current.get(key)
    if (!id) ids.current.set(key, (id = crypto.randomUUID()))
    return id
  }

  useEffect(() => {
    if (open) {
      setStep('pick')
      setBusy(false)
      setError(null)
      ids.current = new Map()
    }
  }, [open])

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: 'nearest' })
  }, [error])

  const groups = [...new Set(STAPLES.map((s) => s.group))]
  const chosen = STAPLES.filter((s) => picked.has(s.key))
  const smart = (s: StapleTemplate) => smartDaysPerPackage({ name: s.name, baseUnit: s.baseUnit, perishable: s.perishable, shelfLifeDays: s.shelfLifeDays }, peopleCount)

  const toggle = (key: string) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  async function finish(useSmart: boolean) {
    setError(null)
    setBusy(true)
    const failed = await onAdd(chosen.map((s) => ({ ...toNewItem(s, initial[s.key] ?? 'have', useSmart ? null : (lasts[s.key] ?? null)), id: idFor(s.key) })))
    setBusy(false)
    if (failed) return setError(failed)
    playSound('success')
    onClose()
  }

  const back = step === 'lasts' ? 'state' : 'pick'
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={TITLES[step]}
      leading={
        step === 'pick' ? (
          <Button variant="plain" onClick={onClose}>
            Cancel
          </Button>
        ) : (
          <Button
            variant="plain"
            onClick={() => {
              setError(null)
              setStep(back)
            }}
          >
            Back
          </Button>
        )
      }
    >
      {error && (
        <div ref={errorRef} className="pt-5">
          <InlineError message={error} />
        </div>
      )}
      {step === 'pick' && (
        <>
          <p className="-mb-4 px-1 text-subhead text-label-2">Tick the things you buy most weeks. You can add anything else later.</p>
          {groups.map((group) => (
            <InsetGroup key={group} header={group}>
              {STAPLES.filter((s) => s.group === group).map((s) => (
                <div key={s.key} className="group/cell flex items-center gap-3 pl-4">
                  <CheckCircle checked={picked.has(s.key)} onChange={() => toggle(s.key)} label={s.name} />
                  <button type="button" onClick={() => toggle(s.key)} className="flex min-h-11 flex-1 items-center justify-between gap-3 border-b border-separator py-2.5 pr-4 text-left group-last/cell:border-b-0">
                    <span>{s.name}</span>
                    <span className="text-subhead text-label-2">{s.packageLabel}</span>
                  </button>
                </div>
              ))}
            </InsetGroup>
          ))}
          <Button disabled={chosen.length === 0} onClick={() => setStep('state')}>
            {chosen.length === 0 ? 'Pick at least one' : `Next: ${chosen.length} item${chosen.length === 1 ? '' : 's'}`}
          </Button>
        </>
      )}

      {step === 'state' && (
        <>
          <p className="-mb-4 px-1 text-subhead text-label-2">A rough idea is perfect. This is what keeps you from checking the fridge later.</p>
          <InsetGroup>
            {chosen.map((s) => (
              <div key={s.key} className="group/cell flex flex-col gap-2 pl-4">
                <div className="flex flex-col gap-2 border-b border-separator py-3 pr-4 group-last/cell:border-b-0">
                  <span>{s.name}</span>
                  <Segmented
                    label={`${s.name} right now`}
                    value={initial[s.key] ?? 'have'}
                    onChange={(v) => setInitial((prev) => ({ ...prev, [s.key]: v }))}
                    options={[
                      { value: 'have', label: 'Got some' },
                      { value: 'low', label: 'A little' },
                      { value: 'out', label: 'None' },
                    ]}
                  />
                </div>
              </div>
            ))}
          </InsetGroup>
          <Button onClick={() => setStep('lasts')}>Next</Button>
        </>
      )}

      {step === 'lasts' && (
        <>
          <p className="-mb-4 px-1 text-subhead text-label-2">
            For your household of {peopleCount}, how long does one usually last? This is just a starting point; the app learns from what you log.
          </p>
          <Button variant="tinted" busy={busy} busyLabel="Stocking the pantry…" onClick={() => void finish(true)}>
            Use Smart Guesses for All
          </Button>
          <InsetGroup header="Or set them yourself">
            {chosen.map((s) => (
              <PickerCell
                key={s.key}
                label={`${s.name} (${s.packageLabel})`}
                value={lasts[s.key] ?? 0}
                options={[
                  { value: 0, label: `Smart: ${describeDays(smart(s)).replace('about ', '')}` },
                  ...LASTS_CHOICES.map((n) => ({ value: n, label: describeDays(n).replace('about ', '') })),
                ]}
                onChange={(v) =>
                  setLasts((prev) => {
                    const next = { ...prev }
                    if (v === 0) delete next[s.key]
                    else next[s.key] = v
                    return next
                  })
                }
              />
            ))}
          </InsetGroup>
          <Button busy={busy} busyLabel="Stocking the pantry…" onClick={() => void finish(false)}>
            Add to Pantry
          </Button>
        </>
      )}
    </Sheet>
  )
}

function toNewItem(s: StapleTemplate, initial: Initial, priorDays: number | null): NewItem {
  return {
    name: s.name,
    brand: null,
    storeId: null,
    location: s.location,
    baseUnit: s.baseUnit,
    trackingMode: s.trackingMode,
    importance: s.importance,
    perishable: s.perishable,
    shelfLifeDays: s.shelfLifeDays,
    packageLabel: s.packageLabel,
    packageQty: s.packageQty,
    priorDaysPerPackage: priorDays,
    initial,
  }
}
