-- What a page of ideas had on a day, as the person copied it: no program reads those pages. What is new in a list isn't a column:
-- the app works it out from the one before.

create table public.idea_lists (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  page text not null check (page in ('mercadolibre', 'tiktok', 'amazon', 'trends', 'other')),
  day date not null check (day >= date '2000-01-01'),
  -- In the order of the page. Each one fits in the name of a product.
  names text[] not null,
  created_at timestamptz not null default now(),
  -- One list per page and day: pasting again fixes it, and the days before stay.
  primary key (user_id, page, day),
  constraint idea_lists_names check (
    array_ndims(names) = 1 and cardinality(names) between 1 and 200
    and array_position(names, null) is null and char_length(array_to_string(names, '')) <= 200 * 120
  )
);

alter table public.idea_lists enable row level security;

create policy "idea_lists_select_own" on public.idea_lists
  for select to authenticated using (user_id = (select auth.uid()));
create policy "idea_lists_insert_own" on public.idea_lists
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "idea_lists_update_own" on public.idea_lists
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "idea_lists_delete_own" on public.idea_lists
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.idea_lists from anon, authenticated;
-- The key too: saving over the one of that day writes every column again.
grant select, delete, insert (page, day, names), update (page, day, names) on public.idea_lists to authenticated;
grant select, insert, update, delete on public.idea_lists to service_role;

-- Half a year of weekly lists is enough to say since when something is there, and the room of the database is for everyone.
create function private.keep_last_idea_lists()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.idea_lists l
  where l.user_id = new.user_id and l.page = new.page
    and l.day <= (select o.day from public.idea_lists o where o.user_id = new.user_id and o.page = new.page order by o.day desc offset 26 limit 1);
  return null;
end;
$$;
revoke execute on function private.keep_last_idea_lists() from public, anon, authenticated;

create trigger idea_lists_keep_last
  after insert or update of page, day on public.idea_lists
  for each row execute function private.keep_last_idea_lists();
