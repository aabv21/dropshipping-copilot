-- The limits of the assistant. It is off until the owner turns it on, with the most it may cost in a month.
--
-- A message is counted before it is answered, and given back if it wasn't. Its cost is known only at the end, so the most it could be is
-- set aside first: many at once can't go over the limit together, and one that was cut halfway stays counted as if it had cost all of it.

create table private.assistant_settings (
  -- One row.
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  -- Millionths of a dollar.
  monthly_cap_micros bigint not null default 0 check (monthly_cap_micros >= 0),
  -- What this month has cost. Here and not a sum of the days, which are erased with each account.
  month date not null default '2026-12-01',
  spent_micros bigint not null default 0 check (spent_micros >= 0),
  check (not enabled or monthly_cap_micros > 0)
);
insert into private.assistant_settings default values;
revoke all on private.assistant_settings from public, anon, authenticated, service_role;

create table public.assistant_days (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  -- The ones that count for the month: answered, or being answered.
  messages integer not null default 0 check (messages >= 0),
  -- The ones given back.
  refused integer not null default 0 check (refused >= 0),
  cost_micros bigint not null default 0 check (cost_micros >= 0),
  primary key (user_id, day)
);

alter table public.assistant_days enable row level security;
create policy "assistant_days_select_own" on public.assistant_days
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.assistant_days from anon, authenticated, service_role;
grant select on public.assistant_days to authenticated, service_role;

-- The day where the business is, which starts the day and the month for everyone.
create function private.assistant_day(p_now timestamptz default pg_catalog.now())
returns date
language sql
stable
set search_path = ''
as $$ select private.local_time('America/Bogota', p_now)::date $$;

-- The most a message can cost, in millionths of a dollar. The server stops before a request that could go over it (_shared/assistant/meter.ts).
create function private.assistant_reserve()
returns bigint
language sql
immutable
set search_path = ''
as $$ select 10000::bigint $$;

-- What a person has used, and when they can write again if they can't now.
create function private.assistant_use(p_user uuid, out used integer, out most integer, out again_on date)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.assistant_day();
  v_month date := pg_catalog.date_trunc('month', v_today::timestamp)::date;
  v_next date := (v_month + interval '1 month')::date;
begin
  most := case when public.has_premium(p_user) then 500 else 100 end;
  select coalesce(pg_catalog.sum(d.messages), 0),
    case when coalesce(pg_catalog.sum(d.messages), 0) >= most then v_next
      -- Also the ones given back: someone trying to get past the rules doesn't get to try all day.
      when coalesce(pg_catalog.sum(d.messages + d.refused) filter (where d.day = v_today), 0) >= 60 then v_today + 1
    end
  into used, again_on
  from public.assistant_days d
  where d.user_id = p_user and d.day >= v_month and d.day < v_next;
end;
$$;

-- For the server, before anything that costs: `ok`, `off`, `cap` (the money of the month), `month` or `today` (the messages of the person).
create function public.take_message(p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := private.assistant_day();
  v_month date := pg_catalog.date_trunc('month', v_today::timestamp)::date;
  v_settings private.assistant_settings;
  v_again date;
begin
  -- One at a time, for everyone: two at once with one left would both see it.
  select s.* into v_settings from private.assistant_settings s for update;
  if not v_settings.enabled then return 'off'; end if;
  if v_settings.month <> v_month then v_settings.spent_micros := 0; end if;
  if v_settings.spent_micros + private.assistant_reserve() > v_settings.monthly_cap_micros then return 'cap'; end if;

  select u.again_on into v_again from private.assistant_use(p_user) u;
  if v_again is not null then return case when v_again = v_today + 1 and pg_catalog.date_trunc('month', v_again::timestamp)::date = v_month then 'today' else 'month' end; end if;

  update private.assistant_settings set month = v_month, spent_micros = v_settings.spent_micros + private.assistant_reserve() where id;
  insert into public.assistant_days as d (user_id, day, messages) values (p_user, v_today, 1)
  on conflict (user_id, day) do update set messages = d.messages + 1;
  return 'ok';
end;
$$;

-- For the server, once for each message taken: what became of it and what it cost. Only an answer counts for the person.
create function public.close_message(p_user uuid, p_outcome text, p_cost_micros bigint)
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

  -- The last day with one: a message taken a second before midnight is closed on the next day.
  update public.assistant_days d
  set messages = d.messages - case when p_outcome = 'answered' then 0 else 1 end,
    refused = d.refused + case when p_outcome = 'answered' then 0 else 1 end,
    cost_micros = d.cost_micros + p_cost_micros
  where d.user_id = p_user and d.messages > 0
    and d.day = (select pg_catalog.max(l.day) from public.assistant_days l where l.user_id = p_user and l.messages > 0)
  returning d.day into v_day;

  if v_day is not null then
    update private.assistant_settings s
    set spent_micros = greatest(s.spent_micros - private.assistant_reserve() + p_cost_micros, 0)
    where s.month = pg_catalog.date_trunc('month', v_day::timestamp)::date;
  end if;
end;
$$;

-- For the owner's command: turns it on or off, changes the limit, and says how the month goes. With nothing to change, only the last.
create function public.manage_assistant(p_enabled boolean default null, p_cap_micros bigint default null)
returns table (enabled boolean, monthly_cap_micros bigint, spent_micros bigint, messages bigint)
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
    select s.enabled, s.monthly_cap_micros, case when s.month = v_month then s.spent_micros else 0 end,
      (select coalesce(pg_catalog.sum(d.messages), 0)::bigint from public.assistant_days d where d.day >= v_month and d.day < (v_month + interval '1 month')::date)
    from private.assistant_settings s;
end;
$$;

-- For the person: whether there is an assistant, how many messages of the month they used, and when they can write again if they can't now.
create function public.assistant_status()
returns table (is_on boolean, used integer, most integer, again_on date)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  return query select s.enabled, u.used, u.most, u.again_on from private.assistant_settings s, private.assistant_use(v_user) u;
end;
$$;

revoke execute on function private.assistant_day(timestamptz), private.assistant_reserve(), private.assistant_use(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.take_message(uuid), public.close_message(uuid, text, bigint), public.manage_assistant(boolean, bigint), public.assistant_status() from public, anon, authenticated;
grant execute on function public.take_message(uuid), public.close_message(uuid, text, bigint), public.manage_assistant(boolean, bigint) to service_role;
grant execute on function public.assistant_status() to authenticated;
