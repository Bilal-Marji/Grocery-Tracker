import { beforeAll, describe, expect, it } from 'vitest'
import { addUser, as, createDb, type Db } from './harness'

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

  it('lets an invited partner join, matching email case-insensitively', async () => {
    expect(await as(db, PARTNER, `select * from public.household where id = $1`, [homeId])).toHaveLength(0)

    await as(db, OWNER, `insert into public.household_invite (household_id, email) values ($1, 'partner@example.com')`, [
      homeId,
    ])
    const invites = await as<{ household_name: string; invited_by_name: string }>(
      db,
      PARTNER,
      `select household_name, invited_by_name from public.my_pending_invites()`,
    )
    expect(invites).toEqual([{ household_name: 'Home', invited_by_name: 'Owner' }])

    await as(db, PARTNER, `select public.accept_household_invite($1, 'Partner')`, [homeId])
    const members = await as(db, PARTNER, `select user_id from public.household_member where household_id = $1`, [
      homeId,
    ])
    expect(members).toHaveLength(2)
    expect(await as(db, PARTNER, `select id from public.item where id = $1`, [milkId])).toHaveLength(1)
  })

  it('does not let someone accept an invite they did not receive', async () => {
    await expect(as(db, OUTSIDER, `select public.accept_household_invite($1, 'Sneaky')`, [homeId])).rejects.toThrow(
      /no invitation/,
    )
  })

  it('does not let a non-owner create invites', async () => {
    await expect(
      as(db, PARTNER, `insert into public.household_invite (household_id, email) values ($1, 'x@example.com')`, [
        homeId,
      ]),
    ).rejects.toThrow(/row-level security/)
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
    await expect(as(db, null, `select public.my_pending_invites()`)).rejects.toThrow(/permission denied/)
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
    ['unknown type', { type: 'teleported' }],
  ])('rejects malformed event: %s', async (_label, fields) => {
    await expect(insertEvent(OWNER, { household_id: homeId, item_id: milkId, ...fields })).rejects.toThrow(/check/)
  })

  it('accepts manual feedback events that train the model', async () => {
    await insertEvent(OWNER, { household_id: homeId, item_id: milkId, type: 'lasted', qty_base: 1000, duration_days: 3 })
    await insertEvent(OWNER, { household_id: homeId, item_id: milkId, type: 'count', qty_base: 0 })
    await insertEvent(OWNER, { household_id: homeId, item_id: milkId, type: 'low' })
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

describe('grocery list overrides', () => {
  it('keeps at most one override per item per trip', async () => {
    const [trip] = await as<{ id: string }>(
      db,
      OWNER,
      `insert into public.shopping_trip (household_id, planned_for) values ($1, '2026-10-25') returning id`,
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
    await expect(
      as(db, PARTNER, `insert into public.shopping_trip (household_id, planned_for) values ($1, '2026-10-25')`, [homeId]),
    ).rejects.toThrow(/shopping_trip_household_id_planned_for_kind_key/)
  })
})
