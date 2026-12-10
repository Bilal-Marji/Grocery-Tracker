-- Roles and join approval.
--   * Roles: owner, admin, member. The owner makes or unmakes admins, hands over ownership and can
--     remove anyone. Admins approve or decline join requests, remove regular members and edit the
--     household settings.
--   * An invite code no longer joins straight away: it files a join request that the owner or an
--     admin approves. Anyone signed in can request, including people already in a household; they
--     move over when approved. An owner with other members must hand over ownership first.
--   * Members can only be removed through remove_member (no direct deletes), so the role rules hold.
--   * Exactly one owner per household, enforced by an index. Every change to a household's members
--     takes a per-household lock and re-reads roles under it, so concurrent changes can't leave a
--     household with no owner or two.
--   * Neither table is added to the realtime publication: Realtime doesn't apply row security to
--     DELETE events, so every signed-in user would see who leaves which household.

-- =====================================================================================
-- Roles
-- =====================================================================================
alter table public.household_member drop constraint household_member_role_check;
alter table public.household_member
  add constraint household_member_role_check check (role in ('owner', 'admin', 'member'));
create unique index household_member_one_owner on public.household_member (household_id) where role = 'owner';

-- Serializes every membership change in one household.
create function private.lock_household(p_household_id uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('household'), pg_catalog.hashtext(p_household_id::text));
$$;
revoke all on function private.lock_household(uuid) from public, anon, authenticated;

-- The caller's household and role, read after taking that household's lock.
create function private.my_locked_membership(out household_id uuid, out role text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  select m.household_id into household_id from public.household_member m where m.user_id = auth.uid();
  if household_id is null then
    return;
  end if;
  perform private.lock_household(household_id);
  select m.role into role from public.household_member m
  where m.household_id = my_locked_membership.household_id and m.user_id = auth.uid();
end;
$$;
revoke all on function private.my_locked_membership() from public, anon, authenticated;

create function private.is_household_admin(p_household_id uuid)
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
      and m.role in ('owner', 'admin')
  );
$$;
revoke all on function private.is_household_admin(uuid) from public;
grant execute on function private.is_household_admin(uuid) to authenticated;

-- Admins edit household settings too.
drop policy household_update on public.household;
create policy household_update on public.household for update to authenticated
  using ((select private.is_household_admin(id)))
  with check ((select private.is_household_admin(id)));

-- Removing people goes through remove_member only.
drop policy member_delete_by_owner on public.household_member;
revoke delete on public.household_member from authenticated;

-- =====================================================================================
-- Join requests
-- =====================================================================================
create table public.household_join_request (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.household (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  display_name  text not null check (char_length(btrim(display_name)) between 1 and 40),
  created_at    timestamptz not null default now(),
  -- One pending request per person: a new one replaces the old.
  unique (user_id)
);
create index household_join_request_household_idx on public.household_join_request (household_id);

alter table public.household_join_request enable row level security;
revoke all on public.household_join_request from public, anon, authenticated;
grant select on public.household_join_request to authenticated;

-- The requester sees their own; the owner and admins see their household's. All writes go through RPCs.
create policy join_request_select on public.household_join_request for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_household_admin(household_id)));


-- Codes no longer join directly.
drop function if exists public.join_with_code(text, text);

-- An owner can't walk away from a household that still has other people in it.
create function private.owns_shared_household(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_member m
    where m.user_id = p_user_id and m.role = 'owner'
      and exists (select 1 from public.household_member o where o.household_id = m.household_id and o.user_id <> p_user_id)
  );
$$;
revoke all on function private.owns_shared_household(uuid) from public, anon, authenticated;

