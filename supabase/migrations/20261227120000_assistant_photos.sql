-- The assistant also says what product is in a photo. Its own times a month, on the same switch and the same money.

alter table public.assistant_days drop constraint assistant_days_kind_check, add constraint assistant_days_kind_check check (kind in ('message', 'draft', 'photo'));

create or replace function private.assistant_limits(p_kind text, out most integer, out most_premium integer, out tries integer)
language sql
immutable
set search_path = ''
as $$
  select l.most, l.most_premium, l.tries from (values ('message', 100, 500, 60), ('draft', 2, 20, 10), ('photo', 10, 100, 20)) as l (kind, most, most_premium, tries)
  where l.kind = p_kind
$$;

-- The most each one can cost, in millionths of a dollar. The server stops before a request that could go over it (_shared/assistant/meter.ts).
create or replace function private.assistant_reserve(p_kind text)
returns bigint
language sql
immutable
set search_path = ''
as $$ select case p_kind when 'draft' then 50000 when 'photo' then 5000 else 10000 end::bigint $$;

create function public.take_photo(p_user uuid)
returns text
language sql
security definer
set search_path = ''
as $$ select private.assistant_take(p_user, 'photo') $$;

create function public.close_photo(p_user uuid, p_outcome text, p_cost_micros bigint)
returns void
language sql
security definer
set search_path = ''
as $$ select private.assistant_close(p_user, 'photo', p_outcome, p_cost_micros) $$;

drop function public.assistant_status();
drop function public.manage_assistant(boolean, bigint);

-- For the owner's command: turns it on or off, changes the limit, and says how the month goes. With nothing to change, only the last.
create function public.manage_assistant(p_enabled boolean default null, p_cap_micros bigint default null)
returns table (enabled boolean, monthly_cap_micros bigint, spent_micros bigint, messages bigint, drafts bigint, photos bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := pg_catalog.date_trunc('month', private.assistant_day()::timestamp)::date;
begin
  update private.assistant_settings s
  set enabled = coalesce(p_enabled, s.enabled), monthly_cap_micros = coalesce(p_cap_micros, s.monthly_cap_micros)
  -- The API refuses to change every row of a table, even of one with a single row.
  where s.id;
  return query
    select s.enabled, s.monthly_cap_micros, case when s.month = v_month then s.spent_micros else 0 end, u.messages, u.drafts, u.photos
    from private.assistant_settings s,
      (select coalesce(pg_catalog.sum(d.messages) filter (where d.kind = 'message'), 0)::bigint as messages, coalesce(pg_catalog.sum(d.messages) filter (where d.kind = 'draft'), 0)::bigint as drafts,
         coalesce(pg_catalog.sum(d.messages) filter (where d.kind = 'photo'), 0)::bigint as photos
       from public.assistant_days d where d.day >= v_month and d.day < (v_month + interval '1 month')::date) u;
end;
$$;

-- For the person: whether there is an assistant, how much of the month they used, and when there will be more if there isn't now.
create function public.assistant_status()
returns table (
  is_on boolean, used integer, most integer, again_on date, drafts_used integer, drafts_most integer, drafts_again_on date,
  photos_used integer, photos_most integer, photos_again_on date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  return query select s.enabled, u.used, u.most, u.again_on, d.used, d.most, d.again_on, p.used, p.most, p.again_on
    from private.assistant_settings s, private.assistant_use(v_user, 'message') u, private.assistant_use(v_user, 'draft') d, private.assistant_use(v_user, 'photo') p;
end;
$$;

revoke execute on function public.take_photo(uuid), public.close_photo(uuid, text, bigint), public.manage_assistant(boolean, bigint), public.assistant_status() from public, anon, authenticated;
grant execute on function public.take_photo(uuid), public.close_photo(uuid, text, bigint), public.manage_assistant(boolean, bigint) to service_role;
grant execute on function public.assistant_status() to authenticated;
