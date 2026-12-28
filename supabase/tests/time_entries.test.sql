-- time_entries: minutes a person says they worked. Not money, so a wrong one is simply deleted.
begin;

create extension if not exists pgtap with schema extensions;

select plan(10);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
insert into public.products (id, user_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Mine'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Theirs');
insert into public.time_entries (id, user_id, day, minutes) values (gen_random_uuid(), '22222222-2222-2222-2222-222222222222', '2026-12-01', 30);

set local role anon;
select throws_ok($$ select * from public.time_entries $$, '42501', null, 'anon cannot read hours');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
select lives_ok($$ insert into public.time_entries (id, product_id, day, minutes) values (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-01', 45), (gen_random_uuid(), null, '2026-12-01', 1440) $$, 'A records time, with or without a product');
select is((select sum(minutes)::int from public.time_entries), 1485, 'and sees only their own');
select throws_ok($$ insert into public.time_entries (id, day, minutes) values (gen_random_uuid(), '2026-12-01', 0) $$, '23514', null, 'no time is refused');
select throws_ok($$ insert into public.time_entries (id, day, minutes) values (gen_random_uuid(), '2026-12-01', 1441) $$, '23514', null, 'so is more than a day');
select throws_ok($$ insert into public.time_entries (id, product_id, day, minutes) values (gen_random_uuid(), 'bbbbbbbb-0000-0000-0000-000000000001', '2026-12-01', 5) $$, '23503', null, 'and someone else''s product');
select throws_ok($$ insert into public.time_entries (id, user_id, day, minutes) values (gen_random_uuid(), '22222222-2222-2222-2222-222222222222', '2026-12-01', 5) $$, '42501', null, 'nobody records time for someone else');
select throws_ok($$ update public.time_entries set minutes = 5 $$, '42501', null, 'time is not edited');
select lives_ok($$ delete from public.time_entries $$, 'it is deleted');
reset role;
select is((select count(*)::int from public.time_entries where user_id = '22222222-2222-2222-2222-222222222222'), 1, 'and only one''s own');

select * from finish();
rollback;
