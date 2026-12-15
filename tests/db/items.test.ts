import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { addUser, as, createDb, requestAndApprove, type Db } from './harness'

// add_items and save_item: all-or-nothing saves, safe retries, and no way around RLS, caps or limits.
const OWNER = '00000000-0000-4000-8000-000000000031'
const PARTNER = '00000000-0000-4000-8000-000000000032'
const STRANGER = '00000000-0000-4000-8000-000000000033'

let db: Db
let homeId: string
let otherHomeId: string
let seq = 0

/** A client-picked uuid, the way the app makes one when the form opens. */
const uuid = () => `00000000-0000-4000-9000-${String(++seq).padStart(12, '0')}`

const newItem = (name: string, extra: Record<string, unknown> = {}) => ({
  id: uuid(),
  name,
  brand: null,
  store_id: null,
  location: 'fridge',
  base_unit: 'ml',
  tracking_mode: 'estimated',
  importance: 'normal',
  perishable: true,
  shelf_life_days: 10,
  prior_days_per_package: null,
  package_label: '2 L carton',
  package_qty: 2000,
  initial: 'have',
  ...extra,
})

const addItems = (uid: string, household: string, items: unknown[]) =>
  as<{ r: { added: string[]; skipped: string[] } }>(db, uid, `select public.add_items($1, $2::jsonb) as r`, [household, JSON.stringify(items)]).then((rows) => rows[0]!.r)

const saveItem = (uid: string, itemId: string, patch: unknown, sizes: unknown[] | null = null, seen: string[] | null = null) =>
  as(db, uid, `select public.save_item($1, $2::jsonb, $3::jsonb, $4::jsonb)`, [
    itemId,
    JSON.stringify(patch),
    sizes === null ? null : JSON.stringify(sizes),
    seen === null ? null : JSON.stringify(seen),
  ])

const count = async (sql: string, params: unknown[]) => (await db.query<{ n: number }>(`select count(*)::int as n from ${sql}`, params)).rows[0]!.n

beforeAll(async () => {
  db = await createDb()
  await addUser(db, OWNER, 'owner@example.com')
  await addUser(db, PARTNER, 'partner@example.com')
  await addUser(db, STRANGER, 'stranger@example.com')
  const [home] = await as<{ id: string }>(db, OWNER, `select public.create_household('Home', 'Alex', 'UTC', 4) as id`)
  homeId = home!.id
  const [code] = await as<{ code: string }>(db, OWNER, `select public.create_invite_code($1) as code`, [homeId])
  await requestAndApprove(db, OWNER, PARTNER, code!.code, 'Sam')
  const [other] = await as<{ id: string }>(db, STRANGER, `select public.create_household('Other', 'Jordan', 'UTC', 2) as id`)
  otherHomeId = other!.id
})

beforeEach(async () => {
  // Each test starts with no items, so names don't collide between tests.
  await db.query(`update public.item set archived_at = now() where archived_at is null`)
})