-- Files (or replaces) the caller's request to join the household behind a code.
create function public.request_to_join(p_code text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := auth.uid();
  v_household uuid;
  v_id        uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  perform private.take(v_uid, 'join_request/hour', 10, interval '1 hour');
  select c.household_id into v_household
  from public.household_invite_code c
  where c.code = upper(btrim(p_code))
    and c.revoked_at is null
    and c.expires_at > now();
  -- A wrong code answers null instead of raising, so the guess (and its count) is kept.
  if v_household is null then
    return null;
  end if;
  if exists (select 1 from public.household_member m where m.household_id = v_household and m.user_id = v_uid) then
    raise exception 'you are already in this household' using errcode = '23505';
  end if;
  if private.owns_shared_household(v_uid) then
    raise exception 'hand over ownership of your household before joining another' using errcode = '42501';
  end if;
  if (select count(*) from public.household_join_request r
      where r.household_id = v_household and r.user_id <> v_uid) >= 20 then
    raise exception 'household limit reached: 20 waiting join requests' using errcode = 'P0001';
  end if;

  delete from public.household_join_request where user_id = v_uid;
  insert into public.household_join_request (household_id, user_id, display_name)
  values (v_household, v_uid, btrim(p_display_name))
  returning id into v_id;
  return v_id;
end;
$$;

-- The caller's waiting request, with the household's name (they can't read the household yet).
create function public.my_join_request()
returns table (request_id uuid, household_name text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, h.name, r.created_at
  from public.household_join_request r
  join public.household h on h.id = r.household_id
  where r.user_id = (select auth.uid());
$$;

create function public.cancel_join_request()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.household_join_request where user_id = (select auth.uid());
$$;

create function public.approve_join_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.household_join_request%rowtype;
begin
  perform private.take(auth.uid(), 'review_request/hour', 60, interval '1 hour');
  select * into v_req from public.household_join_request where id = p_request_id;
  if not found then
    raise exception 'join request not found' using errcode = 'P0002';
  end if;
  perform private.lock_household(v_req.household_id);
  -- Re-read under the lock: the request may have been cancelled or answered meanwhile.
  select * into v_req from public.household_join_request where id = p_request_id for update;
  if not found or not private.is_household_admin(v_req.household_id) then
    raise exception 'join request not found' using errcode = 'P0002';
  end if;
  -- Still free to move? (They may have become an owner since asking.)
  if private.owns_shared_household(v_req.user_id) then
    raise exception 'they now own a household with other people in it and must hand it over first' using errcode = '42501';
  end if;

  delete from public.household_join_request where id = v_req.id;
  perform private.leave_household_for(v_req.user_id);
  insert into public.household_member (household_id, user_id, display_name, role)
  values (v_req.household_id, v_req.user_id, v_req.display_name, 'member');
end;
$$;

create function public.decline_join_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid;
begin
  perform private.take(auth.uid(), 'review_request/hour', 60, interval '1 hour');
  select household_id into v_household from public.household_join_request where id = p_request_id;
  if v_household is null or not private.is_household_admin(v_household) then
    raise exception 'join request not found' using errcode = 'P0002';
  end if;
  -- Same lock as approve: if they were let in meanwhile, say so instead of reporting a decline.
  perform private.lock_household(v_household);
  delete from public.household_join_request where id = p_request_id;
  if not found then
    raise exception 'join request not found' using errcode = 'P0002';
  end if;
end;
$$;

-- =====================================================================================
-- Membership management with roles
-- =====================================================================================

-- Leaving: an owner hands the household to the longest-standing admin, else the longest-standing
-- member. The last person out deletes the household and its data.
create or replace function private.leave_household_for(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_next uuid;
  v_role text;
begin
  perform private.trusted(true);
  for r in
    select household_id from public.household_member where user_id = p_user_id
  loop
    perform private.lock_household(r.household_id);
    -- The role as it is now, under the lock (it may have changed since the loop started).
    v_role := null;
    delete from public.household_member
    where household_id = r.household_id and user_id = p_user_id
    returning role into v_role;
    if v_role is null then
      continue;
    end if;

    select m.user_id into v_next
    from public.household_member m
    where m.household_id = r.household_id
    order by (m.role = 'admin') desc, m.joined_at, m.user_id
    limit 1;

    if v_next is null then
      delete from public.household where id = r.household_id;
    elsif v_role = 'owner'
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

-- The owner removes anyone; an admin removes regular members only.
create or replace function public.remove_member(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me     record;
  v_target text;
begin
  perform private.take(auth.uid(), 'manage_members/hour', 60, interval '1 hour');
  select * into v_me from private.my_locked_membership();
  if v_me.role is null or v_me.role not in ('owner', 'admin') then
    raise exception 'only the owner or an admin can remove members' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'use leave_household to remove yourself' using errcode = '22023';
  end if;
  select role into v_target from public.household_member
  where household_id = v_me.household_id and user_id = p_user_id;
  if v_target is null then
    raise exception 'not a member of this household' using errcode = '22023';
  end if;
  if v_me.role = 'admin' and v_target <> 'member' then
    raise exception 'admins can only remove regular members' using errcode = '42501';
  end if;
  delete from public.household_member
  where household_id = v_me.household_id and user_id = p_user_id;
end;
$$;

-- Owner only: make someone an admin or a regular member.
create function public.set_member_role(p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid;
begin
  perform private.take(auth.uid(), 'manage_members/hour', 60, interval '1 hour');
  if p_role not in ('admin', 'member') then
    raise exception 'role must be admin or member' using errcode = '22023';
  end if;
  select m.household_id into v_household from private.my_locked_membership() m where m.role = 'owner';
  if v_household is null then
    raise exception 'only the owner can change roles' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'you are the owner' using errcode = '22023';
  end if;
  update public.household_member set role = p_role
  where household_id = v_household and user_id = p_user_id;
  if not found then
    raise exception 'not a member of this household' using errcode = '22023';
  end if;
end;
$$;

-- Handing over: the old owner stays on as an admin.
create or replace function public.transfer_ownership(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid;
begin
  perform private.take(auth.uid(), 'manage_members/hour', 60, interval '1 hour');
  select m.household_id into v_household from private.my_locked_membership() m where m.role = 'owner';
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
  update public.household_member set role = 'admin'
  where household_id = v_household and user_id = auth.uid();
  update public.household_member set role = 'owner'
  where household_id = v_household and user_id = p_user_id;
end;
$$;

revoke all on function public.request_to_join(text, text) from public, anon;
revoke all on function public.my_join_request() from public, anon;
revoke all on function public.cancel_join_request() from public, anon;
revoke all on function public.approve_join_request(uuid) from public, anon;
revoke all on function public.decline_join_request(uuid) from public, anon;
revoke all on function public.set_member_role(uuid, text) from public, anon;
grant execute on function public.request_to_join(text, text) to authenticated;
grant execute on function public.my_join_request() to authenticated;
grant execute on function public.cancel_join_request() to authenticated;
grant execute on function public.approve_join_request(uuid) to authenticated;
grant execute on function public.decline_join_request(uuid) to authenticated;
grant execute on function public.set_member_role(uuid, text) to authenticated;
