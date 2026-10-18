-- Grocery Tracker: initial schema.
--
-- Design:
--   * Everything belongs to a household; Row Level Security limits every row to its members.
--   * inventory_event is APPEND-ONLY. Current stock is a fold over events, so history is never lost.
--     Mistakes are undone with a 'void' event; reality checks are recorded as 'count' events.
--   * The grocery list itself is derived in the app. Only the user's per-trip intent
--     (pin / dismiss / adjust quantity) is stored, one row per item per trip, so duplicates are impossible.
--   * Child tables carry household_id and use composite foreign keys (id, household_id) so a row can
--     never point at another household's data.

-- =====================================================================================
-- Private helpers (schema is not exposed through the API)
-- =====================================================================================
create schema if not exists private;
grant usage on schema private to authenticated;

create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.set_updated_at() from public;

-- =====================================================================================
-- Household and membership
-- =====================================================================================
create table public.household (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(btrim(name)) between 1 and 80),
  timezone      text not null default 'UTC',
  shopping_dow  smallint not null default 0 check (shopping_dow between 0 and 6), -- 0 = Sunday
  people_count  smallint not null default 4 check (people_count between 1 and 20),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.household_member (
  household_id  uuid not null references public.household (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  display_name  text not null check (char_length(btrim(display_name)) between 1 and 40),
  role          text not null default 'member' check (role in ('owner', 'member')),
  joined_at     timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index household_member_user_idx on public.household_member (user_id);

-- Membership checks used by every RLS policy. Security definer so they can read household_member
-- without recursing into its own policies.
create function private.is_household_member(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_member m
    where m.household_id = p_household_id
      and m.user_id = (select auth.uid())
  );
$$;

create function private.is_household_owner(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_member m
    where m.household_id = p_household_id
      and m.user_id = (select auth.uid())
      and m.role = 'owner'
  );
$$;

revoke all on function private.is_household_member(uuid) from public;
revoke all on function private.is_household_owner(uuid) from public;
grant execute on function private.is_household_member(uuid) to authenticated;
grant execute on function private.is_household_owner(uuid) to authenticated;

create table public.household_invite (
  household_id  uuid not null references public.household (id) on delete cascade,
  email         text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  invited_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  primary key (household_id, email)
);

-- =====================================================================================
-- Catalog
-- =====================================================================================
create table public.item (
  id                       uuid primary key default gen_random_uuid(),
  household_id             uuid not null references public.household (id) on delete cascade,
  name                     text not null check (char_length(btrim(name)) between 1 and 60),
  aliases                  text[] not null default '{}',
  category                 text check (char_length(category) <= 40),
  location                 text not null default 'fridge'
                             check (location in ('fridge', 'freezer', 'pantry', 'other')),
  base_unit                text not null default 'count' check (base_unit in ('count', 'g', 'ml')),
  -- counted: people may tap "-1" as they use it; estimated: the app decays stock at the learned rate.
  tracking_mode            text not null default 'estimated' check (tracking_mode in ('counted', 'estimated')),
  -- With shelf life, sets how cautious the buy-or-wait decision is for this item.
  importance               text not null default 'normal' check (importance in ('essential', 'normal', 'optional')),
  perishable               boolean not null default false,
  shelf_life_days          integer check (shelf_life_days > 0),
  opened_shelf_life_days   integer check (opened_shelf_life_days > 0),
  min_on_hand              numeric not null default 0 check (min_on_hand >= 0),
  -- Cold-start prior from setup: "one package usually lasts N days".
  prior_days_per_package   numeric check (prior_days_per_package > 0),
  archived_at              timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (id, household_id)
);
-- One active item per name per household (case-insensitive) prevents duplicate catalog entries.
create unique index item_household_name_uq on public.item (household_id, lower(btrim(name))) where archived_at is null;

create table public.package_size (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null,
  item_id       uuid not null,
  label         text not null check (char_length(btrim(label)) between 1 and 40), -- e.g. "1 L carton"
  base_qty      numeric not null check (base_qty > 0),                           -- in the item's base unit
  is_default    boolean not null default false,
  created_at    timestamptz not null default now(),
  foreign key (item_id, household_id) references public.item (id, household_id) on delete cascade
);
create unique index package_size_one_default_uq on public.package_size (item_id) where is_default;
create index package_size_item_idx on public.package_size (item_id);

-- =====================================================================================
-- Shopping trips
-- =====================================================================================
create table public.shopping_trip (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.household (id) on delete cascade,
  planned_for   date not null,
  kind          text not null default 'main' check (kind in ('main', 'topup')),
  started_at    timestamptz,
  completed_at  timestamptz,
  created_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  unique (id, household_id),
  unique (household_id, planned_for, kind)
);

-- =====================================================================================
-- Inventory events (append-only)
-- =====================================================================================
-- qty_base meaning by type (always in the item's base unit):
--   purchase / use / discard : amount added or removed (> 0)
--   count                    : absolute amount on hand right now (>= 0)
--   lasted                   : amount that lasted duration_days (a direct consumption-rate report)
--   empty / low / void       : no quantity
create table public.inventory_event (
  id              uuid primary key default gen_random_uuid(), -- client-generated for idempotent offline retries
  household_id    uuid not null,
  item_id         uuid not null,
  type            text not null
                    check (type in ('purchase', 'use', 'discard', 'count', 'empty', 'low', 'lasted', 'void')),
  qty_base        numeric,
  duration_days   numeric,
  occurred_at     timestamptz not null default now(),
  recorded_at     timestamptz not null default now(),
  member_id       uuid default auth.uid() references auth.users (id) on delete set null,
  source          text not null default 'quick'
                    check (source in ('quick', 'shopping', 'setup', 'review', 'correction')),
  trip_id         uuid,
  voids_event_id  uuid,
  note            text check (char_length(note) <= 280),
  unique (id, household_id),
  foreign key (item_id, household_id) references public.item (id, household_id) on delete cascade,
  foreign key (trip_id, household_id) references public.shopping_trip (id, household_id),
  foreign key (voids_event_id, household_id) references public.inventory_event (id, household_id),
  constraint inventory_event_shape check (
    case type
      when 'purchase' then coalesce(qty_base > 0, false)  and duration_days is null and voids_event_id is null
      when 'use'      then coalesce(qty_base > 0, false)  and duration_days is null and voids_event_id is null
      when 'discard'  then coalesce(qty_base > 0, false)  and duration_days is null and voids_event_id is null
      when 'count'    then coalesce(qty_base >= 0, false) and duration_days is null and voids_event_id is null
      when 'lasted'   then coalesce(qty_base > 0, false)  and coalesce(duration_days > 0, false) and voids_event_id is null
      when 'empty'    then qty_base is null and duration_days is null and voids_event_id is null
      when 'low'      then qty_base is null and duration_days is null and voids_event_id is null
      when 'void'     then qty_base is null and duration_days is null and voids_event_id is not null
      else false
    end
  )
);
create index inventory_event_item_time_idx on public.inventory_event (household_id, item_id, occurred_at);
create index inventory_event_recorded_idx on public.inventory_event (household_id, recorded_at);
-- An event can be voided at most once.
create unique index inventory_event_single_void_uq on public.inventory_event (voids_event_id) where type = 'void';

-- A void must target a non-void event of the same item.
create function private.check_void_target()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_target record;
begin
  if new.type <> 'void' then
    return new;
  end if;
  select e.item_id, e.type into v_target
  from public.inventory_event e
  where e.id = new.voids_event_id;
  if not found then
    raise exception 'voided event % not found', new.voids_event_id using errcode = '23503';
  end if;
  if v_target.type = 'void' then
    raise exception 'a void event cannot be voided' using errcode = '23514';
  end if;
  if v_target.item_id <> new.item_id then
    raise exception 'void must reference an event of the same item' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.check_void_target() from public;

create trigger inventory_event_check_void
  before insert on public.inventory_event
  for each row execute function private.check_void_target();

-- =====================================================================================
-- Per-trip list overrides (the only stored part of the grocery list)
-- =====================================================================================
create table public.list_override (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null,
  item_id       uuid not null,
  trip_id       uuid not null,
  -- pin: keep on the list even if not suggested; dismiss: hide for this trip; adjust: change quantity only
  action        text not null check (action in ('pin', 'dismiss', 'adjust')),
  qty_packages  numeric check (qty_packages > 0),
  note          text check (char_length(note) <= 280),
  created_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (item_id, trip_id),
  foreign key (item_id, household_id) references public.item (id, household_id) on delete cascade,
  foreign key (trip_id, household_id) references public.shopping_trip (id, household_id) on delete cascade,
  check (
    (action = 'dismiss' and qty_packages is null)
    or (action = 'adjust' and qty_packages is not null)
    or action = 'pin'
  )
);

create trigger household_set_updated_at before update on public.household
  for each row execute function private.set_updated_at();
create trigger item_set_updated_at before update on public.item
  for each row execute function private.set_updated_at();
create trigger list_override_set_updated_at before update on public.list_override
  for each row execute function private.set_updated_at();

-- =====================================================================================
-- Row Level Security
-- =====================================================================================
alter table public.household        enable row level security;
alter table public.household_member enable row level security;
alter table public.household_invite enable row level security;
alter table public.item             enable row level security;
alter table public.package_size     enable row level security;
alter table public.shopping_trip    enable row level security;
alter table public.inventory_event  enable row level security;
alter table public.list_override    enable row level security;

-- The anonymous role never touches household data.
revoke all on public.household, public.household_member, public.household_invite, public.item,
  public.package_size, public.shopping_trip, public.inventory_event, public.list_override from anon;

-- household: created only through create_household(); owners may edit settings.
create policy household_select on public.household for select to authenticated
  using ((select private.is_household_member(id)));
create policy household_update on public.household for update to authenticated
  using ((select private.is_household_owner(id)))
  with check ((select private.is_household_owner(id)));

-- household_member: members see each other; members join only through RPCs.
create policy member_select on public.household_member for select to authenticated
  using ((select private.is_household_member(household_id)));
create policy member_update_self on public.household_member for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy member_delete_by_owner on public.household_member for delete to authenticated
  using ((select private.is_household_owner(household_id)) and user_id <> (select auth.uid()));
revoke update on public.household_member from authenticated;
grant update (display_name) on public.household_member to authenticated;

-- household_invite: owner manages invites.
create policy invite_select on public.household_invite for select to authenticated
  using ((select private.is_household_owner(household_id)));
create policy invite_insert on public.household_invite for insert to authenticated
  with check ((select private.is_household_owner(household_id)) and invited_by = (select auth.uid()));
create policy invite_delete on public.household_invite for delete to authenticated
  using ((select private.is_household_owner(household_id)));
revoke update on public.household_invite from authenticated;

-- item / package_size / shopping_trip: any member can manage. Items are archived, never deleted.
create policy item_select on public.item for select to authenticated
  using ((select private.is_household_member(household_id)));
create policy item_insert on public.item for insert to authenticated
  with check ((select private.is_household_member(household_id)));
create policy item_update on public.item for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
revoke delete on public.item from authenticated;

create policy package_select on public.package_size for select to authenticated
  using ((select private.is_household_member(household_id)));
create policy package_insert on public.package_size for insert to authenticated
  with check ((select private.is_household_member(household_id)));
create policy package_update on public.package_size for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy package_delete on public.package_size for delete to authenticated
  using ((select private.is_household_member(household_id)));

create policy trip_select on public.shopping_trip for select to authenticated
  using ((select private.is_household_member(household_id)));
create policy trip_insert on public.shopping_trip for insert to authenticated
  with check ((select private.is_household_member(household_id)) and created_by = (select auth.uid()));
create policy trip_update on public.shopping_trip for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
revoke delete on public.shopping_trip from authenticated;

-- inventory_event: append-only. Members can read and insert; nobody can update or delete.
-- Only these columns may be supplied, so member_id and recorded_at are always set by the server.
create policy event_select on public.inventory_event for select to authenticated
  using ((select private.is_household_member(household_id)));
create policy event_insert on public.inventory_event for insert to authenticated
  with check (
    (select private.is_household_member(household_id))
    and member_id = (select auth.uid())
    and occurred_at <= now() + interval '1 day'
    and occurred_at >= now() - interval '400 days'
  );
revoke all on public.inventory_event from authenticated;
grant select on public.inventory_event to authenticated;
grant insert (id, household_id, item_id, type, qty_base, duration_days, occurred_at, source, trip_id,
  voids_event_id, note) on public.inventory_event to authenticated;

-- list_override: members manage it freely (it is current intent, not history).
create policy override_select on public.list_override for select to authenticated
  using ((select private.is_household_member(household_id)));
create policy override_insert on public.list_override for insert to authenticated
  with check ((select private.is_household_member(household_id)) and created_by = (select auth.uid()));
create policy override_update on public.list_override for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy override_delete on public.list_override for delete to authenticated
  using ((select private.is_household_member(household_id)));

-- =====================================================================================
-- RPCs for joining a household (security definer: the caller is not a member yet)
-- =====================================================================================
create function public.create_household(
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
  -- One household per person keeps the model simple and makes a double-tap on "Create" harmless.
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

create function public.my_pending_invites()
returns table (household_id uuid, household_name text, invited_by_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select i.household_id, h.name, m.display_name
  from public.household_invite i
  join public.household h on h.id = i.household_id
  left join public.household_member m
    on m.household_id = i.household_id and m.user_id = i.invited_by
  where i.email = (select lower(u.email) from auth.users u where u.id = (select auth.uid()));
$$;

create function public.accept_household_invite(p_household_id uuid, p_display_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select lower(u.email) into v_email from auth.users u where u.id = v_uid;

  delete from public.household_invite i
  where i.household_id = p_household_id and i.email = v_email;
  if not found then
    raise exception 'no invitation for this household' using errcode = '42501';
  end if;
  if exists (select 1 from public.household_member m where m.user_id = v_uid) then
    raise exception 'you already belong to a household' using errcode = '23505';
  end if;

  insert into public.household_member (household_id, user_id, display_name, role)
  values (p_household_id, v_uid, btrim(p_display_name), 'member');
end;
$$;

revoke all on function public.create_household(text, text, text, integer, integer) from public, anon;
revoke all on function public.my_pending_invites() from public, anon;
revoke all on function public.accept_household_invite(uuid, text) from public, anon;
grant execute on function public.create_household(text, text, text, integer, integer) to authenticated;
grant execute on function public.my_pending_invites() to authenticated;
grant execute on function public.accept_household_invite(uuid, text) to authenticated;

-- =====================================================================================
-- Realtime: phones see each other's changes live (Realtime enforces the RLS above).
-- =====================================================================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.item, public.package_size, public.shopping_trip, public.inventory_event, public.list_override;
  end if;
end;
$$;
