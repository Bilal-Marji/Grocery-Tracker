-- Follow-ups to the one-call item saves (20261214130000_atomic_item_saves.sql).
--
-- 1. save_item only removes sizes the editor had seen. Saving replaced the whole size list, so a
--    size someone else added while the form was open was deleted (last save won). The app now sends
--    the ids it loaded (p_seen_sizes); sizes it never saw are kept. Without p_seen_sizes (an older
--    copy of the app) it behaves as before.
-- 2. An item keeps its usual (default) size. The unique index already stops a second default; now
--    no update or delete of a size, from any path, can take the last one away. Checked when the
--    transaction commits, so save_item can clear and reset the default in between. (A size-less
--    item inserted straight into the table isn't caught; the app reads its first size as usual.)

drop function public.save_item(uuid, jsonb, jsonb);

-- -------------------------------------------------------------------------------------------------
-- save_item: change an item's details and, optionally, replace its package sizes.
-- p_patch holds only the fields being changed (snake_case column names).
-- p_sizes, when given, is the full list of sizes: [{id, label, base_qty, is_default}], exactly one
-- default. Listed sizes are updated or added under the given id. Sizes not listed are removed if
-- they're in p_seen_sizes (the ids the editor loaded), or always when p_seen_sizes is null.
-- -------------------------------------------------------------------------------------------------
create function public.save_item(p_item_id uuid, p_patch jsonb, p_sizes jsonb default null, p_seen_sizes jsonb default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_item  public.item;
  v_size  jsonb;
  v_sid   uuid;
  v_ids   uuid[];
  v_seen  uuid[];
begin
  if pg_catalog.jsonb_typeof(p_patch) is distinct from 'object' then
    raise exception 'patch must be an object' using errcode = '22023';
  end if;
  if pg_catalog.octet_length(p_patch::text) > 8192
     or pg_catalog.octet_length(coalesce(p_sizes, '[]'::jsonb)::text) > 8192
     or pg_catalog.octet_length(coalesce(p_seen_sizes, '[]'::jsonb)::text) > 2048 then
    raise exception 'request too large' using errcode = '22023';
  end if;
  if exists (
    select 1 from pg_catalog.jsonb_object_keys(p_patch) as k (key)
    where k.key not in ('name', 'brand', 'store_id', 'location', 'base_unit', 'tracking_mode', 'importance',
                        'perishable', 'shelf_life_days', 'prior_days_per_package', 'min_on_hand')
  ) then
    raise exception 'unknown item field' using errcode = '22023';
  end if;
  if p_seen_sizes is not null then
    if pg_catalog.jsonb_typeof(p_seen_sizes) is distinct from 'array'
       or pg_catalog.jsonb_array_length(p_seen_sizes) > 10 then
      raise exception 'seen sizes must be a list of up to 10 ids' using errcode = '22023';
    end if;
    select coalesce(pg_catalog.array_agg(t.s::uuid), '{}') into v_seen
    from pg_catalog.jsonb_array_elements_text(p_seen_sizes) as t (s);
  end if;

  -- RLS hides other households' items, so "not found" covers those too.
  select * into v_item from public.item i where i.id = p_item_id for update;
  if not found then
    raise exception 'item not found' using errcode = 'P0002';
  end if;

  if p_patch <> '{}'::jsonb then
    update public.item i set
      name                   = case when p_patch ? 'name' then pg_catalog.btrim(p_patch ->> 'name') else i.name end,
      brand                  = case when p_patch ? 'brand' then nullif(pg_catalog.btrim(p_patch ->> 'brand'), '') else i.brand end,
      store_id               = case when p_patch ? 'store_id' then (p_patch ->> 'store_id')::uuid else i.store_id end,
      location               = case when p_patch ? 'location' then p_patch ->> 'location' else i.location end,
      base_unit              = case when p_patch ? 'base_unit' then p_patch ->> 'base_unit' else i.base_unit end,
      tracking_mode          = case when p_patch ? 'tracking_mode' then p_patch ->> 'tracking_mode' else i.tracking_mode end,
      importance             = case when p_patch ? 'importance' then p_patch ->> 'importance' else i.importance end,
      perishable             = case when p_patch ? 'perishable' then (p_patch ->> 'perishable')::boolean else i.perishable end,
      shelf_life_days        = case when p_patch ? 'shelf_life_days' then (p_patch ->> 'shelf_life_days')::integer else i.shelf_life_days end,
      prior_days_per_package = case when p_patch ? 'prior_days_per_package' then (p_patch ->> 'prior_days_per_package')::numeric else i.prior_days_per_package end,
      min_on_hand            = case when p_patch ? 'min_on_hand' then (p_patch ->> 'min_on_hand')::numeric else i.min_on_hand end,
      updated_at             = pg_catalog.now()
    where i.id = p_item_id;
  end if;

  if p_sizes is null then
    return;
  end if;
  if pg_catalog.jsonb_typeof(p_sizes) is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_sizes) not between 1 and 10 then
    raise exception 'an item has between 1 and 10 sizes' using errcode = '22023';
  end if;
  if (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(p_sizes) as t (s)
      where (t.s ->> 'is_default')::boolean) <> 1 then
    raise exception 'exactly one size must be the default' using errcode = '22023';
  end if;
  select pg_catalog.array_agg((t.s ->> 'id')::uuid) into v_ids from pg_catalog.jsonb_array_elements(p_sizes) as t (s);
  if pg_catalog.array_position(v_ids, null) is not null
     or (select pg_catalog.count(distinct u) from pg_catalog.unnest(v_ids) as u) <> pg_catalog.cardinality(v_ids) then
    raise exception 'each size needs its own id' using errcode = '22023';
  end if;

  -- Clear the default first (only one may exist at a time), then drop sizes the editor removed.
  update public.package_size p set is_default = false where p.item_id = p_item_id and p.is_default;
  delete from public.package_size p
  where p.item_id = p_item_id and p.id <> all (v_ids)
    and (v_seen is null or p.id = any (v_seen));

  for v_size in select s from pg_catalog.jsonb_array_elements(p_sizes) as t (s) loop
    v_sid := (v_size ->> 'id')::uuid;
    if exists (select 1 from public.package_size p where p.id = v_sid) then
      update public.package_size p set
        label = coalesce(nullif(pg_catalog.btrim(v_size ->> 'label'), ''), 'Pack'),
        base_qty = (v_size ->> 'base_qty')::numeric,
        is_default = (v_size ->> 'is_default')::boolean
      where p.id = v_sid and p.item_id = p_item_id;
      if not found then
        raise exception 'that size belongs to another item' using errcode = '42501';
      end if;
    else
      insert into public.package_size (id, household_id, item_id, label, base_qty, is_default)
      values (v_sid, v_item.household_id, p_item_id,
              coalesce(nullif(pg_catalog.btrim(v_size ->> 'label'), ''), 'Pack'),
              (v_size ->> 'base_qty')::numeric,
              (v_size ->> 'is_default')::boolean);
    end if;
  end loop;
end;
$$;
revoke all on function public.save_item(uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_item(uuid, jsonb, jsonb, jsonb) to authenticated;

-- -------------------------------------------------------------------------------------------------
-- An item always keeps its usual size: no update or delete may leave a live item without one.
-- Deferred to commit, so a single transaction may clear and set the default in either order.
-- Items deleted along with their household (cascade) are gone by then and skip the check.
-- -------------------------------------------------------------------------------------------------
create function private.package_size_keeps_default()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.item i where i.id = old.item_id)
     and not exists (select 1 from public.package_size p where p.item_id = old.item_id and p.is_default) then
    raise exception 'an item needs a usual size' using errcode = '23514';
  end if;
  return null;
end;
$$;
revoke all on function private.package_size_keeps_default() from public;

create constraint trigger package_size_keeps_default
  after update or delete on public.package_size
  deferrable initially deferred
  for each row execute function private.package_size_keeps_default();
