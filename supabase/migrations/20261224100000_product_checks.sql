-- What a person finds out about a product before testing it. The answer is computed by the app from these two tables, in
-- `_shared/decision/`, and is never stored: a stored one would go on saying "test it" after the facts got old.

create table public.product_checks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id uuid not null,
  -- Its name where they search abroad, when they speak another language there.
  name_there text check (char_length(name_there) between 1 and 120 and name_there = btrim(name_there)),
  niche text not null check (niche in ('home', 'kitchen', 'beauty', 'health', 'fitness', 'pets', 'baby', 'toys', 'fashion',
    'accessories', 'electronics', 'car', 'garden', 'office', 'travel')),
  -- The country it is compared with.
  origin text not null default 'US' check (origin in ('US', 'MX', 'BR', 'ES')),
  q_video text check (q_video in ('yes', 'no', 'unknown')),
  q_home text check (q_home in ('yes', 'no', 'unknown')),
  q_price text check (q_price in ('yes', 'no', 'unknown')),
  q_big text check (q_big in ('yes', 'no', 'unknown')),
  q_parts text check (q_parts in ('yes', 'no', 'unknown')),
  q_permit text check (q_permit in ('yes', 'no', 'unknown')),
  q_brand text check (q_brand in ('yes', 'no', 'unknown')),
  -- How the doubt about a permit was settled.
  permit text check (permit in ('confirmed', 'not_needed')),
  -- What one order costs, in minor units of the person's main currency. A missing one is not a zero.
  price bigint check (price between 1 and 1000000000000),
  cost bigint check (cost between 0 and 1000000000000),
  fees bigint check (fees between 0 and 1000000000000),
  shipping bigint check (shipping between 0 and 1000000000000),
  back bigint check (back between 0 and 1000000000000),
  -- Of every 100 orders, how many the person expects to arrive.
  arrives smallint check (arrives between 1 and 100),
  resells boolean not null default true,
  dismissed_on date,
  dismissed_why text check (dismissed_why in ('like', 'many', 'supplier', 'kind', 'other')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, product_id),
  foreign key (user_id, product_id) references public.products (user_id, id),
  constraint product_checks_dismissed_with_reason check (num_nonnulls(dismissed_on, dismissed_why) in (0, 2))
);

alter table public.product_checks enable row level security;

create policy "product_checks_select_own" on public.product_checks
  for select to authenticated using (user_id = (select auth.uid()));
create policy "product_checks_insert_own" on public.product_checks
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "product_checks_update_own" on public.product_checks
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.product_checks from anon, authenticated;
-- The key can be updated too: the API writes every column it was given when a row is already there.
grant select,
  insert (product_id, name_there, niche, origin),
  update (product_id, name_there, niche, origin, q_video, q_home, q_price, q_big, q_parts, q_permit, q_brand, permit,
    price, cost, fees, shipping, back, arrives, resells, dismissed_on, dismissed_why)
  on public.product_checks to authenticated;
grant select, insert, update, delete on public.product_checks to service_role;

create trigger product_checks_set_updated_at
  before update on public.product_checks
  for each row execute function public.set_updated_at();

create table public.observations (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id uuid not null,
  source text not null,
  -- Where it was looked at: what was seen in one country says nothing about another.
  country text not null check (country in ('CO', 'US', 'MX', 'BR', 'ES')),
  day date not null check (day >= date '2000-01-01'),
  trend text check (trend in ('up', 'same', 'down', 'none')),
  rank text check (rank in ('best', 'listed', 'none')),
  found boolean,
  offers integer check (offers between 0 and 1000000),
  -- The lowest and highest price, in minor units of the person's main currency.
  low bigint check (low between 1 and 1000000000000),
  high bigint check (high between 1 and 1000000000000),
  ads integer check (ads between 0 and 1000000),
  created_at timestamptz not null default now(),
  -- One look per page and day: looking again fixes it, and the days before stay.
  primary key (user_id, product_id, source, country, day),
  foreign key (user_id, product_id) references public.products (user_id, id),
  -- Each page answers one thing, and nothing else.
  constraint observations_match_source check (
    num_nonnulls(trend, rank, found, offers, ads) = 1
    and case source
      when 'trends_origin' then trend is not null
      when 'trends_here' then trend is not null
      when 'amazon' then rank is not null
      when 'tiktok' then found is not null
      when 'offers_here' then offers is not null
      when 'ads_here' then ads is not null
      else false
    end
  ),
  constraint observations_prices check (
    num_nonnulls(low, high) = 0 or (coalesce(offers, 0) > 0 and num_nonnulls(low, high) = 2 and low <= high)
  )
);

alter table public.observations enable row level security;

create policy "observations_select_own" on public.observations
  for select to authenticated using (user_id = (select auth.uid()));
create policy "observations_insert_own" on public.observations
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "observations_update_own" on public.observations
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.observations from anon, authenticated;
grant select,
  insert (product_id, source, country, day, trend, rank, found, offers, low, high, ads),
  update (product_id, source, country, day, trend, rank, found, offers, low, high, ads)
  on public.observations to authenticated;
grant select, insert, update, delete on public.observations to service_role;