describe('add_items', () => {
  it('adds the item, its size and its starting state together', async () => {
    const milk = newItem('Milk')
    const r = await addItems(OWNER, homeId, [milk])
    expect(r).toEqual({ added: [milk.id], skipped: [] })
    expect(await count(`public.package_size where item_id = $1 and is_default and base_qty = 2000`, [milk.id])).toBe(1)
    expect(await count(`public.inventory_event where item_id = $1 and type = 'count' and qty_base = 2000 and source = 'setup'`, [milk.id])).toBe(1)
  })

  it('saves nothing at all when one part fails', async () => {
    // A bad starting state on the second item fails the whole call: not even the first item stays.
    const good = newItem('Bread')
    const bad = newItem('Eggs', { initial: 'teleported' })
    await expect(addItems(OWNER, homeId, [good, bad])).rejects.toThrow(/unknown starting state/)
    // A size the table refuses (zero) also rolls back the item it belongs to.
    const zero = newItem('Butter', { package_qty: 0 })
    await expect(addItems(OWNER, homeId, [zero])).rejects.toThrow(/check/)
    expect(await count(`public.item where id = any($1)`, [[good.id, bad.id, zero.id]])).toBe(0)
    expect(await count(`public.package_size where item_id = any($1)`, [[good.id, bad.id, zero.id]])).toBe(0)
  })

  it('is safe to retry: the same ids are not added twice', async () => {
    const milk = newItem('Milk')
    await addItems(OWNER, homeId, [milk])
    const again = await addItems(OWNER, homeId, [milk])
    expect(again).toEqual({ added: [milk.id], skipped: [] })
    expect(await count(`public.item where id = $1`, [milk.id])).toBe(1)
    expect(await count(`public.package_size where item_id = $1`, [milk.id])).toBe(1)
    expect(await count(`public.inventory_event where item_id = $1`, [milk.id])).toBe(1)
  })

  it('skips names the household already has and adds the rest', async () => {
    await addItems(OWNER, homeId, [newItem('Milk')])
    const eggs = newItem('Eggs', { base_unit: 'count', package_label: 'Dozen', package_qty: 12, initial: 'out' })
    const r = await addItems(PARTNER, homeId, [newItem('  milk '), eggs, newItem('EGGS')])
    expect(r).toEqual({ added: [eggs.id], skipped: ['milk', 'EGGS'] })
    expect(await count(`public.inventory_event where item_id = $1 and type = 'empty'`, [eggs.id])).toBe(1)
  })

  it('reuses a name once the old item is archived', async () => {
    const first = newItem('Milk')
    await addItems(OWNER, homeId, [first])
    await db.query(`update public.item set archived_at = now() where id = $1`, [first.id])
    expect((await addItems(OWNER, homeId, [newItem('Milk')])).added).toHaveLength(1)
  })

  it('refuses outsiders, anonymous callers and oversize requests', async () => {
    await expect(addItems(STRANGER, homeId, [newItem('Intruder')])).rejects.toThrow(/not a member/)
    await expect(as(db, null, `select public.add_items($1, '[]'::jsonb)`, [homeId])).rejects.toThrow(/permission denied/)
    await expect(addItems(OWNER, homeId, [])).rejects.toThrow(/between 1 and 50/)
    await expect(addItems(OWNER, homeId, Array.from({ length: 51 }, (_, i) => newItem(`Item ${i}`)))).rejects.toThrow(/between 1 and 50/)
    await expect(addItems(OWNER, homeId, [newItem('x'.repeat(70_000))])).rejects.toThrow(/too large/)
    await expect(addItems(OWNER, homeId, [newItem('x'.repeat(61))])).rejects.toThrow(/check/)
    await expect(addItems(OWNER, homeId, [{ ...newItem('No id'), id: null }])).rejects.toThrow(/needs an id/)
    await expect(addItems(OWNER, homeId, ['Milk'])).rejects.toThrow(/object/)
  })

  it("can't take over another household's item id", async () => {
    const theirs = newItem('Theirs')
    await addItems(STRANGER, otherHomeId, [theirs])
    await expect(addItems(OWNER, homeId, [{ ...newItem('Mine'), id: theirs.id }])).rejects.toThrow(/duplicate key|row-level/)
    const [row] = (await db.query<{ household_id: string; name: string }>(`select household_id, name from public.item where id = $1`, [theirs.id])).rows
    expect(row).toEqual({ household_id: otherHomeId, name: 'Theirs' })
  })

  it('still hits the household cap and the write rate limit', async () => {
    await db.query(
      `insert into public.item (household_id, name) select $1, 'Filler ' || g from generate_series(1, 499) g`,
      [homeId],
    )
    await expect(addItems(OWNER, homeId, [newItem('One'), newItem('Two')])).rejects.toThrow(/500 items/)
    await db.query(`update public.item set archived_at = now() where household_id = $1 and name like 'Filler %'`, [homeId])
    await db.query(
      `insert into private.rate_limit (subject, bucket, window_start, hits)
       values ($1, 'writes/minute', date_bin('1 minute', now(), timestamptz '2000-01-01 00:00:00+00'), 300)
       on conflict (subject, bucket, window_start) do update set hits = 300`,
      [OWNER],
    )
    await expect(addItems(OWNER, homeId, [newItem('Three')])).rejects.toThrow(/rate limit exceeded/)
    await db.query(`delete from private.rate_limit where subject = $1`, [OWNER])
  })
})

