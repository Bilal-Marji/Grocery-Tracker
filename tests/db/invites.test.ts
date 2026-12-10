import { beforeAll, describe, expect, it } from 'vitest'
import { addUser, as, createDb, type Db } from './harness'

const OWNER = '00000000-0000-4000-8000-000000000011'
const PARTNER = '00000000-0000-4000-8000-000000000012'
const OUTSIDER = '00000000-0000-4000-8000-000000000013'
const LATECOMER = '00000000-0000-4000-8000-000000000014'

let db: Db
let homeId: string
let code: string

async function newCode(uid: string, householdId: string) {
  const [row] = await as<{ code: string }>(db, uid, `select public.create_invite_code($1) as code`, [householdId])
  return row!.code
}

beforeAll(async () => {
  db = await createDb()
  await addUser(db, OWNER, 'owner@example.com')
  await addUser(db, PARTNER, 'partner@example.com')
  await addUser(db, OUTSIDER, 'outsider@example.com')
  await addUser(db, LATECOMER, 'late@example.com')
  const [home] = await as<{ id: string }>(db, OWNER, `select public.create_household('Home', 'Alex', 'UTC', 4) as id`)
  homeId = home!.id
  await as(db, OUTSIDER, `select public.create_household('Elsewhere', 'Jordan', 'UTC', 2)`)
})

describe('invite codes', () => {
  it('lets a member create an 8-character unambiguous code', async () => {
    code = await newCode(OWNER, homeId)
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/)
  })

  it('does not let a non-member create a code', async () => {
    await expect(as(db, OUTSIDER, `select public.create_invite_code($1)`, [homeId])).rejects.toThrow(/not a member/)
  })

  it('previews the household for a signed-in person holding the code, never signed out', async () => {
    const rows = await as(db, LATECOMER, `select * from public.invite_preview($1)`, [code.toLowerCase()])
    expect(rows).toEqual([{ household_name: 'Home', invited_by_name: 'Alex' }])
    expect(await as(db, LATECOMER, `select * from public.invite_preview('ZZZZZZZZ')`)).toEqual([])
    await expect(as(db, null, `select * from public.invite_preview($1)`, [code])).rejects.toThrow(/permission denied/)
  })

  it('does not let anon read the code table or join', async () => {
    await expect(as(db, null, `select * from public.household_invite_code`)).rejects.toThrow(/permission denied/)
    await expect(as(db, null, `select public.join_with_code($1, 'X')`, [code])).rejects.toThrow(/permission denied/)
  })

  it('joins a household with a valid code', async () => {
    const [row] = await as<{ id: string }>(db, PARTNER, `select public.join_with_code($1, 'Sam') as id`, [code])
    expect(row!.id).toBe(homeId)
    const members = await as(db, PARTNER, `select user_id from public.household_member where household_id = $1`, [homeId])
    expect(members).toHaveLength(2)
  })

  it('rejects someone who already belongs to a household', async () => {
    await expect(as(db, OUTSIDER, `select public.join_with_code($1, 'Jordan')`, [code])).rejects.toThrow(
      /you already belong to a household/,
    )
  })

  it('lets any member list codes, but hides them from outsiders', async () => {
    expect(await as(db, PARTNER, `select code from public.household_invite_code where household_id = $1`, [homeId])).toHaveLength(1)
    expect(await as(db, OUTSIDER, `select code from public.household_invite_code where household_id = $1`, [homeId])).toHaveLength(0)
    await as(db, OUTSIDER, `update public.household_invite_code set revoked_at = now() where code = $1`, [code])
    expect(await as(db, LATECOMER, `select * from public.invite_preview($1)`, [code])).toHaveLength(1)
  })

  it('rejects a revoked code', async () => {
    const revoked = await newCode(PARTNER, homeId)
    await as(db, PARTNER, `update public.household_invite_code set revoked_at = now() where code = $1`, [revoked])
    expect(await as(db, LATECOMER, `select * from public.invite_preview($1)`, [revoked])).toEqual([])
    await expect(as(db, LATECOMER, `select public.join_with_code($1, 'Riley')`, [revoked])).rejects.toThrow(/invalid or has expired/)
  })

  it('rejects an expired code', async () => {
    const expired = await newCode(OWNER, homeId)
    await db.query(`update public.household_invite_code set expires_at = now() - interval '1 minute' where code = $1`, [expired])
    expect(await as(db, LATECOMER, `select * from public.invite_preview($1)`, [expired])).toEqual([])
    await expect(as(db, LATECOMER, `select public.join_with_code($1, 'Riley')`, [expired])).rejects.toThrow(/invalid or has expired/)
  })

  it('keeps a code reusable until it expires', async () => {
    const [row] = await as<{ id: string }>(db, LATECOMER, `select public.join_with_code($1, 'Riley') as id`, [code])
    expect(row!.id).toBe(homeId)
  })

  it('removes the old email invites', async () => {
    await expect(as(db, OWNER, `select public.my_pending_invites()`)).rejects.toThrow(/does not exist/)
  })
})
