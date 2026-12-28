-- The products a person tests with ads and a limit on what they may lose. How a test goes, and how it went, are computed by the app from
-- the ledger and the orders, in `_shared/outcome.ts`, and never stored: a correction in the accounts changes them.

create table public.product_tests (
  -- From the app, so sending it again after a lost answer doesn't start two.
  id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id uuid not null,
  -- In minor units of the person's main currency.
  loss_limit bigint not null check (loss_limit between 1 and 1000000000000),
  daily bigint not null check (daily between 1 and 1000000000000),
  started_on date not null check (started_on >= date '2000-01-01'),
  -- The day the person said that the ads are off.
  stopped_on date,
  -- The person said that, up to this day, all they spent on ads is written. Before it, a day with nothing had no ads; after it, it may be forgotten.
  ads_complete_to date,
  -- What the app answered that day, and what it was based on. It can't be worked out later, and it says how often the app is right.
  verdict text not null check (verdict in ('test', 'promising', 'wait', 'discard', 'missing')),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and char_length(snapshot::text) <= 8000),
  -- What the person thinks explains it.
  reason text check (reason in ('product', 'price', 'ad', 'audience', 'delivery', 'supplier', 'unsure')),
  reason_note text check (char_length(reason_note) between 1 and 500),
  -- What a winner may spend each month, apart from the money for tests.
  own_budget bigint check (own_budget between 1 and 1000000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, product_id) references public.products (user_id, id),
  -- With two on the same day, nobody could tell which one an order is of.
  constraint product_tests_one_a_day unique (user_id, product_id, started_on),
  -- Every day has an end: the notices subtract them, and `infinity` can't be subtracted.
  constraint product_tests_days check (stopped_on >= started_on and ads_complete_to >= started_on and greatest(started_on, stopped_on, ads_complete_to) < date '2100-01-01'),
  constraint product_tests_after_stopping check (stopped_on is not null or num_nonnulls(reason, reason_note, own_budget) = 0)
);

create unique index product_tests_one_running on public.product_tests (user_id, product_id) where stopped_on is null;

alter table public.product_tests enable row level security;

create policy "product_tests_select_own" on public.product_tests
  for select to authenticated using (user_id = (select auth.uid()));
create policy "product_tests_insert_own" on public.product_tests
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "product_tests_update_own" on public.product_tests
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.product_tests from anon, authenticated;
grant select,
  insert (id, product_id, loss_limit, daily, started_on, verdict, snapshot),
  update (loss_limit, stopped_on, ads_complete_to, reason, reason_note, own_budget)
  on public.product_tests to authenticated;
grant select, insert, update, delete on public.product_tests to service_role;

create trigger product_tests_set_updated_at
  before update on public.product_tests
  for each row execute function public.set_updated_at();

-- "This isn't right": where a person says the app was wrong about a product, with what it was saying.
create table public.corrections (
  id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id uuid not null,
  about text not null check (about in ('answer', 'price', 'costs', 'not_here', 'other')),
  note text check (char_length(note) between 1 and 500),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and char_length(snapshot::text) <= 8000),
  created_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, product_id) references public.products (user_id, id)
);

create index corrections_by_product on public.corrections (user_id, product_id);

alter table public.corrections enable row level security;

create policy "corrections_select_own" on public.corrections
  for select to authenticated using (user_id = (select auth.uid()));
create policy "corrections_insert_own" on public.corrections
  for insert to authenticated with check (user_id = (select auth.uid()));

revoke all on public.corrections from anon, authenticated;
grant select, insert (id, product_id, about, note, snapshot) on public.corrections to authenticated;
grant select, insert, update, delete on public.corrections to service_role;
