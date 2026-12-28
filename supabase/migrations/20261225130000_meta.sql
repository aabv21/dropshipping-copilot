-- What each ad spends in Meta, read with a key that the person made in their own Meta. It can only read: the function `meta` refuses any
-- other. What that does to the accounts is decided here, in `private.settle_meta`.

create table public.meta_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  has_key boolean not null default false,
  -- The day the key ends. Null is that it doesn't, as far as Meta says.
  key_ends_on date,
  account text check (account ~ '^[0-9]{1,20}$'),
  account_name text check (char_length(account_name) between 1 and 200),
  currency text check (currency in ('COP', 'USD')),
  -- The days of Meta are those of the account.
  timezone text check (char_length(timezone) between 1 and 64),
  -- The first day that was read. Before it, nothing is known.
  since date,
  read_at timestamptz,
  asked_at timestamptz,
  -- The key no longer works, or Meta stopped the account.
  trouble text check (trouble in ('key', 'account')),
  trouble_at timestamptz,
  constraint meta_links_account check (num_nonnulls(account, account_name, currency, timezone, since) in (0, 5)),
  constraint meta_links_trouble check ((trouble is null) = (trouble_at is null))
);

-- What each ad of Meta is here. With no `place`, nobody has said it yet, and what it spent isn't in the accounts.
create table public.meta_ads (
  user_id uuid not null references auth.users (id) on delete cascade,
  meta_ad text not null check (meta_ad ~ '^[0-9]{1,20}$'),
  name text not null check (char_length(name) between 1 and 200),
  -- Of a product, of none in particular, or of something that isn't this business.
  place text check (place in ('product', 'none', 'out')),
  product_id uuid,
  -- Which of the ads that the app wrote.
  ad_number smallint check (ad_number between 1 and 3),
  primary key (user_id, meta_ad),
  foreign key (user_id, product_id) references public.products (user_id, id),
  constraint meta_ads_place check ((place is not distinct from 'product') = (product_id is not null) and (ad_number is null or product_id is not null))
);

create index meta_ads_by_product on public.meta_ads (user_id, product_id);

create table public.meta_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  meta_ad text not null,
  day date not null check (day between date '2000-01-01' and date '2100-01-01'),
  -- In minor units of the account, and in pesos with the official rate of the day. Null when there is no rate. The person may change to an
  -- account in another currency, so each day says its own.
  amount_minor bigint not null check (amount_minor between 0 and 1000000000000),
  currency text not null check (currency in ('COP', 'USD')),
  main_minor bigint check (main_minor between 0 and 1000000000000),
  chats integer not null default 0 check (chats >= 0),
  clicks integer not null default 0 check (clicks >= 0),
  primary key (user_id, meta_ad, day),
  foreign key (user_id, meta_ad) references public.meta_ads (user_id, meta_ad) on delete cascade
);

-- Whose is what the ledger says that a product spent on a day that is over. One written by hand goes first: `person`. With `both`, theirs was of
-- something else; with `kept`, they said that theirs is right, or changed what was here.
create table public.meta_written (
  -- Only so that it has a key: the product may be none, and a key can't be.
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id uuid,
  day date not null,
  whose text not null check (whose in ('meta', 'person', 'both', 'kept')),
  entry_id uuid,
  -- When Meta said it.
  said_at timestamptz,
  constraint meta_written_once unique nulls not distinct (user_id, product_id, day),
  foreign key (user_id, product_id) references public.products (user_id, id),
  foreign key (user_id, entry_id) references public.ledger_entries (user_id, id)
);

create index meta_written_by_entry on public.meta_written (user_id, entry_id);

