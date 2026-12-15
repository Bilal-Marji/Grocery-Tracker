import { useEffect, useRef, useState } from 'react'
import type { Item, Store } from '../data/model'
import type { NewItem, SizeDraft } from '../data/useHouseholdData'
import { LOCATION_LABEL, type BaseUnit, type Importance, type Location, type TrackingMode } from '../domain/staples'
import { Button } from '../ui/ios/Button'
import { Segmented } from '../ui/ios/Controls'
import { InlineError } from '../ui/ios/Feedback'
import { InsetGroup, PickerCell, StepperCell, SwitchCell, TextFieldCell } from '../ui/ios/List'
import { Sheet } from '../ui/ios/Sheet'
import { describeDays, LASTS_CHOICES, smartDaysPerPackage } from '../domain/priors'

const ADD_STORE = '__add_store__'
const ANY_STORE = ''

interface Draft {
  /** The new item's id, picked when the form opens so a retry can't add it twice. */
  id: string
  name: string
  brand: string
  storeId: string
  location: Location
  baseUnit: BaseUnit
  trackingMode: TrackingMode
  importance: Importance
  perishable: boolean
  shelfLifeDays: number
  /** Days one package usually lasts; 0 = smart guess. */
  priorDays: number
  /** The default size's id (an existing one, or picked now for a new one). */
  packageId: string
  packageLabel: string
  packageQty: string
  /** Other sizes besides the default (the default is packageLabel/packageQty). Ids work like packageId. */
  extras: { id: string; label: string; qty: string }[]
  initial: NewItem['initial']
}

function draftFrom(item: Item | null): Draft {
  return {
    id: item?.id ?? crypto.randomUUID(),
    name: item?.name ?? '',
    brand: item?.brand ?? '',
    storeId: item?.storeId ?? ANY_STORE,
    location: item?.location ?? 'fridge',
    baseUnit: item?.baseUnit ?? 'count',
    trackingMode: item?.trackingMode ?? 'counted',
    importance: item?.importance ?? 'normal',
    perishable: item?.perishable ?? true,
    shelfLifeDays: item?.shelfLifeDays ?? 7,
    priorDays: item?.priorDaysPerPackage ?? 0,
    packageId: item?.pkg?.id ?? crypto.randomUUID(),
    packageLabel: item?.pkg?.label ?? '',
    packageQty: String(item?.pkg?.qty ?? 1),
    extras: (item?.pkgs ?? []).filter((p) => p.id !== item?.pkg?.id).map((p) => ({ id: p.id, label: p.label, qty: String(p.qty) })),
    initial: 'have',
  }
}

