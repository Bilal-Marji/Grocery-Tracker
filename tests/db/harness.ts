import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'

// Runs the real migrations in an in-process Postgres (PGlite), with a minimal stand-in for the
// pieces of Supabase the schema relies on: the anon/authenticated roles, auth.users and auth.uid(),
// and Supabase's default table grants. This lets RLS be tested without Docker or a cloud project.
const SUPABASE_SHIM = `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;

  create schema auth;
  create table auth.users (id uuid primary key, email text not null);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated;

  create publication supabase_realtime;

  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`

const MIGRATIONS_DIR = join(import.meta.dirname, '..', '..', 'supabase', 'migrations')

export type Db = PGlite

export async function createDb(): Promise<Db> {
  const db = new PGlite()
  await db.exec(SUPABASE_SHIM)
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()
  for (const file of files) {
    await db.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'))
  }
  return db
}

export async function addUser(db: Db, id: string, email: string): Promise<void> {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email])
}

/** Runs one statement as a signed-in user (or anon when uid is null), in its own transaction. */
export async function as<T = Record<string, unknown>>(
  db: Db,
  uid: string | null,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${uid === null ? 'anon' : 'authenticated'}`)
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? ''])
    const res = await tx.query<T>(sql, params)
    return res.rows
  })
}

/** The full join flow: `uid` asks to join with `code`, then `approver` (owner or admin) lets them in. */
export async function requestAndApprove(db: Db, approver: string, uid: string, code: string, name: string): Promise<void> {
  const [req] = await as<{ id: string | null }>(db, uid, `select public.request_to_join($1, $2) as id`, [code, name])
  if (!req?.id) throw new Error(`no join request for code ${code}`)
  await as(db, approver, `select public.approve_join_request($1)`, [req.id])
}