alter table public.meta_links enable row level security;
alter table public.meta_ads enable row level security;
alter table public.meta_days enable row level security;
alter table public.meta_written enable row level security;
create policy "meta_links_select_own" on public.meta_links for select to authenticated using (user_id = (select auth.uid()));
create policy "meta_ads_select_own" on public.meta_ads for select to authenticated using (user_id = (select auth.uid()));
create policy "meta_days_select_own" on public.meta_days for select to authenticated using (user_id = (select auth.uid()));
create policy "meta_written_select_own" on public.meta_written for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.meta_links, public.meta_ads, public.meta_days, public.meta_written from anon, authenticated;
grant select on public.meta_links, public.meta_ads, public.meta_days, public.meta_written to authenticated;

-- The key, in the vault. It is out of `public`, so it is in no download and no answer.
create table private.meta_keys (
  user_id uuid primary key references public.meta_links (user_id) on delete cascade,
  secret_id uuid not null
);

create function private.forget_meta_key()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from vault.secrets s where s.id = old.secret_id;
  return null;
end;
$$;

create trigger forget_meta_key after delete on private.meta_keys for each row execute function private.forget_meta_key();

-- What it does to the accounts. --------------------------------------------------------------------------------------------------------------

-- What each product spent on each day, by what Meta says of the ads whose place is known. A day with two currencies is in pesos, and with no
-- rate it isn't known.
create function private.meta_sums(p_user uuid)
returns table (product_id uuid, day date, amount bigint, currency text, main bigint)
language sql
stable
set search_path = ''
as $$
  select t.product_id, t.day, case when t.is_one then t.amount else t.main end, case when t.is_one then t.currency else 'COP' end, t.main
  from (
    select a.product_id, d.day, sum(d.amount_minor)::bigint as amount, min(d.currency) as currency, min(d.currency) = max(d.currency) as is_one,
      case when pg_catalog.count(*) = pg_catalog.count(d.main_minor) then sum(d.main_minor)::bigint end as main
    from public.meta_ads a join public.meta_days d on d.user_id = a.user_id and d.meta_ad = a.meta_ad
    where a.user_id = p_user and a.place in ('product', 'none')
    group by a.product_id, d.day
  ) t;
$$;

-- Each product and day that Meta or the accounts speak of: what Meta says, whose the day is, and what the person wrote of it by hand. What they
-- wrote with no product may be of any that has nothing of its own, so it is compared with all of those together, unless they said that it is
-- of something else.
create function private.meta_book(p_user uuid)
returns table (
  product_id uuid, day date, amount bigint, currency text, main bigint, whose text, entry_id uuid, said_at timestamptz,
  -- With the product, and with none.
  own bigint, loose bigint,
  -- Which of the two it is compared with, and with how much of Meta. `asked_of` is the product of the first, and null for the second.
  asked_of uuid, noted bigint, said bigint
)
language sql
stable
set search_path = ''
as $$
  with noted as (
    select e.product_id, e.day, greatest(0, sum(e.main_minor))::bigint as minor
    from public.ledger_entries e
    where e.user_id = p_user and e.type = 'ad_spend'
      and not exists (select from public.meta_written w where w.user_id = p_user and w.day = e.day and w.entry_id in (e.id, e.reverses))
    group by e.product_id, e.day
  ), days as (
    -- With no rate there is no amount.
    select u.product_id, u.day, case when pg_catalog.bool_and(u.amount is not null) then max(u.amount) end as amount, max(u.currency) as currency, max(u.main) as main,
      coalesce(max(u.whose), 'meta') as whose, max(u.entry_id::text)::uuid as entry_id, max(u.said_at) as said_at
    from (
      select s.product_id, s.day, s.amount, s.currency, s.main, null as whose, null::uuid as entry_id, null::timestamptz as said_at from private.meta_sums(p_user) s
      union all
      select w.product_id, w.day, 0, null, null, w.whose, w.entry_id, w.said_at from public.meta_written w where w.user_id = p_user
    ) u
    group by u.product_id, u.day
  ), sides as (
    select d.*, coalesce(o.minor, 0) as own,
      case when pg_catalog.bool_or(d.whose = 'both' and coalesce(o.minor, 0) = 0) over (partition by d.day) then 0 else coalesce(n.minor, 0) end as loose
    from days d
    join public.meta_links l on l.user_id = p_user and l.since <= d.day
    left join noted o on o.product_id = d.product_id and o.day = d.day
    left join noted n on n.product_id is null and n.day = d.day
  )
  select s.product_id, s.day, s.amount, s.currency, s.main, s.whose, s.entry_id, s.said_at, s.own, s.loose,
    case when s.own > 0 or s.loose = 0 then s.product_id end,
    case when s.own > 0 then s.own else s.loose end,
    case when s.own > 0 or s.loose = 0 then s.main else (sum(s.main) filter (where s.own = 0 and s.whose in ('meta', 'person')) over (partition by s.day))::bigint end
  from sides s;
