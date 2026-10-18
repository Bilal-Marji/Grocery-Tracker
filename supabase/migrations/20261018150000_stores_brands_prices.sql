-- Phase 1: stores, brands, and price capture.
--   * store: where the household shops (Ontario chains seeded per household, plus custom ones).
--   * item.brand / item.store_id: the product line and the usual place to buy it.
--   * shopping_trip.store_id: where a trip happened.
--   * inventory_event.price_cents: optional price paid on a purchase (seeds future price comparison).

create table public.store (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.household (id) on delete cascade,
  name          text not null check (char_length(btrim(name)) between 1 and 40),
  sort          smallint not null default 100,
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  unique (id, household_id)
);
create unique index store_household_name_uq on public.store (household_id, lower(btrim(name))) where archived_at is null;

alter table public.store enable row level security;
revoke all on public.store from anon;
create policy store_select on public.store for select to authenticated
  using ((select private.is_household_member(household_id)));
create policy store_insert on public.store for insert to authenticated
  with check ((select private.is_household_member(household_id)));
create policy store_update on public.store for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
revoke delete on public.store from authenticated;

-- Default Ontario grocery chains for every household (new and existing).
create function private.seed_default_stores(p_household_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.store (household_id, name, sort)
  select p_household_id, s.name, s.sort
  from (values
    ('Costco', 10), ('Walmart', 20), ('Real Canadian Superstore', 30), ('No Frills', 40),
    ('Loblaws', 50), ('Metro', 60), ('Food Basics', 70), ('Longo''s', 80), ('Fortinos', 90),
    ('Sobeys', 100), ('FreshCo', 110), ('Farm Boy', 120)
  ) as s (name, sort)
  on conflict do nothing;
$$;
revoke all on function private.seed_default_stores(uuid) from public;

create function private.on_household_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.seed_default_stores(new.id);
  return new;
end;
$$;
revoke all on function private.on_household_created() from public;

create trigger household_seed_stores
  after insert on public.household
  for each row execute function private.on_household_created();

select private.seed_default_stores(h.id) from public.household h;

-- Items: brand / product line and preferred store.
alter table public.item
  add column brand text check (char_length(brand) <= 60),
  add column store_id uuid,
  add constraint item_store_fk foreign key (store_id, household_id)
    references public.store (id, household_id);

-- Trips: which store, and who started it.
alter table public.shopping_trip
  add column store_id uuid,
  add column started_by uuid references auth.users (id) on delete set null,
  add constraint shopping_trip_store_fk foreign key (store_id, household_id)
    references public.store (id, household_id);

-- Purchases: optional price paid, in cents.
alter table public.inventory_event
  add column price_cents integer check (price_cents >= 0 and price_cents <= 10000000),
  add constraint inventory_event_price_only_on_purchase check (price_cents is null or type = 'purchase');
grant insert (price_cents) on public.inventory_event to authenticated;

-- =====================================================================================
-- Trip lifecycle RPCs (security invoker: RLS and column grants still apply)
-- =====================================================================================

-- The household always has exactly one open trip: the list's container. Returns it, creating it
-- for p_planned_for (or the next free week after it) when none is open. Safe under concurrency.
create function public.ensure_open_trip(p_household_id uuid, p_planned_for date)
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
    order by t.planned_for
    limit 1;
    if v_id is not null then
      return v_id;
    end if;
    insert into public.shopping_trip (household_id, planned_for, kind)
    values (p_household_id, v_date, 'main')
    on conflict (household_id, planned_for, kind) do nothing;
    -- If the date was taken by an already-finished trip, plan the following week.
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

-- Finishes a trip atomically: records the purchases (optional price), closes the trip, opens the
-- next one, and carries forward any pinned or adjusted items that were not bought.
-- p_purchases: [{ "id": uuid?, "item_id": uuid, "qty_base": number, "price_cents": int? }]
create function public.finish_trip(p_trip_id uuid, p_purchases jsonb, p_next_planned_for date)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_trip public.shopping_trip%rowtype;
  v_next uuid;
begin
  select * into v_trip from public.shopping_trip t where t.id = p_trip_id for update;
  if not found then
    raise exception 'trip not found' using errcode = 'P0002';
  end if;
  if v_trip.completed_at is not null then
    raise exception 'trip already finished' using errcode = '23505';
  end if;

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

  return v_next;
end;
$$;

revoke all on function public.ensure_open_trip(uuid, date) from public, anon;
revoke all on function public.finish_trip(uuid, jsonb, date) from public, anon;
grant execute on function public.ensure_open_trip(uuid, date) to authenticated;
grant execute on function public.finish_trip(uuid, jsonb, date) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.store;
  end if;
end;
$$;
