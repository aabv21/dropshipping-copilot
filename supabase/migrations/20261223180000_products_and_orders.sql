-- What a person sells, and each order from the day it is placed until it arrives or comes back.

create table public.products (
  -- Made by the app, so sending the same row again can't leave two.
  id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120 and name = btrim(name)),
  created_at timestamptz not null default now(),
  -- Every link to a product includes its owner, so nobody can point at someone else's.
  primary key (user_id, id)
);

create unique index products_one_per_name on public.products (user_id, lower(name));

alter table public.products enable row level security;

create policy "products_select_own" on public.products
  for select to authenticated using (user_id = (select auth.uid()));
create policy "products_insert_own" on public.products
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "products_update_own" on public.products
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.products from anon, authenticated;
grant select, insert (id, name), update (name) on public.products to authenticated;
grant select, insert, update, delete on public.products to service_role;

create table public.orders (
  id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id uuid not null,
  units integer not null check (units between 1 and 10000),
  -- What the customer pays for all of it, in minor units of the person's main currency.
  amount_minor bigint not null check (amount_minor between 1 and 1000000000000),
  state text not null default 'placed' check (state in ('placed', 'shipped', 'delivered', 'returned', 'cancelled')),
  placed_on date not null,
  shipped_on date,
  delivered_on date,
  returned_on date,
  cancelled_on date,
  note text check (char_length(note) between 1 and 280),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, product_id) references public.products (user_id, id),
  constraint orders_days_match_state check (
    case state
      when 'placed' then num_nonnulls(shipped_on, delivered_on, returned_on, cancelled_on) = 0
      when 'shipped' then shipped_on is not null and num_nonnulls(delivered_on, returned_on, cancelled_on) = 0
      when 'delivered' then delivered_on is not null and num_nonnulls(returned_on, cancelled_on) = 0
      when 'returned' then returned_on is not null and cancelled_on is null
      when 'cancelled' then cancelled_on is not null and num_nonnulls(delivered_on, returned_on) = 0
    end
  ),
  -- A comparison with a missing day is null, and a null check passes.
  constraint orders_days_follow_each_other check (
    placed_on <= least(shipped_on, delivered_on, returned_on, cancelled_on)
    and shipped_on <= least(delivered_on, returned_on, cancelled_on)
    and delivered_on <= returned_on
  )
);

create index orders_product on public.orders (user_id, product_id);
create index orders_by_day on public.orders (user_id, placed_on);

alter table public.orders enable row level security;

create policy "orders_select_own" on public.orders
  for select to authenticated using (user_id = (select auth.uid()));

-- Written only by save_order and set_order_state: an order and its income change together or not at all.
revoke all on public.orders from anon, authenticated;
grant select on public.orders to authenticated;
grant select, insert, update, delete on public.orders to service_role;

create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();
