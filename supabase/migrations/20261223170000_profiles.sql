-- One profile per account: settings, tastes and the budget for testing products.

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 60 and btrim(display_name) <> ''),
  language text not null default 'es' check (language in ('es', 'en')),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  timezone text check (char_length(timezone) between 1 and 64),
  country text not null default 'CO' check (country in ('CO')),
  main_currency text not null default 'COP' check (main_currency in ('COP')),
  sells_on text[] not null default '{}' check (
    cardinality(sells_on) <= 5
    and sells_on <@ array['shopify', 'mercado_libre', 'whatsapp', 'social', 'not_yet']
  ),
  niches_liked text[] not null default '{}' check (
    cardinality(niches_liked) <= 20
    and niches_liked <@ array['home', 'kitchen', 'beauty', 'health', 'fitness', 'pets', 'baby', 'toys', 'fashion',
      'accessories', 'electronics', 'car', 'garden', 'office', 'travel']
  ),
  niches_never text[] not null default '{}' check (
    cardinality(niches_never) <= 20
    and niches_never <@ array['home', 'kitchen', 'beauty', 'health', 'fitness', 'pets', 'baby', 'toys', 'fashion',
      'accessories', 'electronics', 'car', 'garden', 'office', 'travel']
  ),
  experience text check (experience in ('starting', 'some_sales', 'experienced')),
  -- Minor units of main_currency. The upper bound keeps every sum an exact number in JavaScript.
  monthly_test_budget bigint check (monthly_test_budget between 1 and 1000000000000),
  max_loss_per_test bigint check (max_loss_per_test > 0),
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_niche_in_one_list check (not (niches_liked && niches_never)),
  -- A comparison with a null budget is null, and a null check passes: hence the coalesce.
  constraint profiles_loss_within_budget check (
    max_loss_per_test is null or coalesce(max_loss_per_test <= monthly_test_budget, false)
  )
);

alter table public.profiles enable row level security;

create policy "profiles_select_own" on public.profiles
  for select to authenticated using (user_id = (select auth.uid()));

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Start from nothing, then list what a person may change. The sign-up trigger is the only writer of new rows.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (
  display_name, language, theme, timezone, sells_on, niches_liked, niches_never, experience,
  monthly_test_budget, max_loss_per_test
) on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

revoke execute on function public.set_updated_at() from public, anon, authenticated;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The metadata comes from the browser, so anything but a known language is ignored.
  insert into public.profiles (user_id, language)
  values (new.id, case when new.raw_user_meta_data ->> 'locale' = 'en' then 'en' else 'es' end);
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Stamped once, with the server clock: a repeat call keeps the first date.
create function public.complete_onboarding()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  update public.profiles
  set onboarding_completed_at = coalesce(onboarding_completed_at, pg_catalog.now())
  where user_id = v_user and monthly_test_budget is not null;

  if not found then
    raise exception 'budget_required' using errcode = 'P0001';
  end if;
end;
$$;

revoke execute on function public.complete_onboarding() from public, anon;
grant execute on function public.complete_onboarding() to authenticated;
