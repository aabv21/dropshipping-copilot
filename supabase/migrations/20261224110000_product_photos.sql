-- A small photo to recognize each product by. In a table of its own, so reading the products never brings the photos along.
create table public.product_photos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id uuid not null,
  -- The photo itself, already made small by the app. Never an address: opening one would tell its owner who is looking.
  image text not null check (char_length(image) <= 120000 and image ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, product_id),
  foreign key (user_id, product_id) references public.products (user_id, id)
);

alter table public.product_photos enable row level security;

create policy "product_photos_select_own" on public.product_photos
  for select to authenticated using (user_id = (select auth.uid()));
create policy "product_photos_insert_own" on public.product_photos
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "product_photos_update_own" on public.product_photos
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "product_photos_delete_own" on public.product_photos
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.product_photos from anon, authenticated;
grant select, delete, insert (product_id, image), update (product_id, image) on public.product_photos to authenticated;
grant select, insert, update, delete on public.product_photos to service_role;
