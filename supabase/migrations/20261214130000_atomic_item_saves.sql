-- Adding and editing items, each in one call: all of it is saved or none of it is.
--
-- Before this, adding an item was three separate writes (item, package size, starting state) and
-- editing one saved the item and its sizes separately, so a failure part-way left half an item
-- behind, and a retry then hit "you already have an item with that name" or added a size twice.
--
-- Both functions run as the caller (security invoker): every row still goes through RLS, the column
-- grants, the per-household caps and the per-person write rate limits, exactly like the app's
-- direct writes did. They add no new powers, only the all-or-nothing transaction.
--
-- Retries are safe: the app picks the ids (item and sizes) when the form opens, so a retry after a
-- lost answer finds its own rows instead of adding them again.

-- -------------------------------------------------------------------------------------------------
-- add_items: one or more new items, each with its default package size and starting state.
-- Items whose name the household already has (not archived) are skipped, not an error, so a staples
-- batch adds the rest. Returns {"added": [ids], "skipped": [names]}.
-- -------------------------------------------------------------------------------------------------
create function public.add_items(p_household_id uuid, p_items jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_item    jsonb;
  v_id      uuid;
  v_name    text;
  v_qty     numeric;
  v_added   jsonb := '[]'::jsonb;
  v_skipped jsonb := '[]'::jsonb;
begin
  if pg_catalog.jsonb_typeof(p_items) is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'add between 1 and 50 items at a time' using errcode = '22023';
  end if;
  if pg_catalog.octet_length(p_items::text) > 65536 then
    raise exception 'request too large' using errcode = '22023';
  end if;
  if not private.is_household_member(p_household_id) then
    raise exception 'not a member of this household' using errcode = '42501';
  end if;

  for v_item in select e from pg_catalog.jsonb_array_elements(p_items) as t (e) loop
    if pg_catalog.jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'each item must be an object' using errcode = '22023';
    end if;
    v_id := (v_item ->> 'id')::uuid;
    v_name := pg_catalog.btrim(v_item ->> 'name');
    if v_id is null then
      raise exception 'each item needs an id' using errcode = '22023';
    end if;

    -- Saved by an earlier try whose answer got lost: it's already there.
    if exists (select 1 from public.item i where i.id = v_id and i.household_id = p_household_id) then
      v_added := v_added || pg_catalog.to_jsonb(v_id);
      continue;
    end if;
    -- The household already has one by that name (this also catches the same name twice in a batch).
    if exists (
      select 1 from public.item i
      where i.household_id = p_household_id and i.archived_at is null
        and pg_catalog.lower(pg_catalog.btrim(i.name)) = pg_catalog.lower(v_name)
    ) then
      v_skipped := v_skipped || pg_catalog.to_jsonb(v_name);
      continue;
    end if;

    v_qty := (v_item ->> 'package_qty')::numeric;
    insert into public.item (id, household_id, name, brand, store_id, location, base_unit, tracking_mode,
                             importance, perishable, shelf_life_days, prior_days_per_package)
    values (v_id, p_household_id, v_name,
            nullif(pg_catalog.btrim(v_item ->> 'brand'), ''),
            (v_item ->> 'store_id')::uuid,
            v_item ->> 'location',
            v_item ->> 'base_unit',
            v_item ->> 'tracking_mode',
            v_item ->> 'importance',
            (v_item ->> 'perishable')::boolean,
            (v_item ->> 'shelf_life_days')::integer,
            (v_item ->> 'prior_days_per_package')::numeric);

    insert into public.package_size (household_id, item_id, label, base_qty, is_default)
    values (p_household_id, v_id, coalesce(nullif(pg_catalog.btrim(v_item ->> 'package_label'), ''), 'Pack'), v_qty, true);

    case coalesce(v_item ->> 'initial', 'unknown')
      when 'have' then
        insert into public.inventory_event (household_id, item_id, type, qty_base, source)
        values (p_household_id, v_id, 'count', v_qty, 'setup');
      when 'out' then
        insert into public.inventory_event (household_id, item_id, type, source)
        values (p_household_id, v_id, 'empty', 'setup');
      when 'low' then
        insert into public.inventory_event (household_id, item_id, type, source)
        values (p_household_id, v_id, 'low', 'setup');
      when 'unknown' then
        null;
      else
        raise exception 'unknown starting state' using errcode = '22023';
    end case;

    v_added := v_added || pg_catalog.to_jsonb(v_id);
  end loop;

  return pg_catalog.jsonb_build_object('added', v_added, 'skipped', v_skipped);
end;
$$;
revoke all on function public.add_items(uuid, jsonb) from public, anon;
grant execute on function public.add_items(uuid, jsonb) to authenticated;

-- -------------------------------------------------------------------------------------------------
-- save_item: change an item's details and, optionally, replace its package sizes.
-- p_patch holds only the fields being changed (snake_case column names).
-- p_sizes, when given, is the full list of sizes: [{id, label, base_qty, is_default}], exactly one
-- default. Sizes not in the list are removed; listed ones are updated or added under the given id.
-- -------------------------------------------------------------------------------------------------
create function public.save_item(p_item_id uuid, p_patch jsonb, p_sizes jsonb default null)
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
begin
  if pg_catalog.jsonb_typeof(p_patch) is distinct from 'object' then
    raise exception 'patch must be an object' using errcode = '22023';
  end if;
  if pg_catalog.octet_length(p_patch::text) > 8192 or pg_catalog.octet_length(coalesce(p_sizes, '[]'::jsonb)::text) > 8192 then
    raise exception 'request too large' using errcode = '22023';
  end if;
  if exists (
    select 1 from pg_catalog.jsonb_object_keys(p_patch) as k (key)
    where k.key not in ('name', 'brand', 'store_id', 'location', 'base_unit', 'tracking_mode', 'importance',
                        'perishable', 'shelf_life_days', 'prior_days_per_package', 'min_on_hand')
  ) then
    raise exception 'unknown item field' using errcode = '22023';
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

  -- Clear the default first (only one may exist at a time), then drop sizes no longer listed.
  update public.package_size p set is_default = false where p.item_id = p_item_id and p.is_default;
  delete from public.package_size p where p.item_id = p_item_id and p.id <> all (v_ids);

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
revoke all on function public.save_item(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_item(uuid, jsonb, jsonb) to authenticated;
