import { beforeEach, describe, expect, it } from 'vitest'
import { addUser, as, createDb, type Db } from './harness'

const OWNER = '00000000-0000-4000-8000-000000000011'
const PARTNER = '00000000-0000-4000-8000-000000000012'
const THIRD = '00000000-0000-4000-8000-000000000013'
const OUTSIDER = '00000000-0000-4000-8000-000000000014'

let db: Db
let homeId: string

async function join(uid: string, email: string, name: string) {
  await as(db, OWNER, `insert into public.household_invite (household_id, email) values ($1, $2)`, [homeId, email])
  await as(db, uid, `select public.accept_household_invite($1, $2)`, [homeId, name])
}

async function roles() {
  const res = await db.query<{ user_id: string; role: string }>(
    `select user_id, role from public.household_member where household_id = $1 order by joined_at`,
    [homeId],
  )
  return Object.fromEntries(res.rows.map((r) => [r.user_id, r.role]))
}

beforeEach(async () => {
  db = await createDb()
  await addUser(db, OWNER, 'owner@example.com')
  await addUser(db, PARTNER, 'partner@example.com')
  await addUser(db, THIRD, 'third@example.com')
  await addUser(db, OUTSIDER, 'outsider@example.com')
  const [home] = await as<{ id: string }>(db, OWNER, `select public.create_household('Home', 'Owner', 'UTC', 4) as id`)
  homeId = home!.id
  await join(PARTNER, 'partner@example.com', 'Partner')
  await join(THIRD, 'third@example.com', 'Third')
})

describe('membership management', () => {
  it('owner can edit household settings, members cannot', async () => {
    await as(db, OWNER, `update public.household set name = 'Casa', people_count = 3, shopping_dow = 5 where id = $1`, [
      homeId,
    ])
    await as(db, PARTNER, `update public.household set name = 'Nope' where id = $1`, [homeId])
    const res = await db.query<{ name: string; people_count: number }>(`select name, people_count from public.household`)
    expect(res.rows[0]).toMatchObject({ name: 'Casa', people_count: 3 })
  })

  it('a member can rename themselves only', async () => {
    await as(db, PARTNER, `update public.household_member set display_name = 'P2' where user_id = $1`, [PARTNER])
    await as(db, PARTNER, `update public.household_member set display_name = 'Hacked' where user_id = $1`, [OWNER])
    const res = await db.query<{ user_id: string; display_name: string }>(
      `select user_id, display_name from public.household_member`,
    )
    const names = Object.fromEntries(res.rows.map((r) => [r.user_id, r.display_name]))
    expect(names[PARTNER]).toBe('P2')
    expect(names[OWNER]).toBe('Owner')
  })

  it('a member leaving just removes them', async () => {
    await as(db, THIRD, `select public.leave_household()`)
    expect(await roles()).toEqual({ [OWNER]: 'owner', [PARTNER]: 'member' })
  })

  it('owner leaving hands ownership to the earliest-joined member', async () => {
    await as(db, OWNER, `select public.leave_household()`)
    expect(await roles()).toEqual({ [PARTNER]: 'owner', [THIRD]: 'member' })
  })

  it('last member leaving deletes the household and its data', async () => {
    await as(db, THIRD, `select public.leave_household()`)
    await as(db, PARTNER, `select public.leave_household()`)
    await as(db, OWNER, `select public.leave_household()`)
    const res = await db.query(`select id from public.household where id = $1`, [homeId])
    expect(res.rows).toHaveLength(0)
  })

  it('owner can remove a member but not themselves; members cannot remove', async () => {
    await expect(as(db, PARTNER, `select public.remove_member($1)`, [THIRD])).rejects.toThrow(/only the owner/)
    await expect(as(db, OWNER, `select public.remove_member($1)`, [OWNER])).rejects.toThrow(/leave_household/)
    await expect(as(db, OWNER, `select public.remove_member($1)`, [OUTSIDER])).rejects.toThrow(/not a member/)
    await as(db, OWNER, `select public.remove_member($1)`, [THIRD])
    expect(await roles()).toEqual({ [OWNER]: 'owner', [PARTNER]: 'member' })
  })

  it('owner can transfer ownership to a member only', async () => {
    await expect(as(db, PARTNER, `select public.transfer_ownership($1)`, [PARTNER])).rejects.toThrow(/only the owner/)
    await expect(as(db, OWNER, `select public.transfer_ownership($1)`, [OUTSIDER])).rejects.toThrow(/not a member/)
    await as(db, OWNER, `select public.transfer_ownership($1)`, [THIRD])
    expect(await roles()).toEqual({ [OWNER]: 'member', [PARTNER]: 'member', [THIRD]: 'owner' })
  })

  it('delete_my_account leaves the household and deletes the auth user', async () => {
    await as(db, OWNER, `select public.delete_my_account()`)
    expect(await roles()).toEqual({ [PARTNER]: 'owner', [THIRD]: 'member' })
    const users = await db.query(`select id from auth.users where id = $1`, [OWNER])
    expect(users.rows).toHaveLength(0)
  })

  it('anon cannot call the RPCs', async () => {
    await expect(as(db, null, `select public.leave_household()`)).rejects.toThrow()
    await expect(as(db, null, `select public.delete_my_account()`)).rejects.toThrow()
  })
})
