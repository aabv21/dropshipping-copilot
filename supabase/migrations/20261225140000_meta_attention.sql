-- What Meta says counts for the limit of a test at once, and the person is told when nothing more comes from it.

-- A limit that finds out tomorrow is late: what goes of today counts, though it isn't in the ledger. The rest is as it was, and `testFigures` in
-- _shared/outcome.ts says the same, which an integration test compares. A day that Meta said to have no ads is already in `ads_complete_to`.
create or replace function private.limits_reached(p_user uuid, p_today date)
returns table (key text, test_id uuid, n integer, guessed boolean)
language sql
stable
set search_path = ''
as $$
  with pending as materialized (select m.product_id, m.day, m.main_minor from private.meta_pending(p_user) m)
  select pg_catalog.format('limit:%s:%s:%s%s', l.n, t.loss_limit, t.id, case when g.guessed then ':guessed' end), t.id, l.n, g.guessed
  from public.product_tests t
  cross join lateral (
    -- Left as `numeric`, which has room for any total.
    select coalesce(sum(d.spent), 0) as written,
      pg_catalog.count(*) filter (where d.spent > 0 and d.day < p_today and (t.ads_complete_to is null or d.day > t.ads_complete_to)) as days
    from (
      select k.day, sum(k.main_minor) as spent from (
        select e.day, e.main_minor from public.ledger_entries e where e.user_id = p_user and e.product_id = t.product_id and e.type = 'ad_spend' and e.day >= t.started_on
        union all
        select m.day, m.main_minor from pending m where m.product_id = t.product_id and m.day >= t.started_on
      ) k
      group by k.day
    ) d
  ) s
  cross join lateral (
    values (false, s.written), (true, s.written + greatest(0, p_today - greatest(t.started_on, t.ads_complete_to + 1) - s.days) * t.daily)
  ) g (guessed, spent)
  cross join (values (80), (100)) l (n)
  where t.user_id = p_user and t.stopped_on is null and g.spent * 100 >= t.loss_limit * l.n
$$;

-- The notices. ------------------------------------------------------------------------------------------------------------------------------

alter table public.profiles add column notify_meta boolean not null default true;
grant update (notify_meta) on public.profiles to authenticated;

-- When each ad was first seen, to tell only what is new.
alter table public.meta_ads add column seen_at timestamptz not null default now();

alter table public.notices drop constraint notices_kind_check;
-- Of Meta: the account or the key stopped; the key ends on `day`; nothing was read for days; `n` days on which Meta says
-- more than the person wrote; and `n` ads that don't say what they are.
alter table public.notices add constraint notices_kind_check check (kind in ('limit', 'late', 'done', 'week', 'shop', 'meta_account', 'meta_key', 'meta_ends', 'meta_quiet', 'meta_apart', 'meta_ads'));

-- What there is to say of the ad account of a person now. Each `key` is told once. The screen follows the same rules, in src/meta/useMeta.ts.
create function private.meta_says(p_user uuid, p_now timestamptz)
returns table (key text, kind text, day date, n integer)
language sql
stable
set search_path = ''
as $$
  select s.key, s.kind, s.day, s.n
  from public.meta_links l
  join public.profiles p on p.user_id = l.user_id
  cross join lateral (select private.local_time(p.timezone, p_now)::date as today) t
  cross join lateral (
    select 'meta-' || l.trouble || ':' || extract(epoch from l.trouble_at)::bigint as key, 'meta_' || l.trouble as kind, t.today as day, null::integer as n
    where l.trouble is not null
    union all
    select 'meta-ends:' || l.key_ends_on, 'meta_ends', l.key_ends_on, null
    where l.trouble is distinct from 'key' and l.key_ends_on between t.today and t.today + 7
    union all
    select 'meta-quiet:' || extract(epoch from l.read_at)::bigint, 'meta_quiet', t.today, null
    where l.trouble is distinct from 'key' and l.read_at <= p_now - interval '2 days'
    union all
    -- Told again when there is a newer day, and not because they haven't answered yet.
    select 'meta-apart:' || max(a.day), 'meta_apart', t.today, pg_catalog.count(distinct a.day)::integer
    from private.meta_apart(l.user_id) a
    having pg_catalog.count(*) > 0
    union all
    select 'meta-ads:' || t.today, 'meta_ads', t.today, w.n
    from (
      select pg_catalog.count(*)::integer as n from public.meta_ads a
      where a.user_id = l.user_id and a.place is null and exists (select from public.meta_days d where d.user_id = a.user_id and d.meta_ad = a.meta_ad and d.amount_minor > 0 and d.day >= l.since)
    ) w
    where w.n > 0
  ) s
  where l.user_id = p_user and l.account is not null and public.has_premium(p_user);
