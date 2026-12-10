import { beforeEach, describe, expect, it } from 'vitest'
import { addUser, as, createDb, requestAndApprove, type Db } from './harness'

const OWNER = '00000000-0000-4000-8000-000000000031'
const ADMIN = '00000000-0000-4000-8000-000000000032'
const MEMBER = '00000000-0000-4000-8000-000000000033'
const NEWCOMER = '00000000-0000-4000-8000-000000000034'
const OTHER_OWNER = '00000000-0000-4000-8000-000000000035'
const OTHER_MEMBER = '00000000-0000-4000-8000-000000000036'

let db: Db
let homeId: string
let otherId: string
let code: string

async function roles(householdId = homeId) {
  const res = await db.query<{ user_id: string; role: string }>(`select user_id, role from public.household_member where household_id = $1`, [
    householdId,
  ])
  return Object.fromEntries(res.rows.map((r) => [r.user_id, r.role]))
}

async function request(uid: string, name = 'Riley'): Promise<string> {
  const [row] = await as<{ id: string }>(db, uid, `select public.request_to_join($1, $2) as id`, [code, name])
  return row!.id
}

beforeEach(async () => {
  db = await createDb()
  for (const [id, email] of [
    [OWNER, 'owner@example.com'],
    [ADMIN, 'admin@example.com'],
    [MEMBER, 'member@example.com'],
    [NEWCOMER, 'new@example.com'],
    [OTHER_OWNER, 'other-owner@example.com'],
    [OTHER_MEMBER, 'other-member@example.com'],
  ] as const) {
    await addUser(db, id, email)
  }
  const [home] = await as<{ id: string }>(db, OWNER, `select public.create_household('Home', 'Alex', 'UTC', 4) as id`)
  homeId = home!.id
  const [c] = await as<{ code: string }>(db, OWNER, `select public.create_invite_code($1) as code`, [homeId])
  code = c!.code
  await requestAndApprove(db, OWNER, ADMIN, code, 'Sam')
  await requestAndApprove(db, OWNER, MEMBER, code, 'Jordan')
  await as(db, OWNER, `select public.set_member_role($1, 'admin')`, [ADMIN])

  const [other] = await as<{ id: string }>(db, OTHER_OWNER, `select public.create_household('Cottage', 'Casey', 'UTC', 2) as id`)
  otherId = other!.id
  const [oc] = await as<{ code: string }>(db, OTHER_OWNER, `select public.create_invite_code($1) as code`, [otherId])
  await requestAndApprove(db, OTHER_OWNER, OTHER_MEMBER, oc!.code, 'Robin')
})

