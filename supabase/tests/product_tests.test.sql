-- product_tests and corrections: which products a person is testing, and where they said the app was wrong.
begin;

create extension if not exists pgtap with schema extensions;

select plan(35);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
insert into public.products (id, user_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Mine'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Mine too'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Theirs');
insert into public.product_tests (id, user_id, product_id, loss_limit, daily, started_on, verdict, snapshot)
values ('bbbbbbbb-1111-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-000000000001', 100000, 20000, '2026-12-01', 'test', '{}');
insert into public.corrections (id, user_id, product_id, about, snapshot)
values ('bbbbbbbb-2222-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-000000000001', 'price', '{}');

set local role anon;
select throws_ok($$ select * from public.product_tests $$, '42501', null, 'anon cannot read what others test');
select throws_ok($$ select * from public.corrections $$, '42501', null, 'nor what they corrected');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);

create function pg_temp.start(p_id text, p_product text, p_day date, p_limit bigint default 210000, p_verdict text default 'test', p_snapshot jsonb default '{"score": 82}') returns void language sql as $$
  insert into public.product_tests (id, product_id, loss_limit, daily, started_on, verdict, snapshot)
  values (p_id::uuid, p_product::uuid, p_limit, 35000, p_day, p_verdict, p_snapshot);
$$;

-- Starting one.
select lives_ok($$ select pg_temp.start('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-01') $$, 'A tests a product of theirs');
select is((select count(*)::int from public.product_tests), 1, 'and sees only their own');
select throws_ok($$ select pg_temp.start('aaaaaaaa-1111-0000-0000-000000000009', 'bbbbbbbb-0000-0000-0000-000000000001', '2026-12-01') $$, '23503', null, 'someone else''s product is refused');
select throws_ok($$ insert into public.product_tests (id, user_id, product_id, loss_limit, daily, started_on, verdict, snapshot) values (gen_random_uuid(), '22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-000000000001', 1, 1, '2026-12-05', 'test', '{}') $$, '42501', null, 'nobody tests for someone else');
select throws_ok($$ select pg_temp.start('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-02') $$, '23505', null, 'a product has one test at a time');
select lives_ok($$ select pg_temp.start('aaaaaaaa-1111-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000002', '2026-12-02', p_verdict => 'wait') $$, 'another product can be tested meanwhile, whatever the app says');
select throws_ok($$ select pg_temp.start(gen_random_uuid()::text, 'aaaaaaaa-0000-0000-0000-000000000002', '2026-12-03', p_limit => 0) $$, '23514', null, 'a limit of nothing is refused');
select throws_ok($$ select pg_temp.start(gen_random_uuid()::text, 'aaaaaaaa-0000-0000-0000-000000000002', '2026-12-03', p_verdict => 'maybe') $$, '23514', null, 'so is an answer the app does not give');
select throws_ok($$ select pg_temp.start(gen_random_uuid()::text, 'aaaaaaaa-0000-0000-0000-000000000002', '2026-12-03', p_snapshot => '[]') $$, '23514', null, 'what was known then is an object');
select throws_ok($$ select pg_temp.start(gen_random_uuid()::text, 'aaaaaaaa-0000-0000-0000-000000000002', '2026-12-03', p_snapshot => jsonb_build_object('a', repeat('x', 8000))) $$, '23514', null, 'and not a long one');

-- While it runs, and stopping it.
select lives_ok($$ update public.product_tests set loss_limit = 260000 where id = 'aaaaaaaa-1111-0000-0000-000000000001' $$, 'the limit can be changed');
select lives_ok($$ update public.product_tests set ads_complete_to = '2026-12-05' where id = 'aaaaaaaa-1111-0000-0000-000000000001' $$, 'they can say up to which day everything they spent is written');
select throws_ok($$ update public.product_tests set ads_complete_to = '2026-11-30' where id = 'aaaaaaaa-1111-0000-0000-000000000001' $$, '23514', null, 'and not before it began');
-- Days are subtracted for everyone in one go, and a date without an end can't be.
select throws_ok(format('update public.product_tests set %s = %L where id = %L', c, 'infinity', 'aaaaaaaa-1111-0000-0000-000000000001'), '23514', null, c || ' has an end') from unnest(array['ads_complete_to', 'stopped_on']) c;
select throws_ok($$ select pg_temp.start(gen_random_uuid()::text, 'aaaaaaaa-0000-0000-0000-000000000002', 'infinity') $$, '23514', null, 'and so does the first day');
select throws_ok($$ update public.product_tests set reason = 'price' where id = 'aaaaaaaa-1111-0000-0000-000000000001' $$, '23514', null, 'why it went that way is asked once it stopped');
select throws_ok($$ update public.product_tests set own_budget = 1 where id = 'aaaaaaaa-1111-0000-0000-000000000001' $$, '23514', null, 'and so is money of its own');
select throws_ok($$ update public.product_tests set stopped_on = '2026-11-30' where id = 'aaaaaaaa-1111-0000-0000-000000000001' $$, '23514', null, 'it can not stop before it began');
select lives_ok($$ update public.product_tests set stopped_on = '2026-12-08' where id = 'aaaaaaaa-1111-0000-0000-000000000001' $$, 'it is stopped');
select lives_ok($$ update public.product_tests set reason = 'audience', reason_note = 'Too wide', own_budget = 498000 where id = 'aaaaaaaa-1111-0000-0000-000000000001' $$, 'with its reason and its own money');
select throws_ok($$ update public.product_tests set reason = 'weather' where id = 'aaaaaaaa-1111-0000-0000-000000000001' $$, '23514', null, 'a reason is one of those on the screen');
select throws_ok($$ select pg_temp.start(gen_random_uuid()::text, 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-01') $$, '23505', null, 'two tests of a product do not begin on the same day');
select lives_ok($$ select pg_temp.start('aaaaaaaa-1111-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-09') $$, 'it can be tested again');
select throws_ok($$ update public.product_tests set stopped_on = null, reason = null, reason_note = null, own_budget = null where id = 'aaaaaaaa-1111-0000-0000-000000000001' $$, '23505', null, 'and then the first one does not start again');

-- What the app said stays as it was.
select throws_ok($$ update public.product_tests set verdict = 'test' $$, '42501', null, 'the answer of that day is not changed');
select throws_ok($$ update public.product_tests set snapshot = '{}' $$, '42501', null, 'nor what it was based on');
select throws_ok($$ delete from public.product_tests $$, '42501', null, 'and a test is not deleted');

-- "This isn't right".
select lives_ok($$ insert into public.corrections (id, product_id, about, note, snapshot) values ('aaaaaaaa-2222-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'not_here', 'Most people use a car wash', '{"score": 82}') $$, 'A says where the app was wrong');
select is((select count(*)::int from public.corrections), 1, 'and sees only their own');
select lives_ok($$ insert into public.corrections (id, product_id, about, snapshot) values ('aaaaaaaa-2222-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001', 'ad', '{"ad": {}}') $$, 'also about an ad');
select throws_ok($$ update public.corrections set note = 'x' $$, '42501', null, 'a correction is not changed');
select throws_ok($$ insert into public.corrections (id, product_id, about, snapshot) values (gen_random_uuid(), 'bbbbbbbb-0000-0000-0000-000000000001', 'price', '{}') $$, '23503', null, 'nor made about someone else''s product');

select * from finish();
rollback;
