import { beforeAll, describe, expect, it } from 'vitest'
import { addUser, as, createDb, requestAndApprove, type Db } from './harness'

const OWNER = '00000000-0000-4000-8000-000000000001'
const PARTNER = '00000000-0000-4000-8000-000000000002'
const OUTSIDER = '00000000-0000-4000-8000-000000000003'

let db: Db
let homeId: string
let otherHomeId: string
let milkId: string
let otherItemId: string

async function insertEvent(uid: string, fields: Record<string, unknown>) {
  const cols = Object.keys(fields)
  const params = cols.map((_, i) => `$${i + 1}`)
  const rows = await as<{ id: string }>(
    db,
    uid,
    `insert into public.inventory_event (${cols.join(', ')}) values (${params.join(', ')}) returning id`,
    Object.values(fields),
  )
  return rows[0]!.id
}

beforeAll(async () => {
  db = await createDb()
  await addUser(db, OWNER, 'owner@example.com')
  await addUser(db, PARTNER, 'Partner@Example.com')
  await addUser(db, OUTSIDER, 'stranger@example.com')

  const [home] = await as<{ id: string }>(
    db,
    OWNER,
    `select public.create_household('Home', 'Owner', 'UTC', 4) as id`,
  )
  homeId = home!.id

  const [other] = await as<{ id: string }>(
    db,
    OUTSIDER,
    `select public.create_household('Elsewhere', 'Stranger', 'UTC', 2) as id`,
  )
  otherHomeId = other!.id

  const [milk] = await as<{ id: string }>(
    db,
    OWNER,
    `insert into public.item (household_id, name, base_unit, perishable, shelf_life_days)
     values ($1, 'Milk', 'ml', true, 10) returning id`,
    [homeId],
  )
  milkId = milk!.id

  const [otherItem] = await as<{ id: string }>(
    db,
    OUTSIDER,
    `insert into public.item (household_id, name) values ($1, 'Secret item') returning id`,
    [otherHomeId],
  )
  otherItemId = otherItem!.id
})

describe('household bootstrap', () => {
  it('makes the creator the owner', async () => {
    const rows = await as<{ role: string }>(
      db,
      OWNER,
      `select role from public.household_member where household_id = $1 and user_id = $2`,
      [homeId, OWNER],
    )
    expect(rows).toEqual([{ role: 'owner' }])
  })

  it('refuses a second household for the same person (double-tap safe)', async () => {
    await expect(as(db, OWNER, `select public.create_household('Again', 'Owner')`)).rejects.toThrow(
      /already belong/,
    )
  })

  it('rejects unknown time zones', async () => {
    await expect(as(db, PARTNER, `select public.create_household('X', 'P', 'Mars/Olympus')`)).rejects.toThrow(
      /unknown time zone/,
    )
  })

  it('lets a partner join with an invite code', async () => {
    expect(await as(db, PARTNER, `select * from public.household where id = $1`, [homeId])).toHaveLength(0)
    const [invite] = await as<{ code: string }>(db, OWNER, `select public.create_invite_code($1) as code`, [homeId])
    await requestAndApprove(db, OWNER, PARTNER, invite!.code, 'Partner')
    expect(await as(db, PARTNER, `select id from public.item where id = $1`, [milkId])).toHaveLength(1)
  })
})

describe('isolation between households', () => {
  it('hides other households and their data', async () => {
    expect(await as(db, OUTSIDER, `select * from public.household where id = $1`, [homeId])).toHaveLength(0)
    expect(await as(db, OUTSIDER, `select * from public.item where household_id = $1`, [homeId])).toHaveLength(0)
    expect(await as(db, OWNER, `select * from public.item where id = $1`, [otherItemId])).toHaveLength(0)
  })

  it('blocks writing into a household you are not in', async () => {
    await expect(
      as(db, OUTSIDER, `insert into public.item (household_id, name) values ($1, 'Intruder')`, [homeId]),
    ).rejects.toThrow(/row-level security/)
    await expect(insertEvent(OUTSIDER, { household_id: homeId, item_id: milkId, type: 'empty' })).rejects.toThrow()
  })

  it('blocks pointing at another household item even with your own household_id', async () => {
    await expect(
      as(
        db,
        OWNER,
        `insert into public.package_size (household_id, item_id, label, base_qty) values ($1, $2, 'x', 1)`,
        [homeId, otherItemId],
      ),
    ).rejects.toThrow(/foreign key/)
  })

  it('gives the anonymous role no access beyond the keep-alive ping', async () => {
    await expect(as(db, null, `select * from public.item`)).rejects.toThrow(/permission denied/)
    await expect(as(db, null, `select * from public.household`)).rejects.toThrow(/permission denied/)
    await expect(as(db, null, `select public.request_to_join('ABCDEFGH', 'x')`)).rejects.toThrow(/permission denied/)
    await expect(as(db, null, `select public.create_household('x', 'y')`)).rejects.toThrow(/permission denied/)
    expect(await as(db, null, `select public.keepalive() as ok`)).toEqual([{ ok: true }])
  })
})

