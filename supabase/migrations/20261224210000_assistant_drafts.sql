-- The assistant also writes ads. It costs more than a message, so it has its own times a month, on the same switch and the same money.
--
-- What counts messages now counts both, by `kind`: a second copy of these rules could end up saying something else.

alter table public.assistant_days add column kind text not null default 'message' check (kind in ('message', 'draft'));
alter table public.assistant_days drop constraint assistant_days_pkey, add primary key (user_id, day, kind);

drop function private.assistant_reserve();
drop function private.assistant_use(uuid);
drop function public.assistant_status();
drop function public.manage_assistant(boolean, bigint);

-- The most each one can cost, in millionths of a dollar. The server stops before a request that could go over it (_shared/assistant/meter.ts).
create function private.assistant_reserve(p_kind text)
returns bigint
language sql
immutable
set search_path = ''
as $$ select case p_kind when 'draft' then 50000 else 10000 end::bigint $$;

-- What a person has used, and when there will be more if there aren't now.
create function private.assistant_use(p_user uuid, p_kind text, out used integer, out most integer, out again_on date)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.assistant_day();
  v_month date := pg_catalog.date_trunc('month', v_today::timestamp)::date;
  v_next date := (v_month + interval '1 month')::date;
  v_premium boolean := public.has_premium(p_user);
  v_tries integer := case p_kind when 'draft' then 10 else 60 end;
begin
  most := case p_kind when 'draft' then case when v_premium then 20 else 2 end else case when v_premium then 500 else 100 end end;
  select coalesce(pg_catalog.sum(d.messages), 0),
    case when coalesce(pg_catalog.sum(d.messages), 0) >= most then v_next
      -- Also the ones given back: someone trying to get past the rules doesn't get to try all day.
      when coalesce(pg_catalog.sum(d.messages + d.refused) filter (where d.day = v_today), 0) >= v_tries then v_today + 1
    end
  into used, again_on
  from public.assistant_days d
  where d.user_id = p_user and d.kind = p_kind and d.day >= v_month and d.day < v_next;
end;
$$;

-- `ok`, `off`, `cap` (the money of the month), `month` or `today` (what the person may use).
create function private.assistant_take(p_user uuid, p_kind text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := private.assistant_day();
  v_month date := pg_catalog.date_trunc('month', v_today::timestamp)::date;
  v_reserve bigint := private.assistant_reserve(p_kind);
  v_settings private.assistant_settings;
  v_again date;
begin
  -- One at a time, for everyone: two at once with one left would both see it.
  select s.* into v_settings from private.assistant_settings s for update;
  if not v_settings.enabled then return 'off'; end if;
  if v_settings.month <> v_month then v_settings.spent_micros := 0; end if;
  if v_settings.spent_micros + v_reserve > v_settings.monthly_cap_micros then return 'cap'; end if;

  select u.again_on into v_again from private.assistant_use(p_user, p_kind) u;
  if v_again is not null then return case when v_again = v_today + 1 and pg_catalog.date_trunc('month', v_again::timestamp)::date = v_month then 'today' else 'month' end; end if;

  update private.assistant_settings set month = v_month, spent_micros = v_settings.spent_micros + v_reserve where id;
  insert into public.assistant_days as d (user_id, day, kind, messages) values (p_user, v_today, p_kind, 1)
  on conflict (user_id, day, kind) do update set messages = d.messages + 1;
  return 'ok';
end;
$$;

-- Once for each one taken: what became of it and what it cost. Only an answer counts for the person.
create function private.assistant_close(p_user uuid, p_kind text, p_outcome text, p_cost_micros bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date;
begin
  if p_outcome is null or p_outcome not in ('answered', 'refused', 'failed') or p_cost_micros is null or p_cost_micros < 0 then
    raise exception 'not an outcome' using errcode = '23514';
  end if;
  perform 1 from private.assistant_settings for update;

  -- The last day with one: one taken a second before midnight is closed on the next day.
  update public.assistant_days d
  set messages = d.messages - case when p_outcome = 'answered' then 0 else 1 end,
    refused = d.refused + case when p_outcome = 'answered' then 0 else 1 end,
    cost_micros = d.cost_micros + p_cost_micros
  where d.user_id = p_user and d.kind = p_kind and d.messages > 0
    and d.day = (select pg_catalog.max(l.day) from public.assistant_days l where l.user_id = p_user and l.kind = p_kind and l.messages > 0)
  returning d.day into v_day;

  if v_day is not null then
    update private.assistant_settings s
    set spent_micros = greatest(s.spent_micros - private.assistant_reserve(p_kind) + p_cost_micros, 0)
    where s.month = pg_catalog.date_trunc('month', v_day::timestamp)::date;
  end if;
end;
$$;

-- For the server, before and after anything that costs.
create or replace function public.take_message(p_user uuid)
returns text
language sql
security definer
set search_path = ''
as $$ select private.assistant_take(p_user, 'message') $$;

create or replace function public.close_message(p_user uuid, p_outcome text, p_cost_micros bigint)
returns void
language sql
security definer
set search_path = ''
as $$ select private.assistant_close(p_user, 'message', p_outcome, p_cost_micros) $$;

create function public.take_draft(p_user uuid)
returns text
language sql
security definer
set search_path = ''
as $$ select private.assistant_take(p_user, 'draft') $$;

create function public.close_draft(p_user uuid, p_outcome text, p_cost_micros bigint)
returns void
language sql
security definer
set search_path = ''
as $$ select private.assistant_close(p_user, 'draft', p_outcome, p_cost_micros) $$;

-- For the owner's command: turns it on or off, changes the limit, and says how the month goes. With nothing to change, only the last.
create function public.manage_assistant(p_enabled boolean default null, p_cap_micros bigint default null)
returns table (enabled boolean, monthly_cap_micros bigint, spent_micros bigint, messages bigint, drafts bigint)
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
    select s.enabled, s.monthly_cap_micros, case when s.month = v_month then s.spent_micros else 0 end, u.messages, u.drafts
    from private.assistant_settings s,
      (select coalesce(pg_catalog.sum(d.messages) filter (where d.kind = 'message'), 0)::bigint as messages, coalesce(pg_catalog.sum(d.messages) filter (where d.kind = 'draft'), 0)::bigint as drafts
       from public.assistant_days d where d.day >= v_month and d.day < (v_month + interval '1 month')::date) u;
end;
$$;

-- For the person: whether there is an assistant, how much of the month they used, and when there will be more if there isn't now.
create function public.assistant_status()
returns table (is_on boolean, used integer, most integer, again_on date, drafts_used integer, drafts_most integer, drafts_again_on date)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  return query select s.enabled, u.used, u.most, u.again_on, d.used, d.most, d.again_on
    from private.assistant_settings s, private.assistant_use(v_user, 'message') u, private.assistant_use(v_user, 'draft') d;
end;
$$;

revoke execute on function private.assistant_reserve(text), private.assistant_use(uuid, text), private.assistant_take(uuid, text), private.assistant_close(uuid, text, text, bigint)
  from public, anon, authenticated, service_role;
revoke execute on function public.take_draft(uuid), public.close_draft(uuid, text, bigint), public.manage_assistant(boolean, bigint), public.assistant_status() from public, anon, authenticated;
grant execute on function public.take_draft(uuid), public.close_draft(uuid, text, bigint), public.manage_assistant(boolean, bigint) to service_role;
grant execute on function public.assistant_status() to authenticated;

-- "This isn't right" about an ad it wrote.
alter table public.corrections drop constraint corrections_about_check, add constraint corrections_about_check check (about in ('answer', 'price', 'costs', 'not_here', 'ad', 'other'));
