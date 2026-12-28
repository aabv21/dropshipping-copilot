-- Minutes a person says they worked, to see what an hour of theirs leaves. Not money: a wrong one is deleted.

create table public.time_entries (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id uuid,
  day date not null check (day >= date '2000-01-01'),
  minutes integer not null check (minutes between 1 and 1440),
  created_at timestamptz not null default now(),
  foreign key (user_id, product_id) references public.products (user_id, id)
);

create index time_entries_by_day on public.time_entries (user_id, day);
create index time_entries_product on public.time_entries (user_id, product_id);

alter table public.time_entries enable row level security;

create policy "time_entries_select_own" on public.time_entries
  for select to authenticated using (user_id = (select auth.uid()));
create policy "time_entries_insert_own" on public.time_entries
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "time_entries_delete_own" on public.time_entries
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.time_entries from anon, authenticated;
grant select, insert (id, product_id, day, minutes), delete on public.time_entries to authenticated;
grant select, insert, update, delete on public.time_entries to service_role;
