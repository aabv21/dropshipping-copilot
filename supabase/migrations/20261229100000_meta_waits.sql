-- Meta closes a day three hours after midnight, and is read every three hours or so. Until then, a day on which it says nothing yet isn't one that
-- the person forgot: nobody is asked to write it, and it isn't guessed for the limit.

-- As it was, and with 0 the days that Meta hasn't closed yet. The rule of the three hours is the one of `private.settle_meta`, and the one of the
-- two days, after which Meta no longer speaks for anyone, is the one of the notices.
create or replace function private.meta_pending(p_user uuid)
returns table (product_id uuid, day date, main_minor bigint)
language sql
stable
set search_path = ''
as $$
  with book as materialized (select b.* from private.meta_book(p_user) b where b.entry_id is null and b.whose <> 'kept' and b.main > 0),
  said as (
    select p.product_id, p.day, sum(p.minor)::bigint as minor
    from (
      select b.product_id, b.day, case when b.whose = 'both' or b.own = 0 then b.main when b.main * 100 > b.own * 105 then b.main - b.own else 0 end as minor from book b
      union all
      select null, b.day, -least(max(b.loose), sum(b.main)) from book b where b.whose <> 'both' and b.own = 0 and b.loose > 0 group by b.day
    ) p
    group by p.product_id, p.day
    having sum(p.minor) <> 0
  )
  select s.product_id, s.day, s.minor from said s
  union all
  -- Two tests of a product may share a day.
  select distinct t.product_id, w.first + n.n, 0::bigint
  from public.meta_links l
  join public.product_tests t on t.user_id = l.user_id
  cross join lateral (
    select greatest(t.started_on, l.since, private.local_time(l.timezone, l.read_at - interval '3 hours')::date) as first,
      least(t.stopped_on, private.local_time(l.timezone, pg_catalog.now())::date) as last
  ) w
  cross join lateral pg_catalog.generate_series(0, w.last - w.first) as n (n)
  where l.user_id = p_user and l.trouble is distinct from 'key' and l.read_at > pg_catalog.now() - interval '2 days'
    and exists (select from public.meta_ads a where a.user_id = p_user and a.product_id = t.product_id)
    and not exists (select from said s where s.product_id = t.product_id and s.day = w.first + n.n);
$$;

-- As it was, without guessing those days. `testFigures` in _shared/outcome.ts says the same, which an integration test compares.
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
      pg_catalog.count(*) filter (where (d.spent > 0 or d.by_meta) and d.day < p_today and (t.ads_complete_to is null or d.day > t.ads_complete_to)) as days
    from (
      select k.day, sum(k.main_minor) as spent, pg_catalog.bool_or(k.by_meta) as by_meta from (
        select e.day, e.main_minor, false as by_meta from public.ledger_entries e where e.user_id = p_user and e.product_id = t.product_id and e.type = 'ad_spend' and e.day >= t.started_on
        union all
        select m.day, m.main_minor, true from pending m where m.product_id = t.product_id and m.day >= t.started_on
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
