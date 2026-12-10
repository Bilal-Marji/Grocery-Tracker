-- Brick wall, part 1: limits that hold even when someone calls the API directly.
--   * Per-person rate limits on every insert and update, and on every RPC that does work.
--   * Per-household caps on everything a household can grow (items, stores, sizes, codes, members,
--     trips, events).
--   * Upper bounds on every number, a valid time zone on edit, at most one open trip per household.
--   * invite_preview needs an account (signed-out callers could guess codes for free).
--   * pg_graphql is dropped: the app only uses the REST API, so it's just extra surface.
--   * A blocked or failed call must still count: functions that check a guessable value (invite
--     codes) answer "no match" instead of raising, so the attempt is committed with its count.

-- =====================================================================================
-- Rate limiting
-- =====================================================================================
-- Fixed windows per subject (a person, or a household for household-wide limits). A blocked call
-- rolls back its own increment, so the count stays at the limit until the window ends.
create table private.rate_limit (
  subject       uuid not null,
  bucket        text not null,
  window_start  timestamptz not null,
  hits          integer not null,
  primary key (subject, bucket, window_start)
);
revoke all on private.rate_limit from public, anon, authenticated;

create function private.take(p_subject uuid, p_bucket text, p_limit integer, p_window interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_start timestamptz := date_bin(p_window, now(), timestamptz '2000-01-01 00:00:00+00');
  v_hits  integer;
begin
  if p_subject is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  insert into private.rate_limit as r (subject, bucket, window_start, hits)
  values (p_subject, p_bucket, v_start, 1)
  on conflict (subject, bucket, window_start) do update set hits = r.hits + 1
  returning r.hits into v_hits;
  if v_hits > p_limit then
    raise exception 'rate limit exceeded: %', p_bucket using errcode = 'P0001';
  end if;
  -- Old windows for this subject are useless; drop them while we're here (cheap: primary key prefix).
  delete from private.rate_limit
  where subject = p_subject and bucket = p_bucket and window_start < now() - interval '2 days';
  -- Now and then, everyone's stale windows (people who stopped using the app).
  if random() < 0.001 then
    delete from private.rate_limit where window_start < now() - interval '2 days';
  end if;
end;
$$;
revoke all on function private.take(uuid, text, integer, interval) from public, anon, authenticated;

-- For security-invoker RPCs: limits the caller only (the private schema isn't exposed by the API,
-- and even if it were, a caller could only throttle themselves).
create function private.take_mine(p_bucket text, p_limit integer, p_window interval)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.take(auth.uid(), p_bucket, p_limit, p_window);
$$;
revoke all on function private.take_mine(text, integer, interval) from public, anon;
grant execute on function private.take_mine(text, integer, interval) to authenticated;

-- Trusted server functions switch the per-person write limit off for their own writes, so a busy
-- day can never stop someone leaving, deleting their account, or finishing a trip (those have their
-- own limits). Transaction-local, and set_config isn't reachable through the API.
create function private.trusted(p_on boolean)
returns void
language sql
set search_path = ''
as $$
  select pg_catalog.set_config('grocery.trusted', case when p_on then 'on' else 'off' end, true);
$$;
revoke all on function private.trusted(boolean) from public, anon, authenticated;

-- The same for security-invoker RPCs (finish_trip). Only reachable from SQL inside our own
-- functions: the private schema isn't exposed by the API.
create function private.trusted_mine(p_on boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.trusted(p_on);
$$;
revoke all on function private.trusted_mine(boolean) from public, anon;
grant execute on function private.trusted_mine(boolean) to authenticated;

-- Every insert and update a person makes, on any household table. Writes made by the database
-- itself (cascades, seed triggers: trigger depth > 1), by server roles (no auth.uid()) and by trusted
-- functions don't count.
create function private.limit_writes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or pg_catalog.pg_trigger_depth() > 1
     or pg_catalog.current_setting('grocery.trusted', true) = 'on' then
    return new;
  end if;
  perform private.take(v_uid, 'writes/minute', 300, interval '1 minute');
  perform private.take(v_uid, 'writes/hour', 2000, interval '1 hour');
  perform private.take(v_uid, 'writes/day', 8000, interval '1 day');
  return new;
end;
$$;
revoke all on function private.limit_writes() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['household', 'household_member', 'household_invite_code', 'item', 'package_size',
                           'shopping_trip', 'inventory_event', 'list_override', 'store'] loop
    execute format(
      'create trigger %I before insert or update on public.%I for each row execute function private.limit_writes()',
      t || '_limit_writes', t);
  end loop;
end;
$$;

-- =====================================================================================
-- Per-household caps
-- =====================================================================================
create function private.enforce_caps()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Updates only matter where they can grow a capped set: un-archiving an item, un-revoking or
  -- extending a code (both blocked outright below), so nothing else is re-checked on update.
  if tg_op = 'UPDATE' then
    if tg_table_name <> 'item' or not (old.archived_at is not null and new.archived_at is null) then
      return new;
    end if;
  end if;
  -- Not a member: row security rejects this write anyway, so don't let it take the lock below.
  -- (household_member rows are only added by our own functions, for people not in it yet.)
  if tg_table_name <> 'household_member' and auth.uid() is not null
     and not private.is_household_member(new.household_id) then
    return new;
  end if;
  -- One writer per household and table at a time, so two inserts can't both slip under a cap.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(tg_table_name), pg_catalog.hashtext(new.household_id::text));
  case tg_table_name
    when 'item' then
      if (select count(*) from public.item i where i.household_id = new.household_id and i.archived_at is null) >= 500 then
        raise exception 'household limit reached: 500 items' using errcode = 'P0001';
      end if;
      if (select count(*) from public.item i where i.household_id = new.household_id) >= 2000 then
        raise exception 'household limit reached: 2000 items including archived' using errcode = 'P0001';
      end if;
    when 'store' then
      if (select count(*) from public.store s where s.household_id = new.household_id) >= 60 then
        raise exception 'household limit reached: 60 stores' using errcode = 'P0001';
      end if;
    when 'package_size' then
      if (select count(*) from public.package_size p where p.item_id = new.item_id) >= 10 then
        raise exception 'household limit reached: 10 sizes per item' using errcode = 'P0001';
      end if;
    when 'household_invite_code' then
      if (select count(*) from public.household_invite_code c
          where c.household_id = new.household_id and c.revoked_at is null and c.expires_at > now()) >= 10 then
        raise exception 'household limit reached: 10 active invite codes' using errcode = 'P0001';
      end if;
    when 'household_member' then
      if (select count(*) from public.household_member m where m.household_id = new.household_id) >= 12 then
        raise exception 'household limit reached: 12 members' using errcode = 'P0001';
      end if;
    when 'shopping_trip' then
      perform private.take(new.household_id, 'trips/day', 20, interval '1 day');
    when 'inventory_event' then
      perform private.take(new.household_id, 'events/day', 3000, interval '1 day');
  end case;
  return new;
end;
$$;
revoke all on function private.enforce_caps() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['item', 'store', 'package_size', 'household_invite_code', 'household_member',
                           'shopping_trip', 'inventory_event'] loop
    execute format(
      'create trigger %I before insert on public.%I for each row execute function private.enforce_caps()',
      t || '_caps', t);
  end loop;
end;
$$;
create trigger item_caps_unarchive before update of archived_at on public.item
  for each row execute function private.enforce_caps();

-- Rows never move between households or items (that would dodge the caps and the composite keys'
-- intent). Members only ever change these through fresh rows.
create function private.freeze_owner_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.household_id is distinct from old.household_id then
    raise exception 'rows cannot move between households' using errcode = '42501';
  end if;
  if tg_table_name in ('package_size', 'list_override') then
    -- Separate IF: plpgsql would resolve new.item_id even on tables without it.
    if to_jsonb(new) -> 'item_id' is distinct from to_jsonb(old) -> 'item_id' then
      raise exception 'rows cannot move between items' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.freeze_owner_columns() from public;
do $$
declare
  t text;
begin
  foreach t in array array['item', 'package_size', 'store', 'shopping_trip', 'list_override', 'household_invite_code'] loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function private.freeze_owner_columns()',
      t || '_freeze_owner', t);
  end loop;
end;
$$;

-- Invite codes are made only by create_invite_code (fixed 7-day expiry); members may only revoke,
-- and a revoked code stays revoked.
revoke insert on public.household_invite_code from authenticated;
create function private.revoke_is_final()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'a revoked code stays revoked' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.revoke_is_final() from public;
create trigger household_invite_code_revoke_final before update on public.household_invite_code
  for each row execute function private.revoke_is_final();

-- Package sizes: only what the app edits.
revoke update on public.package_size from authenticated;
grant update (label, base_qty, is_default) on public.package_size to authenticated;

-- =====================================================================================
-- Bounds and validation
-- =====================================================================================
alter table public.item
  add constraint item_numbers_bounded check (
    min_on_hand <= 10000000
    and (prior_days_per_package is null or prior_days_per_package <= 3650)
    and (shelf_life_days is null or shelf_life_days <= 3650)
    and (opened_shelf_life_days is null or opened_shelf_life_days <= 3650)
  );

alter table public.inventory_event
  add constraint inventory_event_duration_bounded check (duration_days is null or duration_days <= 3650);

alter table public.list_override
  add constraint list_override_qty_bounded check (qty_packages is null or qty_packages <= 1000);

alter table public.shopping_trip
  add constraint shopping_trip_date_bounded check (planned_for between date '2020-01-01' and date '2100-12-31');

alter table public.store
  add constraint store_sort_bounded check (sort between -1000 and 1000);

-- A household's time zone must be a real one (create_household checks; edits didn't).
create function private.check_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.timezone is distinct from old.timezone
     and not exists (select 1 from pg_catalog.pg_timezone_names t where t.name = new.timezone) then
    raise exception 'unknown time zone: %', new.timezone using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.check_timezone() from public;
