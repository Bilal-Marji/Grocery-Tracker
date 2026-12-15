-- "Plenty": someone looked and says there's at least enough until after the next trip.
-- qty_base is that minimum (base units, > 0), not an exact count: the app raises its estimate to it
-- if it was lower, and never learns a usage rate from it as if it were a count.
-- Size limit (inventory_event_qty_bounded) and the per-person write rate limit already cover it.

alter table public.inventory_event
  drop constraint inventory_event_type_check,
  add constraint inventory_event_type_check
    check (type in ('purchase', 'use', 'discard', 'count', 'empty', 'low', 'lasted', 'void', 'plenty'));

alter table public.inventory_event
  drop constraint inventory_event_shape,
  add constraint inventory_event_shape check (
    case type
      when 'purchase' then coalesce(qty_base > 0, false)  and duration_days is null and voids_event_id is null
      when 'use'      then coalesce(qty_base > 0, false)  and duration_days is null and voids_event_id is null
      when 'discard'  then coalesce(qty_base > 0, false)  and duration_days is null and voids_event_id is null
      when 'count'    then coalesce(qty_base >= 0, false) and duration_days is null and voids_event_id is null
      when 'plenty'   then coalesce(qty_base > 0, false)  and duration_days is null and voids_event_id is null
      when 'lasted'   then coalesce(qty_base > 0, false)  and coalesce(duration_days > 0, false) and voids_event_id is null
      when 'empty'    then qty_base is null and duration_days is null and voids_event_id is null
      when 'low'      then qty_base is null and duration_days is null and voids_event_id is null
      when 'void'     then qty_base is null and duration_days is null and voids_event_id is not null
      else false
    end
  );
