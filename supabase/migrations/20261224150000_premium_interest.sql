-- When the person said they want to know about Premium. Nobody is charged: it is for the owner to write to them.
alter table public.profiles add column premium_interest_at timestamptz;
grant update (premium_interest_at) on public.profiles to authenticated;
