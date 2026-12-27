-- How many products and photos a person can keep: more than anyone needs, and less than what would fill the database.
begin;

create extension if not exists pgtap with schema extensions;

select plan(9);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
create function pg_temp.id(p_n integer) returns uuid language sql as $$ select ('aaaaaaaa-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid $$;
create function pg_temp.add(p_from integer, p_to integer) returns void language sql as $$ insert into public.products (id, name) select pg_temp.id(n), 'Product ' || n from generate_series(p_from, p_to) n $$;
create function pg_temp.photo(p_from integer, p_to integer) returns void language sql as $$
  insert into public.product_photos (product_id, image) select pg_temp.id(n), 'data:image/jpeg;base64,AAAA' from generate_series(p_from, p_to) n
  on conflict (user_id, product_id) do update set image = excluded.image
$$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
select throws_ok($$ select pg_temp.add(1, 501) $$, 'P0001', 'too_many_products', 'not 501 at once');
select lives_ok($$ select pg_temp.add(1, 500) $$, '500 products are fine');
select throws_ok($$ select pg_temp.add(501, 501) $$, 'P0001', 'too_many_products', 'and one more is not');
select lives_ok($$ insert into public.products (id, name) values (pg_temp.id(1), 'Product 1') on conflict do nothing $$, 'one that was already there is not one more');
select lives_ok($$ select pg_temp.photo(1, 200) $$, '200 photos are fine');
select throws_ok($$ select pg_temp.photo(201, 201) $$, 'P0001', 'too_many_photos', 'and one more is not');
select lives_ok($$ select pg_temp.photo(200, 200) $$, 'another photo in place of one is');
select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
select lives_ok($$ select pg_temp.add(1, 1) $$, 'what one person keeps takes no room from another');
select is((select count(*) from public.products), 1::bigint, 'who has theirs');

select * from finish();
rollback;