describe('catalog rules', () => {
  it('rejects a duplicate active item name regardless of case or spacing', async () => {
    await expect(
      as(db, PARTNER, `insert into public.item (household_id, name) values ($1, '  milk ')`, [homeId]),
    ).rejects.toThrow(/item_household_name_uq/)
  })

  it('allows only one default package size per item', async () => {
    await as(
      db,
      OWNER,
      `insert into public.package_size (household_id, item_id, label, base_qty, is_default) values ($1, $2, '1 L carton', 1000, true)`,
      [homeId, milkId],
    )
    await expect(
      as(
        db,
        OWNER,
        `insert into public.package_size (household_id, item_id, label, base_qty, is_default) values ($1, $2, '2 L jug', 2000, true)`,
        [homeId, milkId],
      ),
    ).rejects.toThrow(/package_size_one_default_uq/)
  })
})

describe('inventory events are append-only and well-formed', () => {
  let purchaseId: string

  it('records the signed-in member and server time automatically', async () => {
    purchaseId = await insertEvent(PARTNER, {
      household_id: homeId,
      item_id: milkId,
      type: 'purchase',
      qty_base: 2000,
      source: 'shopping',
    })
    const [row] = await as<{ member_id: string }>(db, OWNER, `select member_id from public.inventory_event where id = $1`, [
      purchaseId,
    ])
    expect(row!.member_id).toBe(PARTNER)
  })

  it('cannot be updated or deleted by anyone signed in', async () => {
    await expect(
      as(db, OWNER, `update public.inventory_event set qty_base = 1 where id = $1`, [purchaseId]),
    ).rejects.toThrow(/permission denied/)
    await expect(as(db, OWNER, `delete from public.inventory_event where id = $1`, [purchaseId])).rejects.toThrow(
      /permission denied/,
    )
  })

  it('does not accept a spoofed member or recorded time', async () => {
    await expect(
      insertEvent(OWNER, { household_id: homeId, item_id: milkId, type: 'empty', member_id: PARTNER }),
    ).rejects.toThrow(/permission denied/)
    await expect(
      insertEvent(OWNER, { household_id: homeId, item_id: milkId, type: 'empty', recorded_at: '2020-01-01' }),
    ).rejects.toThrow(/permission denied/)
  })

  it('rejects events dated far in the future', async () => {
    await expect(
      insertEvent(OWNER, { household_id: homeId, item_id: milkId, type: 'empty', occurred_at: '2999-01-01' }),
    ).rejects.toThrow(/row-level security/)
  })

  it.each([
    ['purchase without quantity', { type: 'purchase' }],
    ['purchase of zero', { type: 'purchase', qty_base: 0 }],
    ['lasted without duration', { type: 'lasted', qty_base: 1000 }],
    ['empty with a quantity', { type: 'empty', qty_base: 3 }],
    ['plenty without a minimum', { type: 'plenty' }],
    ['plenty of zero', { type: 'plenty', qty_base: 0 }],
    ['plenty below zero', { type: 'plenty', qty_base: -500 }],
    ['plenty with a duration', { type: 'plenty', qty_base: 1000, duration_days: 3 }],
    ['plenty past the size limit', { type: 'plenty', qty_base: 1e12 }],
    ['unknown type', { type: 'teleported' }],
  ])('rejects malformed event: %s', async (_label, fields) => {
    await expect(insertEvent(OWNER, { household_id: homeId, item_id: milkId, ...fields })).rejects.toThrow(/check/)
  })

  it('accepts manual feedback events that train the model', async () => {
    await insertEvent(OWNER, { household_id: homeId, item_id: milkId, type: 'lasted', qty_base: 1000, duration_days: 3 })
    await insertEvent(OWNER, { household_id: homeId, item_id: milkId, type: 'count', qty_base: 0 })
    await insertEvent(OWNER, { household_id: homeId, item_id: milkId, type: 'low' })
    await insertEvent(OWNER, { household_id: homeId, item_id: milkId, type: 'plenty', qty_base: 4000 })
  })

  it('keeps "plenty" inside the household and lets it be undone', async () => {
    await expect(insertEvent(OUTSIDER, { household_id: homeId, item_id: milkId, type: 'plenty', qty_base: 4000 })).rejects.toThrow()
    const plentyId = await insertEvent(PARTNER, { household_id: homeId, item_id: milkId, type: 'plenty', qty_base: 4000 })
    await insertEvent(PARTNER, { household_id: homeId, item_id: milkId, type: 'void', voids_event_id: plentyId })
    expect(await as(db, OUTSIDER, `select * from public.inventory_event where id = $1`, [plentyId])).toHaveLength(0)
  })

  it('voids an event once, only for the same item, and never voids a void', async () => {
    const eggs = await as<{ id: string }>(
      db,
      OWNER,
      `insert into public.item (household_id, name, tracking_mode) values ($1, 'Eggs', 'counted') returning id`,
      [homeId],
    )
    const eggsId = eggs[0]!.id

    await expect(
      insertEvent(OWNER, { household_id: homeId, item_id: eggsId, type: 'void', voids_event_id: purchaseId }),
    ).rejects.toThrow(/same item/)

    const voidId = await insertEvent(OWNER, {
      household_id: homeId,
      item_id: milkId,
      type: 'void',
      voids_event_id: purchaseId,
    })
    await expect(
      insertEvent(OWNER, { household_id: homeId, item_id: milkId, type: 'void', voids_event_id: purchaseId }),
    ).rejects.toThrow(/inventory_event_single_void_uq/)
    await expect(
      insertEvent(OWNER, { household_id: homeId, item_id: milkId, type: 'void', voids_event_id: voidId }),
    ).rejects.toThrow(/cannot be voided/)
  })
})

