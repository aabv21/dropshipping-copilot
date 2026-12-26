-- The shop of a person, which tells each sale as it happens. The person makes the notices by hand in their own Shopify, and the function
-- `shopify` checks who signs each one. The app has no way into the shop.

create table public.shops (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- Where Shopify writes to. Nobody can guess it, and it isn't enough to get a sale in: each notice is signed too.
  address text not null unique default pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '') check (address ~ '^[0-9a-f]{32}$'),
  domain text check (char_length(domain) between 1 and 255),
  -- Since when the numbers of its orders are watched.
  since timestamptz not null default now(),
  -- When each notice came for the first time.
  created_told_at timestamptz,
  updated_told_at timestamptz,
  last_at timestamptz,
  -- One that came signed with another key, after the last good one.
  refused_at timestamptz,
  has_key boolean not null default false,
  -- Numbers with no sale: tests, and what the person said.
  not_sales integer[] not null default '{}' check (pg_catalog.cardinality(not_sales) <= 500)
);

-- What each product of the shop is here. With no product, nobody has said it yet.
create table public.shop_products (
  user_id uuid not null references auth.users (id) on delete cascade,
  shop_product text not null check (char_length(shop_product) between 1 and 120),
  title text not null check (char_length(title) between 1 and 120),
  product_id uuid,
  primary key (user_id, shop_product),
  foreign key (user_id, product_id) references public.products (user_id, id)
);

create index shop_products_by_product on public.shop_products (user_id, product_id);

-- What the shop said last of each order, and nothing about who bought it.
create table public.shop_orders (
  user_id uuid not null references auth.users (id) on delete cascade,
  shop_order text not null check (char_length(shop_order) between 1 and 20),
  -- Its place in the row of orders. `name` is what the person sees in the shop, and the `shop_number` of the order here.
  number integer not null check (number > 0),
  name text not null check (char_length(name) between 1 and 30),
  day date not null,
  -- When it changed, by the clock of Shopify. Notices come in any order.
  updated_at timestamptz not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  state text not null check (state in ('placed', 'shipped', 'delivered', 'returned', 'cancelled')),
  state_day date not null,
  -- [{product, title, units, amount}]
  lines jsonb not null check (pg_catalog.jsonb_typeof(lines) = 'array' and pg_catalog.jsonb_array_length(lines) <= 500),
  -- What it needs from the person before it is in the accounts: which product it is, whether it is one that they wrote, or pesos.
  waits text check (waits in ('product', 'same', 'currency')),
  like_order uuid,
  -- It was made with the shop already connected, so the ones after it have to come too.
  is_new boolean not null default false,
  heard_at timestamptz not null default now(),
  primary key (user_id, shop_order),
  foreign key (user_id, like_order) references public.orders (user_id, id) on delete set null (like_order)
);

create index shop_orders_by_number on public.shop_orders (user_id, number);
create index shop_orders_by_time on public.shop_orders (user_id, heard_at);
create index shop_orders_by_like on public.shop_orders (user_id, like_order);

alter table public.shops enable row level security;
alter table public.shop_products enable row level security;
alter table public.shop_orders enable row level security;
create policy "shops_select_own" on public.shops for select to authenticated using (user_id = (select auth.uid()));
create policy "shop_products_select_own" on public.shop_products for select to authenticated using (user_id = (select auth.uid()));
create policy "shop_orders_select_own" on public.shop_orders for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.shops, public.shop_products, public.shop_orders from anon, authenticated;
grant select on public.shops, public.shop_products, public.shop_orders to authenticated;

-- The key with which the shop signs, in the vault. It is out of `public`, so it is in no download and no answer.
create table private.shop_keys (
  user_id uuid primary key references public.shops (user_id) on delete cascade,
  secret_id uuid not null
);

create function private.forget_shop_key()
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

create trigger forget_shop_key after delete on private.shop_keys for each row execute function private.forget_shop_key();

