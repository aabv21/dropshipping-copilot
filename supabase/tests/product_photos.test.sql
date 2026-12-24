-- product_photos: one small photo of each product, that only its owner sees and can take away.
begin;

create extension if not exists pgtap with schema extensions;

select plan(14);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
insert into public.products (id, user_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Mine'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Theirs');
insert into public.product_photos (user_id, product_id, image) values ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-000000000001', 'data:image/jpeg;base64,BBBB');

set local role anon;
select throws_ok($$ select * from public.product_photos $$, '42501', null, 'anon cannot see any photo');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);

select is_empty($$ select * from public.product_photos $$, 'A does not see the photos of others');
select lives_ok($$ insert into public.product_photos (product_id, image) values ('aaaaaaaa-0000-0000-0000-000000000001', 'data:image/jpeg;base64,AAAA') $$, 'A keeps the photo of a product of theirs');
select lives_ok(
  $$ insert into public.product_photos (product_id, image) values ('aaaaaaaa-0000-0000-0000-000000000001', 'data:image/jpeg;base64,AAA=')
     on conflict (user_id, product_id) do update set product_id = excluded.product_id, image = excluded.image $$,
  'another one takes its place');
select results_eq($$ select image from public.product_photos $$, $$ values ('data:image/jpeg;base64,AAA=') $$, 'and there is one per product');
select throws_ok($$ insert into public.product_photos (product_id, image) values ('bbbbbbbb-0000-0000-0000-000000000001', 'data:image/jpeg;base64,AAAA') $$, '23503', null, 'someone else''s product is refused');
select throws_ok($$ insert into public.product_photos (user_id, product_id, image) values ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-000000000001', 'data:image/jpeg;base64,AAAA') $$, '42501', null, 'nobody keeps a photo for someone else');
select throws_ok($$ update public.product_photos set image = 'https://example.com/photo.jpg' $$, '23514', null, 'an address is not a photo: opening it would tell someone who is looking');
select throws_ok($$ update public.product_photos set image = 'data:image/svg+xml;base64,AAAA' $$, '23514', null, 'nor is a drawing that can carry code');
select throws_ok($$ update public.product_photos set image = 'data:image/jpeg;base64,AAAA" onload="' $$, '23514', null, 'nor anything after the photo');
select lives_ok($$ update public.product_photos set image = 'data:image/jpeg;base64,' || repeat('A', 119977) $$, 'a photo of the largest size fits');
select throws_ok($$ update public.product_photos set image = 'data:image/jpeg;base64,' || repeat('A', 119978) $$, '23514', null, 'a larger one is refused');
select lives_ok($$ delete from public.product_photos $$, 'A takes the photo away');
reset role;

select is((select count(*)::int from public.product_photos where user_id = '22222222-2222-2222-2222-222222222222'), 1, 'and the photo of B is still there');

select * from finish();
rollback;