$$;

-- Ads that wait are told once a day at most, and only when there is a new one: not again because they haven't answered yet.
create function private.make_meta_notice(p_user uuid, p_now timestamptz default now())
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notices (user_id, key, kind, day, n, created_at)
  select p_user, s.key, s.kind, s.day, s.n, p_now
  from private.meta_says(p_user, p_now) s
  where exists (select from public.profiles p where p.user_id = p_user and p.notify_meta)
    and (s.kind <> 'meta_ads' or exists (
      select from public.meta_ads a
      where a.user_id = p_user and a.place is null
        and a.seen_at > coalesce((select max(n.created_at) from public.notices n where n.user_id = p_user and n.kind = 'meta_ads'), '-infinity')
    ))
  on conflict do nothing;
$$;

create or replace function public.read_notices()
returns setof public.notices
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  perform private.make_notices(v_user);
  perform private.make_shop_notice(v_user);
  perform private.make_meta_notice(v_user);
  return query
    select * from public.notices n
    where n.user_id = v_user and n.created_at > pg_catalog.now() - interval '60 days'
    -- Of those written at the same moment, the money about to be lost goes first.
    order by n.created_at desc, n.kind <> 'limit', n.key
    limit 100;
end;
$$;

-- What has to be sent now, already marked as sent: two calls never send the same. Only the server that sends may call it.
-- The answer never has more than the 1,000 rows of `max_rows` in config.toml: what doesn't fit isn't marked, and goes the next time.
-- NOTE: it goes through everyone with a device in one call, which has 8 seconds. A person with 30,000 orders takes 0.01. With tens of thousands of
-- people, or if one ever takes too long, the way out is one call per person.
create or replace function public.take_pushes(p_now timestamptz default now())
returns table (
  endpoint text, p256dh text, auth text, language text, details boolean, kind text, product_id uuid, test_id uuid,
  day date, n integer, guessed boolean, name text, spent bigint, loss_limit bigint
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_profile public.profiles;
  v_time timestamp;
  v_left integer;
  v_rows integer := 0;
  v_many integer;
  v_keys text[];
begin
  -- Two at the same time could each send the two of the day.
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('take_pushes', 0)) then
    return;
  end if;

  for v_profile in select p.* from public.profiles p where exists (select 1 from public.push_devices d where d.user_id = p.user_id) loop
    -- One person takes 70 at most: five limits and two more, in ten devices.
    exit when v_rows > 1000 - 70;
    v_time := private.local_time(v_profile.timezone, p_now);
    -- Quiet from 21:00 to 07:00 goes through midnight; from 13:00 to 15:00 doesn't.
    continue when case when v_profile.quiet_from <= v_profile.quiet_to
      then v_time::time >= v_profile.quiet_from and v_time::time < v_profile.quiet_to
      else v_time::time >= v_profile.quiet_from or v_time::time < v_profile.quiet_to end;

    -- Each person apart: what fails for one, whatever it is, doesn't leave the others without theirs.
    begin
      perform private.make_notices(v_profile.user_id, p_now);
      perform private.make_shop_notice(v_profile.user_id, p_now);
      perform private.make_meta_notice(v_profile.user_id, p_now);

      select 2 - pg_catalog.count(*) into v_left from public.notices s
      where s.user_id = v_profile.user_id and s.kind <> 'limit' and private.local_time(v_profile.timezone, s.pushed_at)::date = v_time::date;

      with waiting as (
        select w.* from public.notices w
        where w.user_id = v_profile.user_id and w.pushed_at is null and w.seen_at is null and w.created_at > p_now - interval '1 day' and w.created_at <= p_now
      ), chosen as (
        -- Of each test, only the most serious, and only while its ads are on. These don't count for the two of the day.
        (select l.key from (
         select distinct on (w.test_id) w.key, w.n, w.created_at
         from waiting w join public.product_tests t on t.user_id = w.user_id and t.id = w.test_id and t.stopped_on is null
         where w.kind = 'limit' order by w.test_id, w.n desc, w.guessed
        ) l order by l.n desc, l.created_at limit 5)
        union all
        (select w.key from waiting w
         where w.kind in ('done', 'week')
           or (w.kind = 'late' and exists (select 1 from public.orders o where o.user_id = w.user_id and o.state = 'shipped' and o.shipped_on <= w.day))
           or (w.kind = 'shop' and case when w.n = 0 then private.shop_stopped(w.user_id, p_now) else private.shop_needs(w.user_id, p_now) > 0 end)
           or exists (select from private.meta_says(w.user_id, p_now) m where m.kind = w.kind and (m.kind in ('meta_apart', 'meta_ads') or m.key = w.key))
         order by pg_catalog.array_position(array['meta_account', 'meta_key', 'done', 'late', 'shop', 'meta_ends', 'meta_quiet', 'meta_apart', 'meta_ads', 'week'], w.kind), w.created_at limit greatest(0, v_left))
      )
      select pg_catalog.array_agg(c.key) into v_keys from chosen c;

      -- The other limits of the same tests are said by the one that goes.
      update public.notices s set pushed_at = p_now
      where s.user_id = v_profile.user_id and s.pushed_at is null
        and (s.key = any (v_keys) or (s.kind = 'limit' and s.seen_at is null and s.created_at <= p_now
          and s.test_id in (select o.test_id from public.notices o where o.user_id = s.user_id and o.key = any (v_keys))));

      return query
        select d.endpoint, d.p256dh, d.auth, v_profile.language, v_profile.notify_details, s.kind, t.product_id, s.test_id, s.day, s.n, s.guessed,
          case when v_profile.notify_details then p.name end,
          case when v_profile.notify_details and s.kind = 'limit' then (
            select coalesce(sum(e.main_minor), 0)::bigint from public.ledger_entries e
            where e.user_id = s.user_id and e.product_id = t.product_id and e.type = 'ad_spend' and e.day >= t.started_on
          ) + (
            select coalesce(sum(m.main_minor), 0)::bigint from private.meta_pending(s.user_id) m where m.product_id = t.product_id and m.day >= t.started_on
          ) end,
          case when v_profile.notify_details and s.kind = 'limit' then t.loss_limit end
        from public.notices s
        cross join public.push_devices d
        left join public.product_tests t on t.user_id = s.user_id and t.id = s.test_id
        left join public.products p on p.user_id = t.user_id and p.id = t.product_id
        where s.user_id = v_profile.user_id and s.key = any (v_keys) and d.user_id = v_profile.user_id;
      get diagnostics v_many = row_count;
      v_rows := v_rows + v_many;
    exception when others then
      raise warning 'take_pushes: % for %', sqlstate, v_profile.user_id;
    end;
  end loop;
end;
$$;

revoke execute on function private.meta_says(uuid, timestamptz), private.make_meta_notice(uuid, timestamptz) from public, anon, authenticated;
