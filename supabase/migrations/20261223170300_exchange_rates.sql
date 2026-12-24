-- Official daily rates. Each amount in another currency keeps the rate of its own day.

create table public.exchange_rates (
  day date not null,
  base text not null check (base in ('USD')),
  quote text not null check (quote in ('COP')),
  rate numeric(18, 6) not null check (rate > 0),
  source text not null check (char_length(source) between 1 and 60),
  fetched_at timestamptz not null default now(),
  primary key (day, base, quote)
);

alter table public.exchange_rates enable row level security;

create policy "exchange_rates_select_all" on public.exchange_rates
  for select to authenticated using (true);

revoke all on public.exchange_rates from anon, authenticated;
grant select on public.exchange_rates to authenticated;
grant select, insert, update on public.exchange_rates to service_role;
