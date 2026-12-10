import { beforeEach, describe, expect, it } from 'vitest'
import { addUser, as, createDb, type Db } from './harness'

// Attacks straight at the database, the way someone skipping the website would: floods, oversize
// values, caps. Every limit must hold here, not just in the app.
const OWNER = '00000000-0000-4000-8000-000000000021'
const PARTNER = '00000000-0000-4000-8000-000000000022'
const STRANGER = '00000000-0000-4000-8000-000000000023'

let db: Db
let homeId: string
let itemId: string

const lowEvents = (n: number) =>
  `insert into public.inventory_event (household_id, item_id, type) select $1, $2, 'low' from generate_series(1, ${n})`

beforeEach(async () => {
  db = await createDb()
  await addUser(db, OWNER, 'owner@example.com')
  await addUser(db, PARTNER, 'partner@example.com')
  await addUser(db, STRANGER, 'stranger@example.com')
  const [home] = await as<{ id: string }>(db, OWNER, `select public.create_household('Home', 'Alex', 'UTC', 4) as id`)
  homeId = home!.id
  const [code] = await as<{ code: string }>(db, OWNER, `select public.create_invite_code($1) as code`, [homeId])
  await as(db, PARTNER, `select public.join_with_code($1, 'Sam')`, [code!.code])
  const [item] = await as<{ id: string }>(db, OWNER, `insert into public.item (household_id, name) values ($1, 'Milk') returning id`, [homeId])
  itemId = item!.id
})

