-- What the app learned from a person: what they said when it was wrong, or what kept happening in their tests. What each one does today is
-- worked out in `_shared/lessons.ts` and never stored: a later test that says otherwise turns a rule back into a reminder.

create table public.lessons (
  -- From the app, so sending it again after a lost answer doesn't learn it twice.
  id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- A rule changes the score of the products it is about. A reminder only shows with them.
  kind text not null check (kind in ('reminder', 'rule')),
  -- What it is about: a category, or all of them; at a price or above, in minor units of the person's main currency, or at any.
  niche text check (niche in ('home', 'kitchen', 'beauty', 'health', 'fitness', 'pets', 'baby', 'toys', 'fashion',
    'accessories', 'electronics', 'car', 'garden', 'office', 'travel')),
  price_from bigint check (price_from between 1 and 1000000000000),
  points smallint not null,
  -- In the words of the person, or in those of the app if they left them.
  text text not null check (char_length(text) between 1 and 200),
  other_way text not null default '' check (char_length(other_way) <= 200),
  source text not null check (source in ('correction', 'results')),
  reason text check (reason in ('product', 'price', 'ad', 'audience', 'delivery', 'supplier', 'unsure')),
  -- One the person refused is kept, so it isn't proposed again.
  state text not null default 'active' check (state in ('active', 'paused', 'refused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint lessons_points check (case kind when 'rule' then points in (-10, 10) else points = 0 end)
);

alter table public.lessons enable row level security;

create policy "lessons_select_own" on public.lessons
  for select to authenticated using (user_id = (select auth.uid()));
create policy "lessons_insert_own" on public.lessons
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "lessons_update_own" on public.lessons
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "lessons_delete_own" on public.lessons
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.lessons from anon, authenticated;
grant select, delete,
  insert (id, kind, niche, price_from, points, text, other_way, source, reason, state),
  update (kind, price_from, points, text, other_way, source, reason, state)
  on public.lessons to authenticated;
grant select, insert, update, delete on public.lessons to service_role;

create trigger lessons_set_updated_at
  before update on public.lessons
  for each row execute function public.set_updated_at();

-- The assistant reads them all each time it is asked, so there can't be any number of them.
-- NOTE: two saved at the same moment can both be the 200th. One more does no harm.
create function private.limit_lessons()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select pg_catalog.count(*) from public.lessons l where l.user_id = new.user_id and l.id <> new.id) >= 200 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke execute on function private.limit_lessons() from public, anon, authenticated;

create trigger lessons_limit
  before insert on public.lessons
  for each row execute function private.limit_lessons();
