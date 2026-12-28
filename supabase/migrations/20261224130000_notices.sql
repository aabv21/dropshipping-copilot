-- What needs a person's attention: a test near its limit, orders that take long, a result, and the week. Written here so that the app and
-- the phone say the same. They carry no amounts or names: the app adds them on screen, from the accounts.

alter table public.profiles
  add column notify_limit boolean not null default true,
  add column notify_late boolean not null default true,
  add column notify_done boolean not null default true,
  add column notify_week boolean not null default false;
grant update (notify_limit, notify_late, notify_done, notify_week) on public.profiles to authenticated;

create table public.notices (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- What it is about. The same thing is told once.
  key text not null check (char_length(key) between 1 and 120),
  kind text not null check (kind in ('limit', 'late', 'done', 'week')),
  test_id uuid,
  -- For the orders, when the newest of them left. For a week, its Monday. For the rest, the day it was told.
  day date not null,
  -- For a limit, 80 or 100 percent of it. For the orders, how many.
  n integer,
  -- The limit was reached counting the days with nothing written as the person planned them.
  guessed boolean not null default false,
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  primary key (user_id, key),
  foreign key (user_id, test_id) references public.product_tests (user_id, id),
  constraint notices_about check ((kind in ('limit', 'done')) = (test_id is not null))
);

create index notices_by_test on public.notices (user_id, test_id);

alter table public.notices enable row level security;

create policy "notices_select_own" on public.notices
  for select to authenticated using (user_id = (select auth.uid()));
create policy "notices_update_own" on public.notices
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.notices from anon, authenticated;
grant select, update (seen_at) on public.notices to authenticated;
grant select, insert, update, delete on public.notices to service_role;

-- The day and the hour where the person is. A time zone comes from their device: one that this database doesn't know counts as Bogotá's.
create function private.local_time(p_timezone text, p_now timestamptz)
returns timestamp
language plpgsql
stable
set search_path = ''
as $$
begin
  return p_now at time zone coalesce(p_timezone, 'America/Bogota');
exception when invalid_parameter_value then
  return p_now at time zone 'America/Bogota';
end;
$$;

-- How much of their limits the running tests of a person have reached today, by what is written and by a guess. The app can't see the ads:
-- a day with nothing written is more often one that was forgotten than one with no ads, so the guess counts it as planned. The same as
-- `mayHaveSpent` in _shared/outcome.ts, which an integration test compares.
create function private.limits_reached(p_user uuid, p_today date)
returns table (key text, test_id uuid, n integer, guessed boolean)
language sql
stable
set search_path = ''
as $$
  select pg_catalog.format('limit:%s:%s:%s%s', l.n, t.loss_limit, t.id, case when g.guessed then ':guessed' end), t.id, l.n, g.guessed
  from public.product_tests t
  cross join lateral (
    -- Left as `numeric`, which has room for any total.
    select coalesce(sum(d.spent), 0) as written,
      pg_catalog.count(*) filter (where d.spent > 0 and d.day < p_today and (t.ads_complete_to is null or d.day > t.ads_complete_to)) as days
    from (
      select e.day, sum(e.main_minor) as spent from public.ledger_entries e
      where e.user_id = p_user and e.product_id = t.product_id and e.type = 'ad_spend' and e.day >= t.started_on
      group by e.day
    ) d
  ) s
  cross join lateral (
    values (false, s.written), (true, s.written + greatest(0, p_today - greatest(t.started_on, t.ads_complete_to + 1) - s.days) * t.daily)
  ) g (guessed, spent)
  cross join (values (80), (100)) l (n)
  where t.user_id = p_user and t.stopped_on is null and g.spent * 100 >= t.loss_limit * l.n
$$;

-- Writes what there is to tell one person. Doing it again adds nothing.
create function private.make_notices(p_user uuid, p_now timestamptz default now())
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_today date;
  v_week date;
begin
  select * into v_profile from public.profiles where user_id = p_user;
  if not found then
    return;
  end if;
  v_today := private.local_time(v_profile.timezone, p_now)::date;

  if v_profile.notify_limit then
    -- What is no longer true goes: the limit was raised, or an amount was corrected. If it happens again, it is told again.
    delete from public.notices n using public.product_tests t
    where n.user_id = p_user and n.kind = 'limit' and t.user_id = n.user_id and t.id = n.test_id and t.stopped_on is null
      and n.key not in (select r.key from private.limits_reached(p_user, v_today) r);

    -- Of each test, the most serious. What was written goes before a guess.
    insert into public.notices (user_id, key, kind, test_id, day, n, guessed)
    select distinct on (r.test_id) p_user, r.key, 'limit', r.test_id, v_today, r.n, r.guessed
    from private.limits_reached(p_user, v_today) r
    order by r.test_id, r.n desc, r.guessed
    on conflict do nothing;
  end if;

  if v_profile.notify_late then
    -- Told again only when one more takes long, not when one of them arrives.
    insert into public.notices (user_id, key, kind, day, n)
    select p_user, 'late:' || o.newest, 'late', o.newest, o.many
    from (
      select max(shipped_on) as newest, pg_catalog.count(*) as many from public.orders
      where user_id = p_user and state = 'shipped' and shipped_on < v_today - 5
    ) o
    where o.newest is not null
      and not exists (select 1 from public.notices n where n.user_id = p_user and n.kind = 'late' and n.day >= o.newest)
    on conflict do nothing;
  end if;

  if v_profile.notify_done then
    -- The same rule as `phase` in _shared/outcome.ts, which an integration test compares: nine of every ten orders closed, or thirty days.
    insert into public.notices (user_id, key, kind, test_id, day)
    select p_user, pg_catalog.format('done:%s:%s', t.stopped_on, t.id), 'done', t.id, v_today
    from public.product_tests t
    cross join lateral (
      select pg_catalog.count(*) as placed, pg_catalog.count(*) filter (where o.state in ('delivered', 'returned')) as closed
      from public.orders o
      where o.user_id = p_user and o.product_id = t.product_id and o.state <> 'cancelled' and o.placed_on between t.started_on and t.stopped_on
        and not exists (
          select 1 from public.product_tests later
          where later.user_id = p_user and later.product_id = t.product_id and later.started_on > t.started_on and later.started_on <= o.placed_on
        )
    ) c
    where t.user_id = p_user and t.stopped_on < v_today and (c.closed * 10 >= c.placed * 9 or v_today - t.stopped_on >= 30)
    on conflict do nothing;
  end if;

  if v_profile.notify_week then
    v_week := pg_catalog.date_trunc('week', v_today::timestamp)::date - 7;
    insert into public.notices (user_id, key, kind, day)
    select p_user, 'week:' || v_week, 'week', v_week
    where exists (select 1 from public.ledger_entries e where e.user_id = p_user and e.day between v_week and v_week + 6)
    on conflict do nothing;
  end if;
end;
$$;

-- What there is to tell the person who asks, the newest first.
create function public.read_notices()
returns setof public.notices
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  perform private.make_notices(v_user);
  return query
    select * from public.notices n
    where n.user_id = v_user and n.created_at > pg_catalog.now() - interval '60 days'
    -- Of those written at the same moment, the money about to be lost goes first.
    order by n.created_at desc, n.kind <> 'limit', n.key
    limit 100;
end;
$$;

revoke execute on function private.local_time(text, timestamptz), private.limits_reached(uuid, date), private.make_notices(uuid, timestamptz), public.read_notices() from public, anon, authenticated;
grant execute on function public.read_notices() to authenticated;