create trigger household_check_timezone before update on public.household
  for each row execute function private.check_timezone();

-- =====================================================================================
-- One open trip per household
-- =====================================================================================
-- Older code could leave a household with two open trips. Keep the earliest (the one the app shows)
-- and close the rest, so the index below can be built on live data.
update public.shopping_trip t
set completed_at = now()
where t.completed_at is null
  and exists (
    select 1 from public.shopping_trip o
    where o.household_id = t.household_id and o.completed_at is null
      and (o.planned_for, o.id) < (t.planned_for, t.id)
  );

create unique index shopping_trip_one_open_uq on public.shopping_trip (household_id) where completed_at is null;

create or replace function public.ensure_open_trip(p_household_id uuid, p_planned_for date)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id   uuid;
  v_date date := p_planned_for;
begin
  for attempt in 1..8 loop
    select t.id into v_id
    from public.shopping_trip t
    where t.household_id = p_household_id and t.completed_at is null
    limit 1;
    if v_id is not null then
      return v_id;
    end if;
    -- Any conflict (another phone opened one first, or the date belongs to a finished trip) is fine.
    insert into public.shopping_trip (household_id, planned_for, kind)
    values (p_household_id, v_date, 'main')
    on conflict do nothing;
    if not exists (
      select 1 from public.shopping_trip t
      where t.household_id = p_household_id and t.completed_at is null
    ) then
      v_date := v_date + 7;
    end if;
  end loop;
  raise exception 'could not open a trip' using errcode = 'P0001';