-- Two notices at once, or a notice and an answer, wait for each other. It is the same turn that `private.bring_sale` takes.
create function private.take_turn(p_user uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('orders ' || p_user::text, 0));
$$;

-- How far a sale written by hand is from one of the shop: 0 is the same, and none that it is another one. It may be one of its products or all
-- of it. The day may be another, because many write them the next morning, and so may the price, without the shipping that the customer pays.
-- Not both: that is just another sale.
create function private.far_from(p_sale public.shop_orders, p_hand public.orders)
returns integer
language sql
stable
set search_path = ''
as $$
  select case
    when p_hand.amount_minor in (r.amount, r.total) and abs(p_hand.placed_on - p_sale.day) <= 2 then abs(p_hand.placed_on - p_sale.day)
    when p_hand.placed_on = p_sale.day then 3
  end
  from (
    select sum(l.amount) filter (where p.product_id = p_hand.product_id) as amount, sum(l.amount) as total
    from pg_catalog.jsonb_to_recordset(p_sale.lines) as l (product text, amount bigint)
    join public.shop_products p on p.user_id = p_sale.user_id and p.shop_product = l.product
  ) r
  where r.amount is not null;
$$;

-- Puts an order of the shop in the accounts, or says what it waits for. The whole order waits, because its total is shared among all its products.
create function private.settle_shop_order(p_user uuid, p_shop_order text, p_is_other boolean default false)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_order public.shop_orders;
  v_line record;
  v_known uuid[];
  v_is_in boolean;
  v_product uuid;
  v_parts jsonb := '[]'::jsonb;
  v_waits text;
  v_like uuid;
begin
  select o.* into v_order from public.shop_orders o where o.user_id = p_user and o.shop_order = p_shop_order for update;
  -- One that is in the accounts already: this shop told it before, or a file brought it, near the same day (see private.bring_sale).
  select pg_catalog.array_agg(coalesce(o.told_product, o.product_id)), coalesce(pg_catalog.bool_or(o.told_order is not null), false) into v_known, v_is_in
  from public.orders o
  where o.user_id = p_user and o.shop_number = v_order.name and pg_catalog.abs(o.placed_on - v_order.day) <= 30 and (o.told_order is null or o.told_order = p_shop_order);

  if v_order.currency <> 'COP' then
    v_waits := 'currency';
  else
    for v_line in select r.* from pg_catalog.jsonb_to_recordset(v_order.lines) as r (product text, title text, units integer, amount bigint) loop
      insert into public.shop_products as s (user_id, shop_product, title, product_id)
      values (p_user, v_line.product, v_line.title, coalesce(
        -- Only the same name. A sale on the wrong product spoils its test, and nobody notices.
        (select p.id from public.products p where p.user_id = p_user and pg_catalog.lower(p.name) = pg_catalog.lower(v_line.title)),
        -- With one product in the order and one in the accounts, the person already said it when they brought the file. Not if it was the shop
        -- that told it: then the order has another product now.
        case when not v_is_in and pg_catalog.jsonb_array_length(v_order.lines) = 1 and pg_catalog.cardinality(v_known) = 1 then v_known[1] end
      ))
      on conflict (user_id, shop_product) do update set title = excluded.title, product_id = coalesce(s.product_id, excluded.product_id)
      returning s.product_id into v_product;
      if v_product is null then
        v_waits := 'product';
      else
        v_parts := v_parts || pg_catalog.jsonb_build_object('id', pg_catalog.md5(p_shop_order || ' ' || v_line.product)::uuid, 'product', v_product, 'units', v_line.units, 'amount', v_line.amount);
      end if;
    end loop;

    if v_waits is null and v_known is null and not p_is_other and v_order.state <> 'cancelled' then
      -- Each one written by hand can be only one sale: the one that is most alike, whichever came first.
      select o.id into v_like
      from public.orders o
      cross join lateral (select private.far_from(v_order, o) as far) f
      where o.user_id = p_user and o.shop_number is null and o.placed_on between v_order.day - 2 and v_order.day + 2 and f.far is not null
        and not exists (
          select from public.shop_orders s
          where s.user_id = p_user and s.like_order = o.id and s.shop_order <> p_shop_order and private.far_from(s, o) <= f.far
        )
      order by f.far, o.created_at, o.id limit 1;
      v_waits := case when v_like is not null then 'same' end;
    end if;

    -- One that is in already doesn't wait whole: a product was added to it, and what is known of the rest goes on.
    if v_waits is null or (v_waits = 'product' and v_is_in) then
      perform private.bring_sale(p_user, 'live', v_order.name, v_order.day, v_order.state, v_order.state_day, v_parts, null, p_shop_order);
    end if;
    if v_waits = 'product' and v_order.state = 'cancelled' and (v_known is null or v_is_in) then
      -- There is nothing to add, so there is nothing to ask.
      v_waits := null;
    end if;
  end if;

  update public.shop_orders o set waits = v_waits, like_order = v_like where o.user_id = p_user and o.shop_order = p_shop_order;
  -- The one that was going to be asked about it looks again, and enters if there is no other. It ends, because each time it is closer.
  perform private.settle_shop_order(p_user, s.shop_order) from public.shop_orders s where s.user_id = p_user and s.like_order = v_like and s.shop_order <> p_shop_order;