describe('per-person rate limits', () => {
  it('stops a flood of writes', async () => {
    // One batch, so it can't straddle two minute windows.
    await expect(as(db, PARTNER, lowEvents(301), [homeId, itemId])).rejects.toThrow(/rate limit exceeded: writes\/minute/)
    // The blocked batch rolled back entirely.
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.inventory_event where member_id = $1`, [PARTNER])
    expect(rows[0]!.n).toBe(0)
    // One person's flood doesn't block the rest of the household.
    await as(db, OWNER, lowEvents(5), [homeId, itemId])
  })

  it('keeps blocking within the window once the limit is reached', async () => {
    await db.query(
      `insert into private.rate_limit (subject, bucket, window_start, hits)
       values ($1, 'writes/hour', date_bin('1 hour', now(), timestamptz '2000-01-01 00:00:00+00'), 2000)
       on conflict (subject, bucket, window_start) do update set hits = 2000`,
      [PARTNER],
    )
    await expect(as(db, PARTNER, lowEvents(1), [homeId, itemId])).rejects.toThrow(/writes\/hour/)
    await expect(as(db, PARTNER, lowEvents(1), [homeId, itemId])).rejects.toThrow(/writes\/hour/)
  })

  it('limits invite lookups, so codes cannot be guessed', async () => {
    for (let i = 0; i < 20; i++) await as(db, STRANGER, `select * from public.invite_preview('ZZZZZZZZ')`)
    await expect(as(db, STRANGER, `select * from public.invite_preview('ZZZZZZZZ')`)).rejects.toThrow(/rate limit exceeded/)
  })

  it('limits trip finishing and the size of one trip', async () => {
    const [trip] = await as<{ id: string }>(db, OWNER, `select public.ensure_open_trip($1, '2026-12-13') as id`, [homeId])
    const tooMany = JSON.stringify(Array.from({ length: 151 }, () => ({ item_id: itemId, qty_base: 1 })))
    await expect(as(db, OWNER, `select public.finish_trip($1, $2::jsonb, '2026-12-20')`, [trip!.id, tooMany])).rejects.toThrow(/at most 150/)
    await expect(as(db, OWNER, `select public.finish_trip($1, '{"a":1}'::jsonb, '2026-12-20')`, [trip!.id])).rejects.toThrow(/at most 150/)
  })

  it('limits creating households', async () => {
    for (let i = 0; i < 5; i++) {
      await as(db, STRANGER, `select public.create_household('H', 'X', 'UTC', 2)`)
      await as(db, STRANGER, `select public.leave_household()`)
    }
    await expect(as(db, STRANGER, `select public.create_household('H', 'X', 'UTC', 2)`)).rejects.toThrow(/rate limit exceeded/)
  })
})

describe('per-household caps', () => {
  it('caps active invite codes at 10', async () => {
    for (let i = 0; i < 9; i++) await as(db, OWNER, `select public.create_invite_code($1)`, [homeId])
    await expect(as(db, OWNER, `select public.create_invite_code($1)`, [homeId])).rejects.toThrow(/10 active invite codes/)
  })

  it('caps items at 500', async () => {
    await db.query(`insert into public.item (household_id, name) select $1, 'Item ' || g from generate_series(1, 499) g`, [homeId])
    await expect(as(db, OWNER, `insert into public.item (household_id, name) values ($1, 'One too many')`, [homeId])).rejects.toThrow(/500 items/)
  })

  it('caps stores at 60', async () => {
    await db.query(`insert into public.store (household_id, name) select $1, 'Store ' || g from generate_series(1, 48) g`, [homeId])
    await expect(as(db, OWNER, `insert into public.store (household_id, name) values ($1, 'One too many')`, [homeId])).rejects.toThrow(/60 stores/)
  })

  it('caps package sizes at 10 per item', async () => {
    await db.query(`insert into public.package_size (household_id, item_id, label, base_qty) select $1, $2, g || ' L', g from generate_series(1, 10) g`, [homeId, itemId])
    await expect(
      as(db, OWNER, `insert into public.package_size (household_id, item_id, label, base_qty) values ($1, $2, 'More', 1)`, [homeId, itemId]),
    ).rejects.toThrow(/10 sizes per item/)
  })

  it('caps members at 12', async () => {
    await db.query(`insert into auth.users (id, email) select gen_random_uuid(), 'm' || g || '@example.com' from generate_series(1, 10) g`)
    await db.query(
      `insert into public.household_member (household_id, user_id, display_name) select $1, id, 'M' from auth.users where email like 'm%@example.com'`,
      [homeId],
    )
    const [code] = await as<{ code: string }>(db, OWNER, `select public.create_invite_code($1) as code`, [homeId])
    await expect(as(db, STRANGER, `select public.join_with_code($1, 'Jordan')`, [code!.code])).rejects.toThrow(/12 members/)
  })

  it('caps events at 3000 a day per household', async () => {
    await db.query(lowEvents(3000), [homeId, itemId])
    await expect(as(db, OWNER, lowEvents(1), [homeId, itemId])).rejects.toThrow(/events\/day/)
  })
})

describe('bounds and validation', () => {
  it('rejects huge numbers that would break date maths in the app', async () => {
    await expect(as(db, OWNER, `update public.item set min_on_hand = 1e12 where id = $1`, [itemId])).rejects.toThrow(/item_numbers_bounded/)
    await expect(as(db, OWNER, `update public.item set prior_days_per_package = 100000 where id = $1`, [itemId])).rejects.toThrow(
      /item_numbers_bounded/,
    )
    await expect(
      as(db, OWNER, `insert into public.inventory_event (household_id, item_id, type, qty_base, duration_days) values ($1, $2, 'lasted', 1, 1e9)`, [
        homeId,
        itemId,
      ]),
    ).rejects.toThrow(/inventory_event_duration_bounded/)
  })

  it('rejects an unknown time zone on edit', async () => {
    await expect(as(db, OWNER, `update public.household set timezone = 'Mars/Olympus' where id = $1`, [homeId])).rejects.toThrow(/unknown time zone/)
    await as(db, OWNER, `update public.household set timezone = 'America/Toronto' where id = $1`, [homeId])
  })
})

describe('attacks from the security review', () => {
  it('counts wrong code guesses, so joining cannot be brute-forced', async () => {
    for (let i = 0; i < 10; i++) {
      expect(await as(db, STRANGER, `select public.join_with_code('ZZZZZZZZ', 'X') as id`)).toEqual([{ id: null }])
    }
    const [code] = await as<{ code: string }>(db, OWNER, `select public.create_invite_code($1) as code`, [homeId])
    await expect(as(db, STRANGER, `select public.join_with_code($1, 'X')`, [code!.code])).rejects.toThrow(/rate limit exceeded/)
  })

  it('lets an owner past their daily write limit still leave or delete their account', async () => {
    await db.query(
      `insert into private.rate_limit (subject, bucket, window_start, hits)
       values ($1, 'writes/day', date_bin('1 day', now(), timestamptz '2000-01-01 00:00:00+00'), 8000)
       on conflict (subject, bucket, window_start) do update set hits = 8000`,
      [OWNER],
    )
    await as(db, OWNER, `select public.delete_my_account()`)
    const { rows } = await db.query<{ role: string }>(`select role from public.household_member where user_id = $1`, [PARTNER])
    expect(rows[0]!.role).toBe('owner')
  })

  it('finishes two full trips in a minute', async () => {
    const full = JSON.stringify(Array.from({ length: 150 }, () => ({ item_id: itemId, qty_base: 1 })))
    for (const next of ['2026-12-20', '2026-12-27']) {
      const [trip] = await as<{ id: string }>(db, OWNER, `select public.ensure_open_trip($1, '2026-12-13') as id`, [homeId])
      await as(db, OWNER, `select public.finish_trip($1, $2::jsonb, $3::date)`, [trip!.id, full, next])
    }
    // The trusted flag doesn't leak past the trip: an ordinary flood is still stopped.
    await expect(as(db, OWNER, lowEvents(301), [homeId, itemId])).rejects.toThrow(/writes\/minute/)
  })

  it('keeps revoked codes revoked and makes codes only through the RPC', async () => {
    const [code] = await as<{ code: string }>(db, OWNER, `select public.create_invite_code($1) as code`, [homeId])
    await as(db, OWNER, `update public.household_invite_code set revoked_at = now() where code = $1`, [code!.code])
    await expect(as(db, OWNER, `update public.household_invite_code set revoked_at = null where code = $1`, [code!.code])).rejects.toThrow(
      /stays revoked/,
    )
    await expect(
      as(db, OWNER, `insert into public.household_invite_code (code, household_id, created_by, expires_at) values ('ABCDEFGH', $1, $2, '9999-01-01')`, [
        homeId,
        OWNER,
      ]),
    ).rejects.toThrow(/permission denied/)
  })

  it('stops rows moving between items or households to dodge caps', async () => {
    const [other] = await as<{ id: string }>(db, OWNER, `insert into public.item (household_id, name) values ($1, 'Eggs') returning id`, [homeId])
    const [size] = await as<{ id: string }>(
      db,
      OWNER,
      `insert into public.package_size (household_id, item_id, label, base_qty) values ($1, $2, '1 L', 1000) returning id`,
      [homeId, itemId],
    )
    await expect(as(db, OWNER, `update public.package_size set item_id = $1 where id = $2`, [other!.id, size!.id])).rejects.toThrow(/permission denied/)
    await expect(as(db, OWNER, `update public.item set household_id = gen_random_uuid() where id = $1`, [itemId])).rejects.toThrow()
  })

  it('caps un-archiving items too', async () => {
    const [old] = await as<{ id: string }>(
      db,
      OWNER,
      `insert into public.item (household_id, name, archived_at) values ($1, 'Old', now()) returning id`,
      [homeId],
    )
    await db.query(`insert into public.item (household_id, name) select $1, 'Item ' || g from generate_series(1, 499) g`, [homeId])
    await expect(as(db, OWNER, `update public.item set archived_at = null where id = $1`, [old!.id])).rejects.toThrow(/500 items/)
  })
})

describe('limits never block clean-up', () => {
  it('deletes an account whose household holds lots of data', async () => {
    await db.query(`insert into public.inventory_event (household_id, item_id, type, member_id) select $1, $2, 'low', $3 from generate_series(1, 400)`, [
      homeId,
      itemId,
      PARTNER,
    ])
    // Clearing 400 events' author (a cascade) doesn't count as the partner's writes.
    await as(db, PARTNER, `select public.delete_my_account()`)
    // Deleting the last member cascades the whole household.
    await as(db, OWNER, `select public.delete_my_account()`)
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.inventory_event`)
    expect(rows[0]!.n).toBe(0)
  })
})