end;
$$;

-- =====================================================================================
-- RPC limits
-- =====================================================================================
create or replace function public.finish_trip(p_trip_id uuid, p_purchases jsonb, p_next_planned_for date)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_trip public.shopping_trip%rowtype;
  v_next uuid;
begin
  if jsonb_typeof(coalesce(p_purchases, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_purchases, '[]'::jsonb)) > 150 then
    raise exception 'a trip can record at most 150 purchases' using errcode = '22023';
  end if;
  perform private.take_mine('finish_trip/hour', 30, interval '1 hour');

  select * into v_trip from public.shopping_trip t where t.id = p_trip_id for update;
  if not found then
    raise exception 'trip not found' using errcode = 'P0002';
  end if;
  if v_trip.completed_at is not null then
    raise exception 'trip already finished' using errcode = '23505';
  end if;

  -- Bounded above (150 rows, 30 trips an hour), so these don't count against the write limit.
  perform private.trusted_mine(true);
  insert into public.inventory_event (id, household_id, item_id, type, qty_base, price_cents, source, trip_id, occurred_at)
  select coalesce((x ->> 'id')::uuid, gen_random_uuid()), v_trip.household_id, (x ->> 'item_id')::uuid, 'purchase',
         (x ->> 'qty_base')::numeric, (x ->> 'price_cents')::integer, 'shopping', v_trip.id, now()
  from jsonb_array_elements(coalesce(p_purchases, '[]'::jsonb)) as x;

  update public.shopping_trip
  set completed_at = now(), started_at = coalesce(started_at, now())
  where id = v_trip.id;

  v_next := public.ensure_open_trip(v_trip.household_id, p_next_planned_for);

  insert into public.list_override (household_id, item_id, trip_id, action, qty_packages, note)
  select o.household_id, o.item_id, v_next, o.action, o.qty_packages, o.note
  from public.list_override o
  where o.trip_id = v_trip.id
    and o.action in ('pin', 'adjust')
    and not exists (
      select 1 from jsonb_array_elements(coalesce(p_purchases, '[]'::jsonb)) as x
      where (x ->> 'item_id')::uuid = o.item_id
    )
  on conflict (item_id, trip_id) do nothing;
  perform private.trusted_mine(false);

  return v_next;