describe('stores, brands and prices', () => {
  it('seeds the usual Ontario chains for every new household', async () => {
    const rows = await as<{ name: string }>(db, OWNER, `select name from public.store where household_id = $1 order by sort`, [homeId])
    expect(rows.map((r) => r.name)).toContain('Costco')
    expect(rows.map((r) => r.name)).toContain("Longo's")
    expect(rows).toHaveLength(12)
  })

  it('keeps stores private to their household', async () => {
    expect(await as(db, OUTSIDER, `select * from public.store where household_id = $1`, [homeId])).toHaveLength(0)
  })

  it('lets an item record a brand and a store from its own household only', async () => {
    const [costco] = await as<{ id: string }>(db, OWNER, `select id from public.store where household_id = $1 and name = 'Costco'`, [homeId])
    await as(db, OWNER, `update public.item set brand = 'Kirkland', store_id = $2 where id = $1`, [milkId, costco!.id])
    const [otherStore] = await as<{ id: string }>(db, OUTSIDER, `select id from public.store where household_id = $1 limit 1`, [otherHomeId])
    await expect(as(db, OWNER, `update public.item set store_id = $2 where id = $1`, [milkId, otherStore!.id])).rejects.toThrow(/foreign key/)
  })

  it('records a price only on purchases', async () => {
    await insertEvent(OWNER, { household_id: homeId, item_id: milkId, type: 'purchase', qty_base: 2000, price_cents: 549 })
    await expect(
      insertEvent(OWNER, { household_id: homeId, item_id: milkId, type: 'use', qty_base: 500, price_cents: 100 }),
    ).rejects.toThrow(/inventory_event_price_only_on_purchase/)
  })

  it('rejects duplicate store names', async () => {
    await expect(as(db, PARTNER, `insert into public.store (household_id, name) values ($1, ' costco ')`, [homeId])).rejects.toThrow(/store_household_name_uq/)
  })
})

