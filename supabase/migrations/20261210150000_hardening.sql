-- Hardening before open sign-up (from the security audit).
--   * One household per person, enforced by the database (the RPC checks alone could race).
--   * Size limits on free-text and numeric columns, so one account can't fill the free tier.

create unique index household_member_one_per_user on public.household_member (user_id);

alter table public.item
  add constraint item_aliases_bounded
    check (cardinality(aliases) <= 20 and char_length(array_to_string(aliases, '')) <= 600);

alter table public.inventory_event
  add constraint inventory_event_qty_bounded check (qty_base is null or abs(qty_base) <= 10000000);

alter table public.package_size
  add constraint package_size_qty_bounded check (base_qty <= 10000000);