end;
$$;

create or replace function public.create_household(
  p_name text,
  p_display_name text,
  p_timezone text default 'UTC',
  p_people_count integer default 4,
  p_shopping_dow integer default 0
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  perform private.take(v_uid, 'create_household/day', 5, interval '1 day');
  if exists (select 1 from public.household_member m where m.user_id = v_uid) then
    raise exception 'you already belong to a household' using errcode = '23505';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names t where t.name = p_timezone) then
    raise exception 'unknown time zone: %', p_timezone using errcode = '22023';
  end if;

  insert into public.household (name, timezone, people_count, shopping_dow)
  values (btrim(p_name), p_timezone, p_people_count, p_shopping_dow)
  returning id into v_id;

  insert into public.household_member (household_id, user_id, display_name, role)
  values (v_id, v_uid, btrim(p_display_name), 'owner');

  return v_id;
end;
$$;

create or replace function public.create_invite_code(p_household_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_code text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  perform private.take(v_uid, 'create_invite_code/hour', 20, interval '1 hour');
  if not exists (
    select 1 from public.household_member m where m.household_id = p_household_id and m.user_id = v_uid
  ) then
    raise exception 'not a member of this household' using errcode = '42501';
  end if;
  loop
    v_code := private.random_invite_code();
    begin
      insert into public.household_invite_code (code, household_id, created_by)
      values (v_code, p_household_id, v_uid);
      return v_code;
    exception when unique_violation then
      -- Astronomically rare collision: try another code.
    end;
  end loop;
end;
$$;

-- Signed-in only now, and limited: guessing codes costs an account (behind the captcha) per few tries.
create or replace function public.invite_preview(p_code text)
returns table (household_name text, invited_by_name text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.take(auth.uid(), 'invite_lookup/hour', 20, interval '1 hour');
  return query
    select h.name, m.display_name
    from public.household_invite_code c
    join public.household h on h.id = c.household_id
    left join public.household_member m on m.household_id = c.household_id and m.user_id = c.created_by
    where c.code = upper(btrim(p_code))
      and c.revoked_at is null
      and c.expires_at > now();
end;
$$;
revoke all on function public.invite_preview(text) from public, anon;
grant execute on function public.invite_preview(text) to authenticated;

-- =====================================================================================
-- Less surface
-- =====================================================================================
do $$
begin
  drop extension if exists pg_graphql;
exception when insufficient_privilege or dependent_objects_still_exist then
  raise notice 'pg_graphql left in place (%); turn it off under Database > Extensions', sqlerrm;
end;
$$;

-- =====================================================================================
-- Leaving never gets stuck behind a write limit; code guesses always count
-- =====================================================================================
create or replace function private.leave_household_for(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_next uuid;
begin
  perform private.trusted(true);
  for r in
    select household_id, role from public.household_member where user_id = p_user_id
  loop
    delete from public.household_member
    where household_id = r.household_id and user_id = p_user_id;

    select m.user_id into v_next
    from public.household_member m
    where m.household_id = r.household_id
    order by m.joined_at, m.user_id
    limit 1;

    if v_next is null then
      delete from public.household where id = r.household_id;
    elsif r.role = 'owner'
      and not exists (
        select 1 from public.household_member
        where household_id = r.household_id and role = 'owner'
      ) then
      update public.household_member set role = 'owner'
      where household_id = r.household_id and user_id = v_next;
    end if;
  end loop;
  perform private.trusted(false);
end;
$$;

-- A wrong code returns null instead of raising, so the attempt (and its count) is kept.
create or replace function public.join_with_code(p_code text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_household uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  perform private.take(v_uid, 'join/hour', 10, interval '1 hour');
  select c.household_id into v_household
  from public.household_invite_code c
  where c.code = upper(btrim(p_code))
    and c.revoked_at is null
    and c.expires_at > now();
  if v_household is null then
    return null;
  end if;
  if exists (select 1 from public.household_member m where m.user_id = v_uid) then
    raise exception 'you already belong to a household' using errcode = '23505';
  end if;

  insert into public.household_member (household_id, user_id, display_name, role)
  values (v_household, v_uid, btrim(p_display_name), 'member');
  return v_household;
end;
$$;