describe('join requests', () => {
  it('waits for approval instead of joining', async () => {
    await request(NEWCOMER)
    expect(await roles()).not.toHaveProperty(NEWCOMER)
    expect(await as(db, NEWCOMER, `select household_name from public.my_join_request()`)).toEqual([{ household_name: 'Home' }])
  })

  it('shows requests to the owner and admins only', async () => {
    await request(NEWCOMER)
    expect(await as(db, OWNER, `select display_name from public.household_join_request`)).toEqual([{ display_name: 'Riley' }])
    expect(await as(db, ADMIN, `select display_name from public.household_join_request`)).toHaveLength(1)
    expect(await as(db, MEMBER, `select display_name from public.household_join_request`)).toHaveLength(0)
    expect(await as(db, OTHER_OWNER, `select display_name from public.household_join_request`)).toHaveLength(0)
  })

  it('lets an admin approve and a member not', async () => {
    const id = await request(NEWCOMER)
    await expect(as(db, MEMBER, `select public.approve_join_request($1)`, [id])).rejects.toThrow(/not found/)
    await expect(as(db, OTHER_OWNER, `select public.approve_join_request($1)`, [id])).rejects.toThrow(/not found/)
    await as(db, ADMIN, `select public.approve_join_request($1)`, [id])
    expect((await roles())[NEWCOMER]).toBe('member')
    expect(await as(db, NEWCOMER, `select * from public.my_join_request()`)).toEqual([])
  })

  it('lets an admin decline, and the person cancel their own', async () => {
    const id = await request(NEWCOMER)
    await expect(as(db, MEMBER, `select public.decline_join_request($1)`, [id])).rejects.toThrow(/not found/)
    await as(db, ADMIN, `select public.decline_join_request($1)`, [id])
    expect(await as(db, NEWCOMER, `select * from public.my_join_request()`)).toEqual([])
    await request(NEWCOMER)
    await as(db, NEWCOMER, `select public.cancel_join_request()`)
    expect(await as(db, OWNER, `select * from public.household_join_request`)).toEqual([])
  })

  it('keeps one request per person: a new one replaces the old', async () => {
    await request(NEWCOMER, 'First')
    await request(NEWCOMER, 'Second')
    expect(await as(db, OWNER, `select display_name from public.household_join_request`)).toEqual([{ display_name: 'Second' }])
  })

  it('moves a member of another household over when approved', async () => {
    const id = await request(OTHER_MEMBER)
    await as(db, OWNER, `select public.approve_join_request($1)`, [id])
    expect((await roles())[OTHER_MEMBER]).toBe('member')
    expect(await roles(otherId)).toEqual({ [OTHER_OWNER]: 'owner' })
  })

  it('makes an owner with other members hand over first', async () => {
    await expect(request(OTHER_OWNER)).rejects.toThrow(/hand over ownership/)
  })

  it('re-checks that at approval time, and tells the approver why', async () => {
    // Asked while the only one there, then someone joined their household.
    await as(db, OTHER_MEMBER, `select public.leave_household()`)
    const id = await request(OTHER_OWNER)
    const [oc] = await as<{ code: string }>(db, OTHER_OWNER, `select public.create_invite_code($1) as code`, [otherId])
    await requestAndApprove(db, OTHER_OWNER, OTHER_MEMBER, oc!.code, 'Robin')
    await expect(as(db, OWNER, `select public.approve_join_request($1)`, [id])).rejects.toThrow(/they now own a household/)
  })

  it('never has two owners in a household', async () => {
    await expect(db.query(`update public.household_member set role = 'owner' where user_id = $1`, [ADMIN])).rejects.toThrow(
      /household_member_one_owner/,
    )
  })

  it('keeps one owner through a hand-over and when the new owner leaves', async () => {
    await as(db, OWNER, `select public.transfer_ownership($1)`, [MEMBER])
    expect(await roles()).toEqual({ [OWNER]: 'admin', [ADMIN]: 'admin', [MEMBER]: 'owner' })
    await as(db, MEMBER, `select public.leave_household()`)
    const owners = Object.values(await roles()).filter((r) => r === 'owner')
    expect(owners).toHaveLength(1)
  })

  it('does not show join requests through realtime', async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_publication_tables where tablename in ('household_join_request', 'household_member')`,
    )
    expect(rows[0]!.n).toBe(0)
    // The publication itself exists here, so this isn't passing by accident.
    const pub = await db.query<{ n: number }>(`select count(*)::int as n from pg_publication_tables where tablename = 'inventory_event'`)
    expect(pub.rows[0]!.n).toBe(1)
  })

  it('rejects a request from someone already in the household', async () => {
    await expect(request(MEMBER)).rejects.toThrow(/already in this household/)
  })

  it('never lets people write requests directly', async () => {
    await expect(
      as(db, NEWCOMER, `insert into public.household_join_request (household_id, user_id, display_name) values ($1, $2, 'X')`, [homeId, NEWCOMER]),
    ).rejects.toThrow(/permission denied/)
    const id = await request(NEWCOMER)
    await expect(as(db, NEWCOMER, `delete from public.household_join_request where id = $1`, [id])).rejects.toThrow(/permission denied/)
  })
})

describe('roles', () => {
  it('lets only the owner make or unmake admins', async () => {
    await expect(as(db, ADMIN, `select public.set_member_role($1, 'admin')`, [MEMBER])).rejects.toThrow(/only the owner/)
    await expect(as(db, OWNER, `select public.set_member_role($1, 'owner')`, [MEMBER])).rejects.toThrow(/admin or member/)
    await as(db, OWNER, `select public.set_member_role($1, 'member')`, [ADMIN])
    expect((await roles())[ADMIN]).toBe('member')
  })

  it('lets admins remove regular members only', async () => {
    await expect(as(db, ADMIN, `select public.remove_member($1)`, [OWNER])).rejects.toThrow(/regular members/)
    await as(db, ADMIN, `select public.remove_member($1)`, [MEMBER])
    expect(await roles()).not.toHaveProperty(MEMBER)
    await expect(as(db, MEMBER, `select public.remove_member($1)`, [ADMIN])).rejects.toThrow(/owner or an admin/)
  })

  it('lets the owner remove an admin', async () => {
    await as(db, OWNER, `select public.remove_member($1)`, [ADMIN])
    expect(await roles()).not.toHaveProperty(ADMIN)
  })

  it('blocks removing members by deleting rows directly', async () => {
    await expect(as(db, OWNER, `delete from public.household_member where user_id = $1`, [MEMBER])).rejects.toThrow(/permission denied/)
  })

  it('lets admins edit the household settings, not members', async () => {
    await as(db, ADMIN, `update public.household set name = 'Casa' where id = $1`, [homeId])
    await as(db, MEMBER, `update public.household set name = 'Nope' where id = $1`, [homeId])
    const { rows } = await db.query<{ name: string }>(`select name from public.household where id = $1`, [homeId])
    expect(rows[0]!.name).toBe('Casa')
  })

  it('keeps people from changing their own role', async () => {
    await expect(as(db, MEMBER, `update public.household_member set role = 'owner' where user_id = $1`, [MEMBER])).rejects.toThrow(/permission denied/)
  })

  it('hands the household to an admin first when the owner leaves', async () => {
    await as(db, OWNER, `select public.leave_household()`)
    expect(await roles()).toEqual({ [ADMIN]: 'owner', [MEMBER]: 'member' })
  })
})