$$;

-- What was spent and isn't in the ledger: today, which isn't over, and what Meta says of more on the days that wait for an answer. A limit can't
-- wait for it, so a test counts at least what Meta says, whatever they wrote, until they say that theirs is right. What they wrote with no product
-- may be that same money, and is taken off once from what has none: the whole is never counted twice. With the connection closed there is nothing.
create function private.meta_pending(p_user uuid)
returns table (product_id uuid, day date, main_minor bigint)
language sql
stable
set search_path = ''
as $$
  with book as materialized (select b.* from private.meta_book(p_user) b where b.entry_id is null and b.whose <> 'kept' and b.main > 0)
  select p.product_id, p.day, sum(p.minor)::bigint
  from (
    select b.product_id, b.day, case when b.whose = 'both' or b.own = 0 then b.main when b.main * 100 > b.own * 105 then b.main - b.own else 0 end as minor from book b
    union all
    select null, b.day, -least(max(b.loose), sum(b.main)) from book b where b.whose <> 'both' and b.own = 0 and b.loose > 0 group by b.day
  ) p
  group by p.product_id, p.day
  having sum(p.minor) <> 0;
$$;

create function public.meta_pending()
returns table (product_id uuid, day date, main_minor bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select p.product_id, p.day, p.main_minor from private.meta_pending(private.require_user()) p order by p.day, p.product_id;
$$;

-- The days when Meta says more than the person wrote, and not by a trifle. With no product, theirs is compared with that of several.
create function private.meta_apart(p_user uuid)
returns table (product_id uuid, day date, meta_minor bigint, noted_minor bigint)
language sql
stable
set search_path = ''
as $$
  select b.asked_of, b.day, sum(b.main)::bigint, max(b.noted)
  from private.meta_book(p_user) b
  where b.whose = 'person' and b.main > 0
  group by b.asked_of, b.day
  having sum(b.main) * 100 > max(b.noted) * 105;
$$;

create function public.meta_apart()
returns table (product_id uuid, day date, meta_minor bigint, noted_minor bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select a.product_id, a.day, a.meta_minor, a.noted_minor from private.meta_apart(private.require_user()) a order by a.product_id, a.day;
$$;

-- Leaves the accounts saying what Meta says, after a reading or an answer: the days that are over in the ledger, once each; what each ad took;
-- and up to which day nothing is missing. The row of the link is held, so two at once wait for each other.
create function private.settle_meta(p_user uuid, p_is_answer boolean default false)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_link public.meta_links;
  v_today date;
  -- The last day that is over. Meta goes on counting for a while after midnight.
  v_closed date;
  v_day record;
  v_entry public.ledger_entries;
  v_id uuid;
begin
  select l.* into v_link from public.meta_links l where l.user_id = p_user for update;
  if v_link.read_at is null then
    return;
  end if;
  v_today := private.local_time(v_link.timezone, v_link.read_at)::date;
  v_closed := private.local_time(v_link.timezone, v_link.read_at - interval '3 hours')::date - 1;

  -- Whose each day is gets decided once, before it is said below that they are complete: later nobody could tell who had said it.
  insert into public.meta_written (user_id, product_id, day, whose)
  select p_user, t.product_id, t.first + n.n, case when t.first + n.n <= t.ads_complete_to then 'person' else 'meta' end
  from (
    select p.product_id, p.ads_complete_to, greatest(p.started_on, v_link.since) as first, least(p.stopped_on, v_closed) as last
    from public.product_tests p
    where p.user_id = p_user and exists (select from public.meta_ads a where a.user_id = p_user and a.product_id = p.product_id)
  ) t
  cross join lateral pg_catalog.generate_series(0, t.last - t.first) as n (n)
  on conflict do nothing;

  for v_day in
    select b.*
    from private.meta_book(p_user) b
    left join public.ledger_entries e on e.user_id = p_user and e.id = b.entry_id
    where b.day <= v_closed and b.amount is not null and b.whose in ('meta', 'both')
      and (b.amount <> coalesce(e.amount_minor, 0) or b.currency <> e.currency or (b.entry_id is not null and b.whose = 'meta' and b.noted > 0))
    order by b.day, b.product_id
  loop
    v_entry := null;
    if v_day.entry_id is not null then
      select e.* into v_entry from public.ledger_entries e where e.user_id = p_user and e.id = v_day.entry_id;
      -- The person took it away, or put another in its place.
      if exists (select from public.ledger_entries r where r.user_id = p_user and r.reverses = v_day.entry_id) then
        update public.meta_written w set whose = 'kept' where w.user_id = p_user and w.entry_id = v_day.entry_id;
        continue;
      end if;
    end if;
    if v_day.whose = 'meta' and v_day.noted > 0 then
      -- Theirs was there first, or is the same money written again when Meta's was already here: theirs stays.
      if v_day.entry_id is null or v_day.noted * 105 >= v_day.said * 100 then
        if v_day.entry_id is not null then
          perform private.reverse_entry(v_entry);
        end if;
        insert into public.meta_written (user_id, product_id, day, whose) values (p_user, v_day.product_id, v_day.day, 'person')
        on conflict on constraint meta_written_once do update set whose = 'person', entry_id = null;
        continue;
      end if;
      -- Much less than what was already here is something else, like an ad in another place.
      update public.meta_written w set whose = 'both' where w.user_id = p_user and w.entry_id = v_day.entry_id;
      v_day.whose := 'both';
      continue when v_day.amount = v_entry.amount_minor and v_day.currency = v_entry.currency;
    end if;
    -- Each change is two more lines, and Meta makes many small ones during the first days.
    continue when v_day.entry_id is not null and not p_is_answer and v_day.said_at > v_link.read_at - interval '20 hours';

    begin
      if v_day.entry_id is not null then
        perform private.reverse_entry(v_entry);
      end if;
      v_id := case when v_day.amount > 0 then pg_catalog.gen_random_uuid() end;
      if v_id is not null then
        perform private.write_entry(p_user, v_id, 'ad_spend', v_day.day, v_day.amount, v_day.currency, null, v_day.product_id, null, 'Meta', v_day.entry_id);
      end if;
      insert into public.meta_written (user_id, product_id, day, whose, entry_id, said_at)
      values (p_user, v_day.product_id, v_day.day, v_day.whose, v_id, v_link.read_at)
      on conflict on constraint meta_written_once do update set entry_id = excluded.entry_id, said_at = excluded.said_at;
    exception when raise_exception then
      -- There is no rate for that day, which `write_entry` says. All of it is undone, and the next reading tries again.
      if sqlerrm <> 'no_rate' then
        raise;
      end if;
    end;
  end loop;

  -- What each ad took since its test began. One that isn't in Meta spent nothing there, if every ad says which one it is. What the person wrote of
  -- it stays: it may be out somewhere else.
  update public.ads x set spent_minor = r.spent, contacts = r.contacts, counted_on = r.last
  from (
    select t.id, n.number, t.last, t.is_sure, pg_catalog.count(a.meta_ad) as many,
      coalesce(sum(d.main_minor), 0)::bigint as spent, coalesce(sum(case c.channel when 'shop' then d.clicks else d.chats end), 0)::integer as contacts
    from (
      select p.id, p.product_id, p.started_on as first, least(v_today, p.stopped_on) as last,
        -- A day shared by two tests is of the one that began.
        (select min(o.started_on) - 1 from public.product_tests o where o.user_id = p_user and o.product_id = p.product_id and o.started_on > p.started_on) as before_next,
        not exists (
          select from public.meta_ads w join public.meta_days g on g.user_id = w.user_id and g.meta_ad = w.meta_ad and g.amount_minor > 0
          where w.user_id = p_user and (w.place is null or (w.product_id = p.product_id and w.ad_number is null)) and g.day >= p.started_on
        ) as is_sure
      from public.product_tests p where p.user_id = p_user and p.started_on between v_link.since and v_today
    ) t
    join public.campaigns c on c.user_id = p_user and c.id = t.id
    join public.ads n on n.user_id = p_user and n.campaign_id = c.id and n.used
    left join public.meta_ads a on a.user_id = p_user and a.product_id = t.product_id and a.ad_number = n.number
    left join public.meta_days d on d.user_id = p_user and d.meta_ad = a.meta_ad and d.day between t.first and least(t.last, t.before_next)
    where exists (select from public.meta_ads k where k.user_id = p_user and k.product_id = t.product_id and k.ad_number is not null)
    group by t.id, n.number, t.last, t.is_sure
    -- With a day in dollars and no rate, the total isn't known.
    having pg_catalog.count(d.day) = pg_catalog.count(d.main_minor)
  ) r
  where x.user_id = p_user and x.campaign_id = r.id and x.number = r.number and (r.many > 0 or (r.is_sure and coalesce(x.spent_minor, 0) = 0 and coalesce(x.contacts, 0) = 0))
    and (x.spent_minor, x.contacts, x.counted_on) is distinct from (r.spent, r.contacts, r.last);

  -- A day with nothing had no ads, as long as no ad is waiting that spent something in the test by then.
  update public.product_tests t set ads_complete_to = r.last
  from (
    select p.id, least(v_closed, p.stopped_on, (
      select min(d.day) - 1
      from public.meta_ads a join public.meta_days d on d.user_id = a.user_id and d.meta_ad = a.meta_ad and d.amount_minor > 0
      where a.user_id = p_user and a.place is null and d.day >= greatest(p.started_on, v_link.since)
    )) as last
    from public.product_tests p
    where p.user_id = p_user and v_link.since <= greatest(p.started_on, p.ads_complete_to + 1)
      and exists (select from public.meta_ads a where a.user_id = p_user and a.product_id = p.product_id)
  ) r
  where t.user_id = p_user and t.id = r.id and r.last >= t.started_on and (t.ads_complete_to is null or r.last > t.ads_complete_to);
end;
$$;

-- For the person. ---------------------------------------------------------------------------------------------------------------------------

-- What was written stays, and so does what the person said of each ad, in case they come back.
create function public.close_meta()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.meta_links l where l.user_id = private.require_user();
$$;

-- What some ads of Meta are here. It can be said again: their days move with them.
create function public.place_meta_ads(p_ads text[], p_place text, p_product uuid default null, p_number integer default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  -- A reading that is under way ends first.
  perform from public.meta_links l where l.user_id = v_user for update;
  -- What it took from the ad that it seemed to be isn't known until it is added up again.
  update public.ads x set spent_minor = null, contacts = null, counted_on = null
  from public.meta_ads a join public.campaigns c on c.user_id = a.user_id and c.product_id = a.product_id
  where a.user_id = v_user and a.meta_ad = any (p_ads) and x.user_id = v_user and x.campaign_id = c.id and x.number = a.ad_number
    and exists (select from public.meta_links l join public.product_tests t on t.user_id = l.user_id and t.started_on >= l.since where l.user_id = v_user and t.id = c.id);
  update public.meta_ads a set place = p_place, product_id = p_product, ad_number = p_number where a.user_id = v_user and a.meta_ad = any (p_ads) and p_place is not null;
  perform private.settle_meta(v_user, true);
end;
$$;

-- What to do with the days when Meta says more than the person wrote: `meta` puts Meta's in place of theirs, `both` adds it, and `kept` leaves theirs.
-- With no product it answers for what they wrote with none, and for all the products that it was compared with.
create function public.tell_meta_days(p_product uuid, p_days date[], p_answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_days date[];
  v_entry public.ledger_entries;
begin
  if p_answer is null or p_answer not in ('meta', 'both', 'kept') then
    raise exception 'bad_answer' using errcode = 'P0001';
  end if;
  perform from public.meta_links l where l.user_id = v_user for update;
  -- Only those that are still asked: another device may have answered.
  with told as (
    -- Of what they wrote with no product nothing was said, if they were asked about the one with it.
    update public.meta_written w set whose = case when p_answer = 'meta' and p_product is not null and b.loose > 0 then 'both' else p_answer end
    from private.meta_book(v_user) b
    where b.whose = 'person' and b.asked_of is not distinct from p_product and b.day = any (p_days)
      and w.user_id = v_user and w.product_id is not distinct from b.product_id and w.day = b.day
    returning w.day
  )
  select pg_catalog.array_agg(distinct o.day) into v_days from told o;
  if p_answer = 'meta' then
    for v_entry in
      select e.* from public.ledger_entries e
      where e.user_id = v_user and e.type = 'ad_spend' and e.product_id is not distinct from p_product and e.day = any (v_days) and e.reverses is null
        and not exists (select from public.ledger_entries r where r.user_id = v_user and r.reverses = e.id)
      for update
    loop
      perform private.reverse_entry(v_entry);
    end loop;
  end if;
  perform private.settle_meta(v_user, true);
end;
$$;

-- Only for the function that reads. ---------------------------------------------------------------------------------------------------------

-- Whether Meta may be asked now. A key can be tried once a second, and the numbers brought every fifteen minutes: Meta doesn't have newer ones.
create function public.meta_turn(p_user uuid, p_what text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_premium(p_user) then
    return 'premium';
  end if;
  if p_what = 'key' then
    insert into public.meta_links (user_id) values (p_user) on conflict (user_id) do nothing;
  end if;
  update public.meta_links l set asked_at = pg_catalog.clock_timestamp()
  where l.user_id = p_user and case p_what
    when 'key' then l.asked_at is null or l.asked_at <= pg_catalog.clock_timestamp() - interval '1 second'
    else l.account is not null and (l.read_at is null or l.read_at <= pg_catalog.clock_timestamp() - interval '15 minutes') and (l.asked_at is null or l.asked_at <= pg_catalog.clock_timestamp() - interval '1 minute')
  end;
  return case when found then 'ok' else 'wait' end;
end;
$$;

create function public.save_meta_key(p_user uuid, p_key text, p_ends_on date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret uuid;
begin
  if not public.has_premium(p_user) then
    raise exception 'premium_only' using errcode = 'P0001';
  end if;
  if p_key is null or p_key !~ '^[!-~]+$' or char_length(p_key) not between 20 and 500 then
    raise exception 'bad_key' using errcode = 'P0001';
  end if;
  insert into public.meta_links as l (user_id, has_key, key_ends_on) values (p_user, true, p_ends_on)
  on conflict (user_id) do update set has_key = true, key_ends_on = excluded.key_ends_on, trouble = null, trouble_at = null;
  select k.secret_id into v_secret from private.meta_keys k where k.user_id = p_user for update;
  if found then
    perform vault.update_secret(v_secret, p_key);
  else
    insert into private.meta_keys (user_id, secret_id) values (p_user, vault.create_secret(p_key, null, 'meta'));
  end if;
end;
$$;

-- The first reading goes back to the first test that is open or has just ended, or to the start of the month. What is older is in the accounts
-- already, or in the file of Meta.
create function public.choose_meta(p_user uuid, p_account text, p_name text, p_currency text, p_timezone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := private.local_time(p_timezone, pg_catalog.now())::date;
begin
  update public.meta_links l set
    account = p_account, account_name = p_name, currency = p_currency, timezone = p_timezone,
    since = case when l.account = p_account then l.since else greatest(v_today - 90, least(
      pg_catalog.date_trunc('month', v_today)::date,
      (select min(t.started_on) from public.product_tests t where t.user_id = p_user and (t.stopped_on is null or t.stopped_on > v_today - 30))
    )) end,
    read_at = case when l.account = p_account then l.read_at end
  where l.user_id = p_user and l.has_key;
end;
$$;

-- With which key to ask, and from which day to which: at least the 28 that Meta may still change, and all since the last reading.
create function public.meta_key(p_user uuid)
returns table (key text, account text, currency text, from_day date, until_day date)
language sql
stable
security definer
set search_path = ''
as $$
  select v.decrypted_secret, l.account, l.currency, case when l.read_at is null then l.since else greatest(l.since, least(t.today - 28, private.local_time(l.timezone, l.read_at)::date)) end, t.today
  from public.meta_links l
  join private.meta_keys k on k.user_id = l.user_id
  join vault.decrypted_secrets v on v.id = k.secret_id
  cross join lateral (select case when l.account is not null then private.local_time(l.timezone, pg_catalog.now())::date end as today) t
  where l.user_id = p_user and public.has_premium(p_user);
$$;

-- One reading: [{id, name, days: [{day, amount, chats, clicks}]}]. `p_at` is when Meta was asked, so one that comes late changes nothing. What
-- it doesn't say of a day that was known stays: Meta leaves out ads that were deleted long ago.
create function public.take_meta(p_user uuid, p_account text, p_at timestamptz, p_trouble boolean, p_ads jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.meta_links;
begin
  select l.* into v_link from public.meta_links l where l.user_id = p_user for update;
  if not found or v_link.account is distinct from p_account or v_link.read_at >= p_at then
    return;
  end if;

  insert into public.meta_ads as a (user_id, meta_ad, name, place, product_id, ad_number)
  select p_user, r.id, r.name, case when k.product_id is not null then 'product' end, k.product_id, k.number
  from pg_catalog.jsonb_to_recordset(p_ads) as r (id text, name text)
  left join lateral (
    -- By the name that the app gives to its ads (`adName` in _shared/campaign/guide.ts).
    select c.product_id, n.number
    from public.campaigns c
    join public.products p on p.user_id = c.user_id and p.id = c.product_id
    join public.ads n on n.user_id = c.user_id and n.campaign_id = c.id and n.used
    where c.user_id = p_user
      and pg_catalog.lower(pg_catalog.regexp_replace(pg_catalog.btrim(p.name), '\s+', ' ', 'g')) || ', anuncio ' || n.number = pg_catalog.lower(pg_catalog.regexp_replace(pg_catalog.btrim(r.name), '\s+', ' ', 'g'))
    order by c.created_at desc, c.id limit 1
  ) k on true
  on conflict (user_id, meta_ad) do update set
    name = excluded.name, place = coalesce(a.place, excluded.place),
    product_id = case when a.place is null then excluded.product_id else a.product_id end,
    ad_number = case when a.place is null then excluded.ad_number else a.ad_number end;

  insert into public.meta_days as m (user_id, meta_ad, day, amount_minor, currency, main_minor, chats, clicks)
  select p_user, r.id, d.day, d.amount, v_link.currency, case v_link.currency when 'COP' then d.amount else (
    -- The same rate as `private.write_entry`.
    select pg_catalog.round(d.amount * x.rate / 100) from public.exchange_rates x
    where x.base = 'USD' and x.quote = 'COP' and x.day between d.day - 5 and d.day order by x.day desc limit 1
  ) end, d.chats, d.clicks
  from pg_catalog.jsonb_to_recordset(p_ads) as r (id text, days jsonb)
  cross join lateral pg_catalog.jsonb_to_recordset(r.days) as d (day date, amount bigint, chats integer, clicks integer)
  on conflict (user_id, meta_ad, day) do update set
    amount_minor = excluded.amount_minor, currency = excluded.currency, main_minor = excluded.main_minor, chats = excluded.chats, clicks = excluded.clicks;

  update public.meta_links l set
    read_at = p_at, trouble = case when p_trouble then 'account' end,
    trouble_at = case when p_trouble then coalesce(case when l.trouble = 'account' then l.trouble_at end, p_at) end
  where l.user_id = p_user;
  perform private.settle_meta(p_user);
end;
$$;

create function public.stop_meta(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.meta_links l set trouble = 'key', trouble_at = pg_catalog.now() where l.user_id = p_user and l.trouble is distinct from 'key';
$$;

-- Whose numbers are due, about every three hours. They are marked as asked, so two calls never read the same.
create function public.due_meta(p_most integer)
returns setof uuid
language sql
security definer
set search_path = ''
as $$
  update public.meta_links l set asked_at = pg_catalog.now()
  where l.user_id in (
    select d.user_id from public.meta_links d
    where d.account is not null and d.has_key and d.trouble is distinct from 'key' and public.has_premium(d.user_id)
      and (d.asked_at is null or d.asked_at <= pg_catalog.now() - interval '3 hours')
    order by d.asked_at nulls first limit least(p_most, 50) for update skip locked
  )
  returning l.user_id;
$$;

-- Calls the function when somebody is due. Until the owner says where it is, nothing happens.
create function private.read_meta()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_status integer;
begin
  select max(s.decrypted_secret) filter (where s.name = 'meta_url'), max(s.decrypted_secret) filter (where s.name = 'meta_secret')
  into v_url, v_secret from vault.decrypted_secrets s where s.name in ('meta_url', 'meta_secret');
  if v_url is null or v_secret is null or not exists (select from public.meta_links l where l.account is not null and l.trouble is distinct from 'key' and (l.asked_at is null or l.asked_at <= pg_catalog.now() - interval '3 hours')) then
    return;
  end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '60000');
  select r.status into v_status from extensions.http((
    'POST', v_url, array[extensions.http_header('x-meta-secret', v_secret)], 'application/json', '{}'
  )::extensions.http_request) r;
  -- Shows as failed in cron.job_run_details, with no secret in it.
  if v_status <> 200 then
    raise exception 'the function that reads Meta answered %', v_status;
  end if;
end;
$$;

revoke execute on function private.read_meta(), private.forget_meta_key(), private.meta_sums(uuid), private.meta_book(uuid), private.meta_pending(uuid), private.meta_apart(uuid), private.settle_meta(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.meta_pending(), public.meta_apart(), public.close_meta(), public.place_meta_ads(text[], text, uuid, integer), public.tell_meta_days(uuid, date[], text) from public, anon;
grant execute on function public.meta_pending(), public.meta_apart(), public.close_meta(), public.place_meta_ads(text[], text, uuid, integer), public.tell_meta_days(uuid, date[], text) to authenticated;
revoke execute on function public.meta_turn(uuid, text), public.save_meta_key(uuid, text, date), public.choose_meta(uuid, text, text, text, text), public.meta_key(uuid), public.take_meta(uuid, text, timestamptz, boolean, jsonb), public.stop_meta(uuid), public.due_meta(integer) from public, anon, authenticated;
grant execute on function public.meta_turn(uuid, text), public.save_meta_key(uuid, text, date), public.choose_meta(uuid, text, text, text, text), public.meta_key(uuid), public.take_meta(uuid, text, timestamptz, boolean, jsonb), public.stop_meta(uuid), public.due_meta(integer) to service_role;

-- Ten people each time, so about 180 are read every three hours.
select cron.schedule('meta', '*/10 * * * *', 'select private.read_meta()');
