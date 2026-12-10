-- Membership management: leave a household, remove a member, hand over ownership, delete account.
-- Household settings (name, people_count, shopping_dow) are already editable by owners through the
-- household_update policy, and display_name through member_update_self.

-- Removes the caller from their household(s). An owner leaving hands ownership to the earliest-joined
-- remaining member; the last member leaving deletes the household, cascading its data.
create function private.leave_household_for(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_next uuid;
begin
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
end;
$$;
revoke all on function private.leave_household_for(uuid) from public;

create function public.leave_household()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  perform private.leave_household_for(auth.uid());
end;
$$;

create function public.remove_member(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid;
begin
  select household_id into v_household
  from public.household_member
  where user_id = auth.uid() and role = 'owner'
  limit 1;
  if v_household is null then
    raise exception 'only the owner can remove members' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'use leave_household to remove yourself' using errcode = '22023';
  end if;
  delete from public.household_member
  where household_id = v_household and user_id = p_user_id;
  if not found then
    raise exception 'not a member of this household' using errcode = '22023';
  end if;
end;
$$;

create function public.transfer_ownership(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid;
begin
  select household_id into v_household
  from public.household_member
  where user_id = auth.uid() and role = 'owner'
  limit 1;
  if v_household is null then
    raise exception 'only the owner can transfer ownership' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'you are already the owner' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.household_member where household_id = v_household and user_id = p_user_id
  ) then
    raise exception 'not a member of this household' using errcode = '22023';
  end if;
  update public.household_member set role = 'owner'
  where household_id = v_household and user_id = p_user_id;
  update public.household_member set role = 'member'
  where household_id = v_household and user_id = auth.uid();
end;
$$;

create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  perform private.leave_household_for(v_uid);
  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.leave_household() from public, anon;
revoke all on function public.remove_member(uuid) from public, anon;
revoke all on function public.transfer_ownership(uuid) from public, anon;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.leave_household() to authenticated;
grant execute on function public.remove_member(uuid) to authenticated;
grant execute on function public.transfer_ownership(uuid) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
