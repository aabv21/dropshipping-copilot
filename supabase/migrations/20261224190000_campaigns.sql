-- What a person tells of a product, and the ads made of it. The app writes them in `_shared/campaign/write.ts` and never publishes them:
-- the person does, by hand, where their ads are.

create table public.campaigns (
  -- From the app, so sending it again after a lost answer doesn't make two. The test that starts with these ads has the same id.
  id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id uuid not null,
  -- The answers. Empty is not answered yet, and so is null: what nobody said can't be in an ad.
  problem text not null default '' check (char_length(problem) <= 120),
  does text not null default '' check (char_length(does) <= 120),
  seen text not null default '' check (char_length(seen) <= 120),
  brings text not null default '' check (char_length(brings) <= 120),
  channel text check (channel in ('whatsapp', 'shop')),
  on_delivery boolean,
  arrives text check (arrives in ('1-2', '3-5', '6-10', '10+')),
  -- What the test will start with, in minor units of the person's main currency.
  loss_limit bigint check (loss_limit between 1 and 1000000000000),
  daily bigint check (daily between 1 and 1000000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, product_id) references public.products (user_id, id)
);

create index campaigns_by_product on public.campaigns (user_id, product_id);

alter table public.campaigns enable row level security;

create policy "campaigns_select_own" on public.campaigns
  for select to authenticated using (user_id = (select auth.uid()));
create policy "campaigns_insert_own" on public.campaigns
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "campaigns_update_own" on public.campaigns
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.campaigns from anon, authenticated;
grant select,
  insert (id, product_id, problem, does, seen, brings, channel, on_delivery, arrives, loss_limit, daily),
  update (id, product_id, problem, does, seen, brings, channel, on_delivery, arrives, loss_limit, daily)
  on public.campaigns to authenticated;
grant select, insert, update, delete on public.campaigns to service_role;

create trigger campaigns_set_updated_at
  before update on public.campaigns
  for each row execute function public.set_updated_at();

create table public.ads (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  campaign_id uuid not null,
  -- It is in the name of the ad and in the first message of the customer: that is how an order says where it came from.
  number smallint not null check (number between 1 and 3),
  angle text not null check (angle in ('problem', 'seen', 'trust')),
  text text not null check (char_length(text) between 1 and 600),
  title text not null check (char_length(title) between 1 and 60),
  used boolean not null default true,
  written_by text not null default 'app' check (written_by in ('app', 'person', 'assistant')),
  -- What the app proposed when it was written. When that changes, the person is told, and their words stay.
  proposed text not null check (char_length(proposed) <= 700),
  -- What Meta said of it since it began, and the day it was looked at.
  spent_minor bigint check (spent_minor between 0 and 1000000000000),
  contacts integer check (contacts >= 0),
  counted_on date check (counted_on between date '2000-01-01' and date '2100-01-01'),
  -- The day the person said that it is off.
  stopped_on date check (stopped_on between date '2000-01-01' and date '2100-01-01'),
  primary key (user_id, campaign_id, number),
  foreign key (user_id, campaign_id) references public.campaigns (user_id, id) on delete cascade,
  constraint ads_counted check ((spent_minor is null) = (counted_on is null) and (contacts is null or spent_minor is not null))
);

alter table public.ads enable row level security;

create policy "ads_select_own" on public.ads
  for select to authenticated using (user_id = (select auth.uid()));
create policy "ads_insert_own" on public.ads
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "ads_update_own" on public.ads
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.ads from anon, authenticated;
grant select,
  insert (campaign_id, number, angle, text, title, used, written_by, proposed, spent_minor, contacts, counted_on, stopped_on),
  update (campaign_id, number, angle, text, title, used, written_by, proposed, spent_minor, contacts, counted_on, stopped_on)
  on public.ads to authenticated;
grant select, insert, update, delete on public.ads to service_role;
