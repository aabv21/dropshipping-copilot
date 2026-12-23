-- The ledger: every peso in or out, written once. Fixing a mistake adds rows; nothing is changed or erased.

create table public.ledger_entries (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in (
    'sale', 'other_income',
    'refund', 'product_cost', 'shipping', 'return_shipping', 'import_cost', 'ad_spend', 'payment_fee', 'platform_fee', 'tax', 'tool', 'other'
  )),
  day date not null,
  -- As typed, in minor units of `currency`. Always positive, for income and for costs; negative only in a reversal.
  amount_minor bigint not null check (abs(amount_minor) between 1 and 1000000000000),
  currency text not null check (currency in ('COP', 'USD')),
  rate numeric(18, 6) check (rate > 0),
  rate_day date,
  rate_source text check (rate_source in ('official', 'own')),
  -- The same amount in the person's main currency, rounded once, here. Every total adds this column.
  main_minor bigint not null check (abs(main_minor) between 1 and 1000000000000),
  product_id uuid,
  order_id uuid,
  note text check (char_length(note) between 1 and 280),
  reverses uuid,
  replaces uuid,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, product_id) references public.products (user_id, id),
  foreign key (user_id, order_id) references public.orders (user_id, id),
  -- Unique, so two corrections at the same time can't cancel an entry twice.
  unique (user_id, reverses),
  unique (user_id, replaces),
  foreign key (user_id, reverses) references public.ledger_entries (user_id, id),
  foreign key (user_id, replaces) references public.ledger_entries (user_id, id),
  constraint ledger_entries_sign check ((amount_minor < 0) = (reverses is not null) and sign(amount_minor) = sign(main_minor)),
  constraint ledger_entries_one_link check (reverses is null or replaces is null),
  constraint ledger_entries_rate check (num_nonnulls(rate, rate_day, rate_source) = case currency when 'COP' then 0 else 3 end),
  constraint ledger_entries_sale_has_order check (type <> 'sale' or order_id is not null)
);

create index ledger_entries_by_day on public.ledger_entries (user_id, day);
create index ledger_entries_product on public.ledger_entries (user_id, product_id);
create index ledger_entries_order on public.ledger_entries (user_id, order_id);

alter table public.ledger_entries enable row level security;

create policy "ledger_entries_select_own" on public.ledger_entries
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.ledger_entries from anon, authenticated, service_role;
grant select on public.ledger_entries to authenticated;
grant select, insert on public.ledger_entries to service_role;

create function private.require_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  return (select auth.uid());
end;
$$;

-- One day ahead, because the person's day can start before the server's.
create function private.check_day(p_day date)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_day is null or p_day < date '2000-01-01' or p_day > current_date + 1 then
    raise exception 'day_out_of_range' using errcode = 'P0001';
  end if;
end;
$$;