describe('save_item', () => {
  let milkId: string
  let cartonId: string

  beforeEach(async () => {
    const milk = newItem('Milk')
    await addItems(OWNER, homeId, [milk])
    milkId = milk.id
    cartonId = (await db.query<{ id: string }>(`select id from public.package_size where item_id = $1`, [milkId])).rows[0]!.id
  })

  const sizesOf = async (itemId: string) =>
    (await db.query<{ id: string; label: string; base_qty: string; is_default: boolean }>(
      `select id, label, base_qty::text, is_default from public.package_size where item_id = $1 order by base_qty`,
      [itemId],
    )).rows

  it('changes only the fields given', async () => {
    await saveItem(PARTNER, milkId, { brand: 'Natrel', min_on_hand: 500 })
    const [row] = (await db.query<{ name: string; brand: string; min_on_hand: string; shelf_life_days: number }>(
      `select name, brand, min_on_hand::text, shelf_life_days from public.item where id = $1`,
      [milkId],
    )).rows
    expect(row).toEqual({ name: 'Milk', brand: 'Natrel', min_on_hand: '500', shelf_life_days: 10 })
  })

  it('replaces the sizes in one go: updates, adds, removes, moves the default', async () => {
    const small = uuid()
    const big = uuid()
    await saveItem(OWNER, milkId, {}, [
      { id: cartonId, label: '2 L carton', base_qty: 2000, is_default: false },
      { id: small, label: '1 L carton', base_qty: 1000, is_default: true },
      { id: big, label: '4 L bag', base_qty: 4000, is_default: false },
    ])
    expect(await sizesOf(milkId)).toEqual([
      { id: small, label: '1 L carton', base_qty: '1000', is_default: true },
      { id: cartonId, label: '2 L carton', base_qty: '2000', is_default: false },
      { id: big, label: '4 L bag', base_qty: '4000', is_default: false },
    ])
    // Retrying the same save changes nothing and adds nothing.
    await saveItem(OWNER, milkId, {}, [
      { id: cartonId, label: '2 L carton', base_qty: 2000, is_default: false },
      { id: small, label: '1 L carton', base_qty: 1000, is_default: true },
      { id: big, label: '4 L bag', base_qty: 4000, is_default: false },
    ])
    expect(await sizesOf(milkId)).toHaveLength(3)
    // Dropping sizes from the list removes them.
    await saveItem(OWNER, milkId, {}, [{ id: big, label: '4 L bag', base_qty: 4000, is_default: true }])
    expect(await sizesOf(milkId)).toEqual([{ id: big, label: '4 L bag', base_qty: '4000', is_default: true }])
  })

  it('saves nothing when any part fails', async () => {
    await expect(
      saveItem(OWNER, milkId, { name: 'Oat milk' }, [{ id: cartonId, label: '2 L carton', base_qty: -1, is_default: true }]),
    ).rejects.toThrow(/check/)
    const [row] = (await db.query<{ name: string }>(`select name from public.item where id = $1`, [milkId])).rows
    expect(row!.name).toBe('Milk')
    expect(await sizesOf(milkId)).toEqual([{ id: cartonId, label: '2 L carton', base_qty: '2000', is_default: true }])
  })

  it('refuses bad size lists and unknown fields', async () => {
    const s = (isDefault: boolean, id = uuid()) => ({ id, label: 'x', base_qty: 1, is_default: isDefault })
    await expect(saveItem(OWNER, milkId, {}, [s(false)])).rejects.toThrow(/exactly one/)
    await expect(saveItem(OWNER, milkId, {}, [s(true), s(true)])).rejects.toThrow(/exactly one/)
    await expect(saveItem(OWNER, milkId, {}, [])).rejects.toThrow(/between 1 and 10/)
    await expect(saveItem(OWNER, milkId, {}, Array.from({ length: 11 }, (_, i) => s(i === 0)))).rejects.toThrow(/between 1 and 10/)
    const same = uuid()
    await expect(saveItem(OWNER, milkId, {}, [s(true, same), s(false, same)])).rejects.toThrow(/own id/)
    await expect(saveItem(OWNER, milkId, { household_id: otherHomeId })).rejects.toThrow(/unknown item field/)
    await expect(saveItem(OWNER, milkId, { archived_at: null })).rejects.toThrow(/unknown item field/)
    await expect(saveItem(OWNER, milkId, { name: 'y'.repeat(9000) })).rejects.toThrow(/too large/)
  })

  it("can't touch another household's item or steal its sizes", async () => {
    const theirs = newItem('Theirs')
    await addItems(STRANGER, otherHomeId, [theirs])
    const theirSize = (await db.query<{ id: string }>(`select id from public.package_size where item_id = $1`, [theirs.id])).rows[0]!.id
    await expect(saveItem(OWNER, theirs.id, { name: 'Mine now' })).rejects.toThrow(/item not found/)
    // Naming their size in my list: it's invisible to me, so it would be a new row with their id.
    await expect(saveItem(OWNER, milkId, {}, [{ id: theirSize, label: 'Stolen', base_qty: 1, is_default: true }])).rejects.toThrow(/duplicate key|row-level/)
    const [row] = (await db.query<{ item_id: string; label: string }>(`select item_id, label from public.package_size where id = $1`, [theirSize])).rows
    expect(row).toEqual({ item_id: theirs.id, label: '2 L carton' })
    await expect(as(db, null, `select public.save_item($1, '{}'::jsonb)`, [milkId])).rejects.toThrow(/permission denied/)
  })

  it("can't move a size from one of my items to another", async () => {
    const eggs = newItem('Eggs')
    await addItems(OWNER, homeId, [eggs])
    await expect(saveItem(OWNER, eggs.id, {}, [{ id: cartonId, label: 'Moved', base_qty: 1, is_default: true }])).rejects.toThrow(/another item/)
    expect(await sizesOf(milkId)).toHaveLength(1)
  })

  it('keeps a size someone else added while the form was open', async () => {
    // Sam adds a 4 L bag while Alex has the form open with only the carton in it.
    const bag = uuid()
    await saveItem(PARTNER, milkId, {}, [
      { id: cartonId, label: '2 L carton', base_qty: 2000, is_default: true },
      { id: bag, label: '4 L bag', base_qty: 4000, is_default: false },
    ])
    await saveItem(OWNER, milkId, {}, [{ id: cartonId, label: '2 L jug', base_qty: 2000, is_default: true }], [cartonId])
    expect(await sizesOf(milkId)).toEqual([
      { id: cartonId, label: '2 L jug', base_qty: '2000', is_default: true },
      { id: bag, label: '4 L bag', base_qty: '4000', is_default: false },
    ])
    // A size the form did see and dropped is removed.
    await saveItem(OWNER, milkId, {}, [{ id: cartonId, label: '2 L jug', base_qty: 2000, is_default: true }], [cartonId, bag])
    expect(await sizesOf(milkId)).toEqual([{ id: cartonId, label: '2 L jug', base_qty: '2000', is_default: true }])
    await expect(saveItem(OWNER, milkId, {}, [{ id: cartonId, label: 'x', base_qty: 1, is_default: true }], Array.from({ length: 11 }, () => uuid()))).rejects.toThrow(/up to 10 ids/)
  })

  it('never leaves an item without a usual size, whatever the path', async () => {
    const bag = uuid()
    await saveItem(OWNER, milkId, {}, [
      { id: cartonId, label: '2 L carton', base_qty: 2000, is_default: true },
      { id: bag, label: '4 L bag', base_qty: 4000, is_default: false },
    ])
    // Straight to the table, around save_item: deleting or un-defaulting the usual size is refused.
    await expect(as(db, OWNER, `delete from public.package_size where id = $1`, [cartonId])).rejects.toThrow(/needs a usual size/)
    await expect(as(db, OWNER, `update public.package_size set is_default = false where id = $1`, [cartonId])).rejects.toThrow(/needs a usual size/)
    expect(await sizesOf(milkId)).toHaveLength(2)
    // Removing an extra size, or moving the default in one save, is fine.
    await as(db, OWNER, `delete from public.package_size where id = $1`, [bag])
    expect(await sizesOf(milkId)).toEqual([{ id: cartonId, label: '2 L carton', base_qty: '2000', is_default: true }])
  })
})

describe('a household going away takes its items and sizes with it', () => {
  it('the last member leaving removes the items and every size, usual one included', async () => {
    const LONER = '00000000-0000-4000-8000-000000000034'
    await addUser(db, LONER, 'loner@example.com')
    const [home] = await as<{ id: string }>(db, LONER, `select public.create_household('Cabin', 'Jordan', 'UTC', 1) as id`)
    const rice = newItem('Rice', { base_unit: 'g', package_label: '1 kg bag', package_qty: 1000, perishable: false, shelf_life_days: null })
    await addItems(LONER, home!.id, [rice])
    const carton = (await db.query<{ id: string }>(`select id from public.package_size where item_id = $1`, [rice.id])).rows[0]!.id
    await saveItem(LONER, rice.id, {}, [
      { id: carton, label: '1 kg bag', base_qty: 1000, is_default: true },
      { id: uuid(), label: '5 kg bag', base_qty: 5000, is_default: false },
    ])
    await as(db, LONER, `select public.leave_household()`)
    expect(await count(`public.household where id = $1`, [home!.id])).toBe(0)
    expect(await count(`public.item where id = $1`, [rice.id])).toBe(0)
    expect(await count(`public.package_size where item_id = $1`, [rice.id])).toBe(0)
  })
})
