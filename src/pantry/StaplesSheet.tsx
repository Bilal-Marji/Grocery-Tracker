import { useEffect, useState } from 'react'
import type { NewItem } from '../data/useHouseholdData'
import { STAPLES, type StapleTemplate } from '../domain/staples'
import { Button } from '../ui/ios/Button'
import { CheckCircle, Segmented } from '../ui/ios/Controls'
import { InsetGroup } from '../ui/ios/List'
import { Sheet } from '../ui/ios/Sheet'
import { playSound } from '../lib/sound'

type Initial = NewItem['initial']

/** First-run setup: pick the household's staples, then say roughly what's in the house today. */
export function StaplesSheet({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (items: NewItem[]) => Promise<boolean> }) {
  const [step, setStep] = useState<'pick' | 'state'>('pick')
  const [picked, setPicked] = useState<Set<string>>(() => new Set(STAPLES.map((s) => s.key)))
  const [initial, setInitial] = useState<Record<string, Initial>>({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setStep('pick')
      setBusy(false)
    }
  }, [open])

  const groups = [...new Set(STAPLES.map((s) => s.group))]
  const chosen = STAPLES.filter((s) => picked.has(s.key))

  const toggle = (key: string) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  async function finish() {
    setBusy(true)
    const ok = await onAdd(chosen.map((s) => toNewItem(s, initial[s.key] ?? 'have')))
    setBusy(false)
    if (!ok) return // the pantry screen shows what went wrong
    playSound('success')
    onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={step === 'pick' ? 'Your Staples' : 'What You Have'}
      leading={
        step === 'pick' ? (
          <Button variant="plain" onClick={onClose}>
            Cancel
          </Button>
        ) : (
          <Button variant="plain" onClick={() => setStep('pick')}>
            Back
          </Button>
        )
      }
    >
      {step === 'pick' ? (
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
      ) : (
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
          <Button busy={busy} busyLabel="Stocking the pantry…" onClick={() => void finish()}>
            Add to Pantry
          </Button>
        </>
      )}
    </Sheet>
  )
}

function toNewItem(s: StapleTemplate, initial: Initial): NewItem {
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
    initial,
  }
}