describe('trip lifecycle', () => {
  let tripId: string
  let eggsId: string

  it('keeps exactly one open trip, even when asked twice', async () => {
    const [a] = await as<{ id: string }>(db, OWNER, `select public.ensure_open_trip($1, '2026-11-01') as id`, [homeId])
    const [b] = await as<{ id: string }>(db, PARTNER, `select public.ensure_open_trip($1, '2026-11-01') as id`, [homeId])
    expect(a!.id).toBe(b!.id)
    tripId = a!.id
    const [eggs] = await as<{ id: string }>(db, OWNER, `select id from public.item where household_id = $1 and name = 'Eggs'`, [homeId])
    eggsId = eggs!.id
  })

  it('does not let outsiders open or finish trips', async () => {
    await expect(as(db, OUTSIDER, `select public.finish_trip($1, '[]'::jsonb, '2026-11-08')`, [tripId])).rejects.toThrow(/trip not found/)
  })

  it('finishes a trip atomically and carries unbought pins forward', async () => {
    await as(db, OWNER, `insert into public.list_override (household_id, item_id, trip_id, action) values ($1, $2, $3, 'pin'), ($1, $4, $3, 'pin')`, [
      homeId,
      milkId,
      tripId,
      eggsId,
    ])
    const purchases = JSON.stringify([{ item_id: milkId, qty_base: 4000, price_cents: 1099 }])
    const [next] = await as<{ id: string }>(db, PARTNER, `select public.finish_trip($1, $2::jsonb, '2026-11-08') as id`, [tripId, purchases])
    expect(next!.id).not.toBe(tripId)

    const [done] = await as<{ completed: boolean }>(db, OWNER, `select completed_at is not null as completed from public.shopping_trip where id = $1`, [tripId])
    expect(done!.completed).toBe(true)
    const bought = await as<{ price_cents: number; member_id: string }>(db, OWNER, `select price_cents, member_id from public.inventory_event where trip_id = $1`, [tripId])
    expect(bought).toEqual([{ price_cents: 1099, member_id: PARTNER }])
    const carried = await as<{ item_id: string }>(db, OWNER, `select item_id from public.list_override where trip_id = $1`, [next!.id])
    expect(carried).toEqual([{ item_id: eggsId }])
  })

  it('refuses to finish the same trip twice', async () => {
    await expect(as(db, OWNER, `select public.finish_trip($1, '[]'::jsonb, '2026-11-08')`, [tripId])).rejects.toThrow(/already finished/)
  })

  it('plans the following week when the date already had a finished trip', async () => {
    const [open] = await as<{ id: string; planned_for: string }>(db, OWNER, `select id, planned_for::text from public.shopping_trip where household_id = $1 and completed_at is null`, [homeId])
    const [next] = await as<{ id: string }>(db, OWNER, `select public.finish_trip($1, '[]'::jsonb, $2::date) as id`, [open!.id, open!.planned_for])
    const [row] = await as<{ planned_for: string }>(db, OWNER, `select planned_for::text from public.shopping_trip where id = $1`, [next!.id])
    expect(row!.planned_for > open!.planned_for).toBe(true)
  })
})

describe('grocery list overrides', () => {
  it('keeps at most one override per item per trip', async () => {
    const [trip] = await as<{ id: string }>(
      db,
      OWNER,
      `select public.ensure_open_trip($1, '2026-10-25') as id`,
      [homeId],
    )
    await as(db, OWNER, `insert into public.list_override (household_id, item_id, trip_id, action) values ($1, $2, $3, 'pin')`, [
      homeId,
      milkId,
      trip!.id,
    ])
    await expect(
      as(db, PARTNER, `insert into public.list_override (household_id, item_id, trip_id, action) values ($1, $2, $3, 'dismiss')`, [
        homeId,
        milkId,
        trip!.id,
      ]),
    ).rejects.toThrow(/list_override_item_id_trip_id_key/)
  })

  it('allows only one main trip per date', async () => {
    const done = `insert into public.shopping_trip (household_id, planned_for, completed_at) values ($1, '2026-09-06', now())`
    await as(db, PARTNER, done, [homeId])
    await expect(as(db, PARTNER, done, [homeId])).rejects.toThrow(/shopping_trip_household_id_planned_for_kind_key/)
  })

  it('allows only one open trip per household', async () => {
    await as(db, OWNER, `select public.ensure_open_trip($1, '2026-10-25')`, [homeId])
    await expect(
      as(db, PARTNER, `insert into public.shopping_trip (household_id, planned_for) values ($1, '2026-11-29')`, [homeId]),
    ).rejects.toThrow(/shopping_trip_one_open_uq/)
  })
})