-- The only place that writes an entry. An id already used is left as it is: the caller decides what that means.
create function private.write_entry(
  p_user uuid, p_id uuid, p_type text, p_day date, p_amount bigint, p_currency text, p_rate numeric,
  p_product uuid, p_order uuid, p_note text, p_replaces uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_rate numeric(18, 6) := p_rate;
  v_rate_day date;
  v_source text;
begin
  perform private.check_day(p_day);

  if p_rate is not null then
    v_rate_day := p_day;
    v_source := 'own';
  elsif p_currency = 'USD' then
    -- Older than five days is no rate: better none than a wrong one. The app shows the same one before saving.
    select r.rate, r.day, 'official' into v_rate, v_rate_day, v_source
    from public.exchange_rates r
    where r.base = 'USD' and r.quote = 'COP' and r.day between p_day - 5 and p_day
    order by r.day desc
    limit 1;
    if not found then
      raise exception 'no_rate' using errcode = 'P0001';
    end if;
  end if;

  insert into public.ledger_entries (
    id, user_id, type, day, amount_minor, currency, rate, rate_day, rate_source, main_minor, product_id, order_id, note, replaces
  )
  values (
    p_id, p_user, p_type, p_day, p_amount, p_currency, v_rate, v_rate_day, v_source,
    -- Dollars come in cents and pesos have none. `round` takes a half away from zero, as `toMain` does in the app.
    case when v_rate is null then p_amount else pg_catalog.round(p_amount * v_rate / 100) end,
    p_product, p_order, p_note, p_replaces
  )
  on conflict (id) do nothing;
end;
$$;

-- Takes away exactly what the entry added, on its own day, so the period with the mistake is the one that gets fixed.
create function private.reverse_entry(p_entry public.ledger_entries)
returns void
language plpgsql
set search_path = ''
as $$
begin
  p_entry.reverses := p_entry.id;
  p_entry.replaces := null;
  p_entry.id := pg_catalog.gen_random_uuid();
  p_entry.created_at := pg_catalog.now();
  p_entry.amount_minor := -p_entry.amount_minor;
  p_entry.main_minor := -p_entry.main_minor;
  insert into public.ledger_entries select p_entry.*;
end;
$$;

-- Leaves the ledger saying what the order says: a sale on the day it arrived, and a refund if it came back after that.
-- Its costs follow its product.
-- The caller holds the order's row, so two devices can't do this at once.
create function private.sync_order(p_order public.orders)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_type text;
  v_day date;
  v_live public.ledger_entries;
  v_replaces uuid;
begin
  foreach v_type in array array['sale', 'refund'] loop
    v_day := case when v_type = 'sale' then p_order.delivered_on when p_order.delivered_on is not null then p_order.returned_on end;
    v_replaces := null;

    select e.* into v_live
    from public.ledger_entries e
    where e.user_id = p_order.user_id and e.order_id = p_order.id and e.type = v_type and e.reverses is null
      and not exists (select from public.ledger_entries r where r.user_id = e.user_id and r.reverses = e.id);

    if found then
      continue when (v_live.day, v_live.amount_minor, v_live.product_id) is not distinct from (v_day, p_order.amount_minor, p_order.product_id);
      perform private.reverse_entry(v_live);
      v_replaces := v_live.id;
    end if;

    if v_day is not null then
      perform private.write_entry(
        p_order.user_id, pg_catalog.gen_random_uuid(), v_type, v_day, p_order.amount_minor, 'COP', null, p_order.product_id, p_order.id, null, v_replaces
      );
    end if;
  end loop;

  for v_live in
    select e.*
    from public.ledger_entries e
    where e.user_id = p_order.user_id and e.order_id = p_order.id and e.product_id <> p_order.product_id and e.reverses is null
      and not exists (select from public.ledger_entries r where r.user_id = e.user_id and r.reverses = e.id)
  loop
    perform private.reverse_entry(v_live);
    v_live.replaces := v_live.id;
    v_live.id := pg_catalog.gen_random_uuid();
    v_live.created_at := pg_catalog.now();
    v_live.product_id := p_order.product_id;
    insert into public.ledger_entries select v_live.*;
  end loop;
end;
$$;

-- Later days are forgotten on going back, and earlier ones are kept: they did happen.
create function private.move_order(p_user uuid, p_order_id uuid, p_state text, p_day date)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  perform private.check_day(p_day);

  update public.orders o
  set
    state = p_state,
    shipped_on = case p_state when 'placed' then null when 'shipped' then p_day else o.shipped_on end,
    delivered_on = case p_state when 'delivered' then p_day when 'returned' then o.delivered_on end,
    returned_on = case p_state when 'returned' then p_day end,
    cancelled_on = case p_state when 'cancelled' then p_day end
  where o.id = p_order_id and o.user_id = p_user
  returning o.* into v_order;

  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  perform private.sync_order(v_order);
end;
$$;

create function public.set_order_state(p_order_id uuid, p_state text, p_day date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.move_order(private.require_user(), p_order_id, p_state, p_day);
end;
$$;

-- Adds an order or changes what it says. Without a state, a new one is placed and an old one stays where it was.
create function public.save_order(
  p_id uuid, p_product uuid, p_units integer, p_amount bigint, p_placed_on date,
  p_note text default null, p_state text default null, p_state_day date default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_order public.orders;
begin
  perform private.check_day(p_placed_on);

  insert into public.orders as o (id, user_id, product_id, units, amount_minor, placed_on, note)
  values (p_id, v_user, p_product, p_units, p_amount, p_placed_on, p_note)
  on conflict (id) do update
  set product_id = excluded.product_id, units = excluded.units, amount_minor = excluded.amount_minor, placed_on = excluded.placed_on, note = excluded.note
  where o.user_id = v_user
  returning o.* into v_order;

  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  if p_state is null then
    perform private.sync_order(v_order);
  else
    perform private.move_order(v_user, p_id, p_state, p_state_day);
  end if;
end;
$$;

-- Records an entry. Sending it again is harmless; sending something else with the same id says so, because the person
-- would otherwise believe that the second version was the one saved.
create function public.add_entry(
  p_id uuid, p_type text, p_day date, p_amount bigint, p_currency text,
  p_rate numeric default null, p_product uuid default null, p_order uuid default null, p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.record_entry(private.require_user(), p_id, p_type, p_day, p_amount, p_currency, p_rate, p_product, p_order, p_note, null);
end;
$$;

create function private.record_entry(
  p_user uuid, p_id uuid, p_type text, p_day date, p_amount bigint, p_currency text, p_rate numeric,
  p_product uuid, p_order uuid, p_note text, p_replaces uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_product uuid := p_product;
begin
  if p_type = 'sale' or (p_type = 'refund' and p_order is not null) then
    raise exception 'belongs_to_order' using errcode = 'P0001';
  end if;

  if p_order is not null then
    select o.product_id into v_product from public.orders o where o.id = p_order and o.user_id = p_user;
    if not found then
      raise exception 'not_found' using errcode = 'P0001';
    end if;
  end if;

  perform private.write_entry(p_user, p_id, p_type, p_day, p_amount, p_currency, p_rate, v_product, p_order, p_note, p_replaces);

  if not exists (
    select from public.ledger_entries e
    where e.id = p_id and e.user_id = p_user
      and (e.type, e.day, e.amount_minor, e.currency, e.product_id, e.order_id, e.note, e.replaces, e.reverses)
        is not distinct from (p_type, p_day, p_amount, p_currency, v_product, p_order, p_note, p_replaces, null::uuid)
      and (e.rate_source is distinct from 'own' and p_rate is null or e.rate_source = 'own' and e.rate = p_rate::numeric(18, 6))
  ) then
    raise exception 'already_saved' using errcode = 'P0001';
  end if;
end;
$$;

-- Cancels an entry and, unless it was a plain mistake, records the right one in its place.
create function public.correct_entry(
  p_entry_id uuid, p_id uuid default null, p_type text default null, p_day date default null, p_amount bigint default null,
  p_currency text default null, p_rate numeric default null, p_product uuid default null, p_order uuid default null, p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_entry public.ledger_entries;
  v_next uuid;
begin
  -- Held until the end: another correction of the same entry waits, and then finds it already corrected.
  select e.* into v_entry
  from public.ledger_entries e
  where e.id = p_entry_id and e.user_id = v_user and e.reverses is null
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  if v_entry.order_id is not null and v_entry.type in ('sale', 'refund') then
    raise exception 'belongs_to_order' using errcode = 'P0001';
  end if;

  if exists (select from public.ledger_entries r where r.user_id = v_user and r.reverses = p_entry_id) then
    select r.id into v_next from public.ledger_entries r where r.user_id = v_user and r.replaces = p_entry_id;
    -- The same request again is fine; anything else is a second correction.
    if v_next is distinct from p_id then
      raise exception 'already_corrected' using errcode = 'P0001';
    end if;
  else
    perform private.reverse_entry(v_entry);
  end if;

  if p_id is not null then
    perform private.record_entry(v_user, p_id, p_type, p_day, p_amount, p_currency, p_rate, p_product, p_order, p_note, p_entry_id);
  end if;
end;
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.set_order_state(uuid, text, date) from public, anon;
revoke execute on function public.save_order(uuid, uuid, integer, bigint, date, text, text, date) from public, anon;
revoke execute on function public.add_entry(uuid, text, date, bigint, text, numeric, uuid, uuid, text) from public, anon;
revoke execute on function public.correct_entry(uuid, uuid, text, date, bigint, text, numeric, uuid, uuid, text) from public, anon;
grant execute on function public.set_order_state(uuid, text, date) to authenticated;
grant execute on function public.save_order(uuid, uuid, integer, bigint, date, text, text, date) to authenticated;
grant execute on function public.add_entry(uuid, text, date, bigint, text, numeric, uuid, uuid, text) to authenticated;
grant execute on function public.correct_entry(uuid, uuid, text, date, bigint, text, numeric, uuid, uuid, text) to authenticated;