/** Add a new item, or edit one (brand, usual store, package, how it's tracked). */
export function ItemFormSheet({
  open,
  item,
  stores,
  onClose,
  onSave,
  onAddStore,
  peopleCount,
}: {
  open: boolean
  item: Item | null
  stores: Store[]
  onClose: () => void
  /**
   * Resolves to a message when saving failed: the form stays open, keeps what was typed and shows it.
   * When editing, `sizes` is the item's full list of package sizes, saved together with the item.
   */
  onSave: (value: NewItem, sizes?: SizeDraft[]) => Promise<string | null | void>
  onAddStore: (name: string) => Promise<Store | null>
  peopleCount: number
}) {
  const [d, setD] = useState<Draft>(() => draftFrom(item))
  const [newStore, setNewStore] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const errorRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) {
      setD(draftFrom(item))
      setNewStore(null)
      setError(null)
      setBusy(false)
    }
  }, [open, item])

  // Errors show at the top of the form; bring them into view even if the form was scrolled down.
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: 'nearest' })
  }, [error])

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setD((prev) => ({ ...prev, [key]: value }))

  async function save() {
    const qty = Number(d.packageQty)
    if (!d.name.trim()) return setError('Give it a name first.')
    if (!Number.isFinite(qty) || qty <= 0) return setError('The package amount needs to be a number above zero.')
    setError(null)
    setBusy(true)
    const sizes: SizeDraft[] | undefined = item
      ? [
          { id: d.packageId, label: d.packageLabel || 'Pack', qty, isDefault: true },
          ...d.extras.filter((x) => Number(x.qty) > 0).map((x) => ({ id: x.id, label: x.label, qty: Number(x.qty), isDefault: false })),
        ]
      : undefined
    const failed = await onSave({
      id: d.id,
      name: d.name,
      brand: d.brand || null,
      storeId: d.storeId || null,
      location: d.location,
      baseUnit: d.baseUnit,
      trackingMode: d.trackingMode,
      importance: d.importance,
      perishable: d.perishable,
      shelfLifeDays: d.perishable ? d.shelfLifeDays : null,
      priorDaysPerPackage: d.priorDays === 0 ? null : d.priorDays,
      // One of a counted thing is named after it ("Lemon"), if the name fits a package label (40).
      packageLabel: d.packageLabel || (d.baseUnit === 'count' && qty === 1 && d.name.trim().length <= 40 ? d.name.trim() : 'Pack'),
      packageQty: qty,
      initial: d.initial,
    }, sizes)
    if (failed) {
      setBusy(false)
      return setError(failed)
    }
    setBusy(false)
    onClose()
  }

  async function addStore() {
    if (!newStore?.trim()) return
    const created = await onAddStore(newStore)
    if (created) set('storeId', created.id)
    setNewStore(null)
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={item ? 'Edit Item' : 'New Item'}
      leading={
        <Button variant="plain" onClick={onClose}>
          Cancel
        </Button>
      }
      trailing={
        <Button variant="plain" className="font-semibold" busy={busy} busyLabel="Saving" onClick={() => void save()}>
          {item ? 'Done' : 'Add'}
        </Button>
      }
    >
      {error && (
        <div ref={errorRef} className="pt-5">
          <InlineError message={error} />
        </div>
      )}
      <InsetGroup>
        <TextFieldCell label="Name" placeholder="e.g. Greek yogurt" value={d.name} onChange={(e) => set('name', e.target.value)} maxLength={60} autoFocus={!item} />
        <TextFieldCell label="Brand" placeholder="Any brand" value={d.brand} onChange={(e) => set('brand', e.target.value)} maxLength={60} />
        <PickerCell
          label="Usual Store"
          value={newStore !== null ? ADD_STORE : d.storeId}
          options={[{ value: ANY_STORE, label: 'Anywhere' }, ...stores.map((s) => ({ value: s.id, label: s.name })), { value: ADD_STORE, label: 'Add a store…' }]}
          onChange={(v) => (v === ADD_STORE ? setNewStore('') : set('storeId', v))}
        />
        {newStore !== null && (
          <TextFieldCell
            label="New Store"
            placeholder="Store name"
            value={newStore}
            autoFocus
            onChange={(e) => setNewStore(e.target.value)}
            onBlur={() => void addStore()}
            onKeyDown={(e) => e.key === 'Enter' && void addStore()}
          />
        )}
        <PickerCell
          label="Kept In"
          value={d.location}
          options={(Object.keys(LOCATION_LABEL) as Location[]).map((l) => ({ value: l, label: LOCATION_LABEL[l] }))}
          onChange={(v) => set('location', v)}
        />
      </InsetGroup>

      <InsetGroup header="How you buy it" footer="The package is what one item on the list means, like a 2 L carton or a dozen.">
        <TextFieldCell label="Package" placeholder="e.g. 2 L carton" value={d.packageLabel} onChange={(e) => set('packageLabel', e.target.value)} maxLength={40} />
        <TextFieldCell
          label="Amount"
          inputMode="decimal"
          value={d.packageQty}
          onChange={(e) => set('packageQty', e.target.value.replace(/[^\d.]/g, ''))}
        />
        {item && (
          <>
            {d.extras.map((x, i) => (
              <div key={x.id}>
                <TextFieldCell label="Other Size" placeholder="e.g. 1 L carton" value={x.label} maxLength={40} onChange={(e) => set('extras', d.extras.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
                <TextFieldCell label="Amount" inputMode="decimal" value={x.qty} onChange={(e) => set('extras', d.extras.map((y, j) => (j === i ? { ...y, qty: e.target.value.replace(/[^\d.]/g, '') } : y)))} />
                <div className="flex justify-end gap-2 px-4 py-1">
                  <Button
                    variant="plain"
                    onClick={() =>
                      setD((prev) => ({
                        ...prev,
                        packageId: x.id,
                        packageLabel: x.label,
                        packageQty: x.qty,
                        extras: prev.extras.map((y, j) => (j === i ? { id: prev.packageId, label: prev.packageLabel, qty: prev.packageQty } : y)),
                      }))
                    }
                  >
                    Make Default
                  </Button>
                  <Button variant="plain" onClick={() => set('extras', d.extras.filter((_, j) => j !== i))}>
                    Remove
                  </Button>
                </div>
              </div>
            ))}
            <div className="px-4 py-1">
              <Button variant="plain" onClick={() => set('extras', [...d.extras, { id: crypto.randomUUID(), label: '', qty: '1' }])}>
                Add Another Size
              </Button>
            </div>
          </>
        )}
        <PickerCell
          label="Measured In"
          value={d.baseUnit}
          options={[
            { value: 'count', label: 'Items' },
            { value: 'ml', label: 'Millilitres' },
            { value: 'g', label: 'Grams' },
          ]}
          onChange={(v) => set('baseUnit', v)}
        />
      </InsetGroup>

      <InsetGroup header="How you track it" footer={d.trackingMode === 'counted' ? 'Tap "Used One" as you go, like eggs or lemons.' : 'Just say when it runs low or runs out, like milk or butter.'}>
        <div className="px-4 py-2.5">
          <Segmented
            label="Tracking"
            value={d.trackingMode}
            onChange={(v) => set('trackingMode', v)}
            options={[
              { value: 'counted', label: 'I count them' },
              { value: 'estimated', label: 'Roughly' },
            ]}
          />
        </div>
        <PickerCell
          label="Importance"
          value={d.importance}
          options={[
            { value: 'essential', label: 'Never run out' },
            { value: 'normal', label: 'Normal' },
            { value: 'optional', label: 'Nice to have' },
          ]}
          onChange={(v) => set('importance', v)}
        />
        <SwitchCell label="Goes Off" subtitle="Milk, bread, fruit…" checked={d.perishable} onChange={(v) => set('perishable', v)} />
        {d.perishable && (
          <StepperCell label="Keeps For" value={d.shelfLifeDays} min={1} max={365} onChange={(v) => set('shelfLifeDays', v)} format={(n) => `${n} day${n === 1 ? '' : 's'}`} />
        )}
      </InsetGroup>

      <InsetGroup
        header="How long does one usually last?"
        footer={`For your household of ${peopleCount}. The app starts from this and then learns from what you log. Not sure? Use the smart guess.`}
      >
        <PickerCell
          label="One Lasts"
          value={d.priorDays}
          options={[
            { value: 0, label: `Smart: ${describeDays(smartDaysPerPackage({ name: d.name, baseUnit: d.baseUnit, perishable: d.perishable, shelfLifeDays: d.perishable ? d.shelfLifeDays : null }, peopleCount)).replace('about ', '')}` },
            ...LASTS_CHOICES.map((n) => ({ value: n, label: describeDays(n).replace('about ', '') })),
          ]}
          onChange={(v) => set('priorDays', v)}
        />
        {d.priorDays !== 0 && (
          <div className="px-4 py-2">
            <Button variant="plain" onClick={() => set('priorDays', 0)}>
              Use Smart Guess Instead
            </Button>
          </div>
        )}
      </InsetGroup>

      {!item && (
        <InsetGroup header="Right now you have">
          <div className="px-4 py-2.5">
            <Segmented
              label="Right now"
              value={d.initial}
              onChange={(v) => set('initial', v)}
              options={[
                { value: 'have', label: 'Some' },
                { value: 'low', label: 'A little' },
                { value: 'out', label: 'None' },
                { value: 'unknown', label: 'Not sure' },
              ]}
            />
          </div>
        </InsetGroup>
      )}
    </Sheet>
  )
}