end;
$$;

-- What waited may be answered by something else: a file that brought it, or the answer about another order.
create function private.settle_waiting(p_user uuid, p_shop_product text default null)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_id text;
  v_before integer;
  v_after integer;
begin
  select pg_catalog.count(*) into v_before from public.shop_orders o where o.user_id = p_user and o.waits in ('product', 'same');
  for v_id in
    select o.shop_order from public.shop_orders o
    where o.user_id = p_user and o.waits in ('product', 'same')
      and (p_shop_product is null or o.lines @> pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('product', p_shop_product)))
    order by o.number
  loop
    perform private.settle_shop_order(p_user, v_id);
  end loop;
  select pg_catalog.count(*) into v_after from public.shop_orders o where o.user_id = p_user and o.waits in ('product', 'same');
  return v_before - v_after;
end;
$$;

-- For the person. ---------------------------------------------------------------------------------------------------------------------------

create function public.open_shop()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  if not public.has_premium(v_user) then
    raise exception 'premium_only' using errcode = 'P0001';
  end if;
  insert into public.shops (user_id) values (v_user) on conflict (user_id) do nothing;
  return (select s.address from public.shops s where s.user_id = v_user);
end;
$$;

create function public.save_shop_key(p_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_key text := pg_catalog.btrim(p_key, E' \t\r\n');
  v_secret uuid;
begin
  if v_key is null or v_key !~ '^[!-~]{8,200}$' then
    raise exception 'bad_key' using errcode = 'P0001';
  end if;
  update public.shops s set has_key = true, refused_at = null where s.user_id = v_user;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  select k.secret_id into v_secret from private.shop_keys k where k.user_id = v_user for update;
  if not found then
    insert into private.shop_keys (user_id, secret_id) values (v_user, vault.create_secret(v_key, null, 'shop'));
  elsif v_key <> (select d.decrypted_secret from vault.decrypted_secrets d where d.id = v_secret) then
    perform vault.update_secret(v_secret, v_key);
    -- Nothing has come with this one yet.
    update public.shops s set created_told_at = null, updated_told_at = null where s.user_id = v_user;
  end if;
end;
$$;

-- The sales stay, and so does what the person said of each product, in case they come back.
create function public.close_shop()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.shops s where s.user_id = private.require_user();
$$;

-- Which product of theirs is one of the shop. Answers how many orders it lets in.
create function public.tell_product(p_shop_product text, p_product uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  perform private.take_turn(v_user);
  update public.shop_products s set product_id = p_product where s.user_id = v_user and s.shop_product = p_shop_product and p_product is not null;
  return case when found then private.settle_waiting(v_user, p_shop_product) else 0 end;
end;
$$;

-- Whether an order of the shop is the one that the person had written by hand. If it is, that one stays, with its costs and its note.
create function public.tell_same(p_shop_order text, p_is_same boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_order public.shop_orders;
begin
  perform private.take_turn(v_user);
  select o.* into v_order from public.shop_orders o where o.user_id = v_user and o.shop_order = p_shop_order and o.waits = 'same';
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if p_is_same then
    update public.orders o set shop_number = v_order.name, told_minor = o.amount_minor where o.user_id = v_user and o.id = v_order.like_order and o.shop_number is null;
  end if;
  perform private.settle_shop_order(v_user, p_shop_order, not p_is_same);
end;
$$;

-- Numbers that weren't sales. The oldest answers go when there are more than 500.
create function private.keep_not_sales(p_old integer[], p_new integer[])
returns integer[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(pg_catalog.array_agg(k.n order by k.n), '{}')
  from (select distinct a.n from pg_catalog.unnest(p_old || p_new) as a (n) where a.n > 0 order by a.n desc limit 500) k;
$$;

create function public.not_sales(p_numbers integer[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.shops s set not_sales = private.keep_not_sales(s.not_sales, p_numbers) where s.user_id = private.require_user();
$$;

-- Shopify numbers the orders one after another, so a hole is a sale that never came. It is the only sign: it doesn't tell when it stops
-- sending. Of each number, from the first order made with the shop connected, says if it is `here`, if it was `no_sale`, or if it is `missing`.
-- Shopify tries again for four hours, so until then it may come `soon`.
create function private.shop_row(p_user uuid, p_now timestamptz default now())
returns table (number integer, name text, state text)
language sql
stable
set search_path = ''
as $$
  with heard as (
    select o.number, o.name, o.is_new, o.heard_at, s.not_sales, s.since
    from public.shops s join public.shop_orders o on o.user_id = s.user_id and o.heard_at >= s.since and o.heard_at <= p_now
    where s.user_id = p_user
  ), ends as (
    select min(h.number) filter (where h.is_new) as low, max(h.number) as high, max(h.number) filter (where h.heard_at <= p_now - interval '4 hours') as due from heard h
  ), last as (
    select h.* from heard h order by h.number desc limit 1
  )
  select n.number, coalesce(h.name, w.name), case
    when h.number is not null then 'here'
    -- Brought with a file, which only has the name. One from before belongs to another shop, which had the same number.
    when exists (select from public.orders o where o.user_id = p_user and o.shop_number = w.name and o.placed_on >= l.since::date - 1) then 'here'
    when n.number = any (l.not_sales) then 'no_sale'
    when n.number < e.due then 'missing' else 'soon' end
  from ends e cross join last l
  cross join lateral pg_catalog.generate_series(greatest(e.low, e.high - 500), e.high) as n (number)
  -- Each shop writes its numbers its own way.
  cross join lateral (select pg_catalog.replace(l.name, l.number::text, n.number::text) as name) w
  left join lateral (select k.number, k.name from heard k where k.number = n.number limit 1) h on true
  -- With none made since the shop is connected, nobody knows where they begin.
  where e.low is not null
  order by n.number;
$$;

create function public.shop_row()
returns table (number integer, name text, state text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.number, r.name, r.state from private.shop_row(private.require_user()) r;
$$;

-- Only for the function that listens. -------------------------------------------------------------------------------------------------------

create function public.shop_key(p_address text)
returns table (key text, takes boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select v.decrypted_secret, public.has_premium(s.user_id)
  from public.shops s
  join private.shop_keys k on k.user_id = s.user_id
  join vault.decrypted_secrets v on v.id = k.secret_id
  where s.address = p_address;
$$;

-- Once a minute at most, because whoever writes with another key can do it many times.
create function public.refuse_shop(p_address text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.shops s set refused_at = pg_catalog.now()
  where s.address = p_address and (s.refused_at is null or s.refused_at < pg_catalog.now() - interval '1 minute');
$$;

-- One notice, already checked. `p_order` is null when it isn't a sale: a test, or an order of nothing. Answers `taken`, `test` or `ignored`.
create function public.take_shop_order(p_address text, p_topic text, p_domain text, p_number integer, p_order jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_shop public.shops;
  v_id text := p_order ->> 'id';
  v_updated timestamptz := (p_order ->> 'updated')::timestamptz;
  v_is_new boolean := p_topic = 'orders/create';
  v_before public.shop_orders;
begin
  select s.user_id into v_user from public.shops s where s.address = p_address;
  if v_user is null or not public.has_premium(v_user) then
    return 'ignored';
  end if;
  perform private.take_turn(v_user);
  select s.* into v_shop from public.shops s where s.user_id = v_user for update;
  if p_domain <> v_shop.domain then
    -- The person connected another shop: its numbers begin somewhere else.
    v_shop.since := pg_catalog.now();
    v_shop.created_told_at := null;
    v_shop.updated_told_at := null;
    v_shop.not_sales := '{}';
  end if;
  update public.shops s set
    domain = coalesce(p_domain, s.domain),
    since = v_shop.since,
    created_told_at = coalesce(v_shop.created_told_at, case when v_is_new then pg_catalog.now() end),
    updated_told_at = coalesce(v_shop.updated_told_at, case when not v_is_new then pg_catalog.now() end),
    last_at = pg_catalog.now(),
    refused_at = null,
    not_sales = case when p_order is null then private.keep_not_sales(v_shop.not_sales, array[p_number]) else v_shop.not_sales end
  where s.user_id = v_user;
  if p_order is null then
    return case when p_number is null then 'ignored' else 'test' end;
  end if;

  select o.* into v_before from public.shop_orders o where o.user_id = v_user and o.shop_order = v_id;
  -- Its clock counts seconds. Of two things in the same one, the last is the one that is further ahead.
  if v_before.updated_at > v_updated or (v_before.updated_at = v_updated and not private.is_ahead(v_before.state, p_order ->> 'state')) then
    update public.shop_orders o set is_new = true where o.user_id = v_user and o.shop_order = v_id and v_is_new;
    return 'taken';
  end if;
  if v_before.shop_order is null and (select pg_catalog.count(*) from public.shop_orders o where o.user_id = v_user and o.heard_at > pg_catalog.now() - interval '1 day') >= 5000 then
    return 'ignored';
  end if;
  insert into public.shop_orders as o (user_id, shop_order, number, name, day, updated_at, currency, state, state_day, lines, is_new)
  select v_user, v_id, p_number, r.name, r.day, v_updated, r.currency, r.state, r."stateDay", r.lines, v_is_new
  from pg_catalog.jsonb_to_record(p_order) as r (name text, day date, currency text, state text, "stateDay" date, lines jsonb)
  on conflict (user_id, shop_order) do update set
    updated_at = excluded.updated_at, currency = excluded.currency, state = excluded.state, state_day = excluded.state_day, lines = excluded.lines, is_new = o.is_new or excluded.is_new;
  perform private.settle_shop_order(v_user, v_id);
  return 'taken';
end;
$$;

revoke execute on function private.forget_shop_key(), private.take_turn(uuid), private.far_from(public.shop_orders, public.orders), private.settle_shop_order(uuid, text, boolean), private.settle_waiting(uuid, text), private.keep_not_sales(integer[], integer[]), private.shop_row(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.open_shop(), public.save_shop_key(text), public.close_shop(), public.tell_product(text, uuid), public.tell_same(text, boolean), public.not_sales(integer[]), public.shop_row() from public, anon;
grant execute on function public.open_shop(), public.save_shop_key(text), public.close_shop(), public.tell_product(text, uuid), public.tell_same(text, boolean), public.not_sales(integer[]), public.shop_row() to authenticated;
revoke execute on function public.shop_key(text), public.refuse_shop(text), public.take_shop_order(text, text, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.shop_key(text), public.refuse_shop(text), public.take_shop_order(text, text, text, integer, jsonb) to service_role;
