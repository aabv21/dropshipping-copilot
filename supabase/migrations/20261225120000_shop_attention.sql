-- What a shop leaves for the person: the products of one parcel, which go together, and the sales that need them.

-- An order of a shop with several products is one order here for each, and most times one parcel. What happened to one happened to those that
-- have been in the same place on the same days. One that left on its own, or that was given back alone, goes on alone.
create or replace function public.set_order_state(p_order_id uuid, p_state text, p_day date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_id uuid;
  v_rest uuid[];
begin
  -- A notice of the shop about the same parcel waits, or each could hold what the other needs.
  perform private.take_turn(v_user);
  select pg_catalog.array_agg(r.id order by r.id) into v_rest
  from public.orders o join public.orders r on r.user_id = o.user_id and r.shop_number = o.shop_number and r.id <> o.id
    and (r.state, r.placed_on, r.shipped_on, r.delivered_on, r.returned_on, r.cancelled_on) is not distinct from (o.state, o.placed_on, o.shipped_on, o.delivered_on, o.returned_on, o.cancelled_on)
  where o.user_id = v_user and o.id = p_order_id;
  perform private.move_order(v_user, p_order_id, p_state, p_day);
  foreach v_id in array coalesce(v_rest, '{}') loop
    perform private.move_order(v_user, v_id, p_state, p_day);
  end loop;
end;
$$;

-- The notice. -------------------------------------------------------------------------------------------------------------------------------

alter table public.profiles add column notify_shop boolean not null default true;
grant update (notify_shop) on public.profiles to authenticated;

alter table public.notices drop constraint notices_kind_check;
-- For the shop, `day` is the one it was told, and `n` how many sales needed the person.
alter table public.notices add constraint notices_kind_check check (kind in ('limit', 'late', 'done', 'week', 'shop'));

-- How many sales of the shop aren't in the accounts because of something that only the person can do: the ones that wait for an answer, and
-- the ones that never came. With `p_after`, only what wasn't so by then.
create function private.shop_needs(p_user uuid, p_now timestamptz, p_after timestamptz default null)
returns integer
language sql
stable
set search_path = ''
as $$
  select (
    select pg_catalog.count(*) from public.shop_orders o
    where o.user_id = p_user and o.waits in ('product', 'same') and o.heard_at <= p_now and (p_after is null or o.heard_at > p_after)
  )::integer + (
    select pg_catalog.count(*) from private.shop_row(p_user, p_now) r
    where r.state = 'missing' and (p_after is null or not exists (
      select from public.shops s join public.shop_orders o on o.user_id = s.user_id and o.heard_at between s.since and p_after - interval '4 hours'
      where s.user_id = p_user and o.number > r.number
    ))
  )::integer;
$$;

-- Once a day at most, and only when there is something new: not again because the person hasn't answered yet.
create function private.make_shop_notice(p_user uuid, p_now timestamptz default now())
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_last timestamptz;
begin
  select private.local_time(p.timezone, p_now)::date into v_today from public.profiles p where p.user_id = p_user and p.notify_shop;
  if not found then
    return;
  end if;
  select max(n.created_at) into v_last from public.notices n where n.user_id = p_user and n.kind = 'shop';
  if private.shop_needs(p_user, p_now, v_last) > 0 then
    insert into public.notices (user_id, key, kind, day, n, created_at)
    values (p_user, 'shop:' || v_today, 'shop', v_today, private.shop_needs(p_user, p_now), p_now)
    on conflict do nothing;
  end if;
end;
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
           or (w.kind = 'shop' and private.shop_needs(w.user_id, p_now) > 0)
         order by pg_catalog.array_position(array['done', 'late', 'shop', 'week'], w.kind), w.created_at limit greatest(0, v_left))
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

revoke execute on function private.shop_needs(uuid, timestamptz, timestamptz), private.make_shop_notice(uuid, timestamptz) from public, anon, authenticated;
