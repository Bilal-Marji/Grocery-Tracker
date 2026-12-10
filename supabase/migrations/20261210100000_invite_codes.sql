-- Shareable invite codes replace email invites. Email invites matched on the sign-in email, which is
-- unsafe once anyone can sign up (they could register an invited address before its owner does).
-- A code is 8 characters from an unambiguous alphabet (no 0/O, 1/I/L), reusable until it expires
-- (7 days) or a member revokes it.

drop function if exists public.accept_household_invite(uuid, text);
drop function if exists public.my_pending_invites();
drop table if exists public.household_invite;

create table public.household_invite_code (
  code          text primary key check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$'),
  household_id  uuid not null references public.household (id) on delete cascade,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '7 days',
  revoked_at    timestamptz
);
create index household_invite_code_household_idx on public.household_invite_code (household_id);

alter table public.household_invite_code enable row level security;
revoke all on public.household_invite_code from anon, public;
revoke update on public.household_invite_code from authenticated;
grant select, insert, delete on public.household_invite_code to authenticated;
grant update (revoked_at) on public.household_invite_code to authenticated;

-- Any member can invite, see the household's codes, and revoke or delete them.
create policy invite_code_select on public.household_invite_code for select to authenticated
  using ((select private.is_household_member(household_id)));
create policy invite_code_insert on public.household_invite_code for insert to authenticated
  with check ((select private.is_household_member(household_id)) and created_by = (select auth.uid()));
create policy invite_code_update on public.household_invite_code for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy invite_code_delete on public.household_invite_code for delete to authenticated
  using ((select private.is_household_member(household_id)));

-- Random code from the strong random source behind gen_random_uuid (skipping its fixed version bits).
create function private.random_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea := uuid_send(gen_random_uuid());
  v_pos   int[] := array[0, 1, 2, 3, 4, 5, 10, 11];
  v_code  text := '';
  i       int;
begin
  foreach i in array v_pos loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 31) + 1, 1);
  end loop;
  return v_code;
end;
$$;
revoke all on function private.random_invite_code() from public;

create function public.create_invite_code(p_household_id uuid)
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

-- What a person sees before joining. Works signed out so the join link can show it on the login screen.
create function public.invite_preview(p_code text)
returns table (household_name text, invited_by_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select h.name, m.display_name
  from public.household_invite_code c
  join public.household h on h.id = c.household_id
  left join public.household_member m on m.household_id = c.household_id and m.user_id = c.created_by
  where c.code = upper(btrim(p_code))
    and c.revoked_at is null
    and c.expires_at > now();
$$;

create function public.join_with_code(p_code text, p_display_name text)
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
  select c.household_id into v_household
  from public.household_invite_code c
  where c.code = upper(btrim(p_code))
    and c.revoked_at is null
    and c.expires_at > now();
  if v_household is null then
    raise exception 'this invite code is invalid or has expired' using errcode = '42501';
  end if;
  if exists (select 1 from public.household_member m where m.user_id = v_uid) then
    raise exception 'you already belong to a household' using errcode = '23505';
  end if;

  insert into public.household_member (household_id, user_id, display_name, role)
  values (v_household, v_uid, btrim(p_display_name), 'member');
  return v_household;
end;
$$;

revoke all on function public.create_invite_code(uuid) from public, anon;
revoke all on function public.invite_preview(text) from public;
revoke all on function public.join_with_code(text, text) from public, anon;
grant execute on function public.create_invite_code(uuid) to authenticated;
grant execute on function public.invite_preview(text) to anon, authenticated;
grant execute on function public.join_with_code(text, text) to authenticated;
