-- Free-tier Supabase projects pause after about a week without database activity.
-- A scheduled GitHub Action calls this once a day as a safety net. It reads no household data,
-- so it is the only thing the anonymous role may call.
create function public.keepalive()
returns boolean
language sql
stable
set search_path = ''
as $$
  select true;
$$;

revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated;
