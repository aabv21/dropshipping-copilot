-- lessons: what the app learned from each person.
begin;

create extension if not exists pgtap with schema extensions;

select plan(33);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
insert into public.lessons (id, user_id, kind, points, text, source)
values ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'reminder', 0, 'Theirs', 'correction');

set local role anon;
select throws_ok($$ select * from public.lessons $$, '42501', null, 'anon cannot read what others learned');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);

create function pg_temp.learn(p_id text default gen_random_uuid()::text, p_kind text default 'rule', p_niche text default 'kitchen', p_from bigint default 92900, p_points int default -10, p_text text default 'Too dear', p_source text default 'results', p_reason text default 'price', p_state text default 'active', p_way text default '') returns void language sql as $$
  insert into public.lessons (id, kind, niche, price_from, points, text, other_way, source, reason, state)
  values (p_id::uuid, p_kind, p_niche, p_from, p_points, p_text, p_way, p_source, p_reason, p_state);
$$;

-- What is accepted, and what isn't.
select lives_ok($$ select pg_temp.learn('aaaaaaaa-0000-0000-0000-000000000001') $$, 'a rule is learned');
select lives_ok($$ select pg_temp.learn('aaaaaaaa-0000-0000-0000-000000000002', p_kind => 'reminder', p_points => 0, p_from => null, p_source => 'correction', p_reason => null) $$, 'and so is a reminder');
select lives_ok($$ select pg_temp.learn(p_niche => null, p_from => null, p_reason => null, p_points => 10) $$, 'one can be about every product');
select lives_ok($$ select pg_temp.learn('aaaaaaaa-0000-0000-0000-000000000003', p_state => 'refused') $$, 'and one the person refused is kept, so it is not proposed again');
select throws_ok(format('select pg_temp.learn(p_points => %s)', n), '23514', null, n || ' points are refused in a rule') from unnest(array[-15, -9, 0, 1, 100]) n;
select throws_ok($$ select pg_temp.learn(p_kind => 'reminder', p_points => -10) $$, '23514', null, 'a reminder has no points');
select throws_ok($$ select pg_temp.learn(p_kind => 'order') $$, '23514', null, 'there are only rules and reminders');
select throws_ok($$ select pg_temp.learn(p_niche => 'weapons') $$, '23514', null, 'a category is one of the list');
select throws_ok($$ select pg_temp.learn(p_reason => 'weather') $$, '23514', null, 'and so is a reason');
select throws_ok($$ select pg_temp.learn(p_source => 'web') $$, '23514', null, 'it comes from the person or from their results');
select throws_ok($$ select pg_temp.learn(p_state => 'secret') $$, '23514', null, 'and the person can see what it is doing');
select throws_ok($$ select pg_temp.learn(p_from => 0) $$, '23514', null, 'a price is more than nothing');
select throws_ok($$ select pg_temp.learn(p_text => '') $$, '23514', null, 'it says something');
select throws_ok($$ select pg_temp.learn(p_text => repeat('x', 201)) $$, '23514', null, 'in a few words');
select throws_ok($$ select pg_temp.learn(p_way => repeat('x', 201)) $$, '23514', null, 'and so does the other way of doing it');

-- Whose they are.
select is((select count(*)::int from public.lessons), 4, 'A sees only their own');
select throws_ok($$ insert into public.lessons (id, user_id, kind, points, text, source) values (gen_random_uuid(), '22222222-2222-2222-2222-222222222222', 'reminder', 0, 'x', 'correction') $$, '42501', null, 'nobody teaches the app of someone else');
select is_empty($$ update public.lessons set state = 'paused' where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning id $$, 'nor pauses what it learned');
select is_empty($$ delete from public.lessons where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning id $$, 'nor deletes it');
select throws_ok($$ update public.lessons set user_id = '22222222-2222-2222-2222-222222222222' $$, '42501', null, 'nor gives them theirs');

-- Changing them.
select lives_ok($$ update public.lessons set text = 'Kitchen, dear', other_way = 'Look for cheaper ones', state = 'paused' where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$, 'the words change, and it can be paused');
select lives_ok($$ update public.lessons set kind = 'rule', price_from = 92900, points = -10, source = 'results', reason = 'price' where id = 'aaaaaaaa-0000-0000-0000-000000000002' $$, 'a reminder becomes a rule when it keeps happening');
select throws_ok($$ update public.lessons set points = -50 $$, '23514', null, 'but never with other points');
select isnt((select updated_at from public.lessons where id = 'aaaaaaaa-0000-0000-0000-000000000001'), null, 'when it changed is kept');
select isnt_empty($$ delete from public.lessons where id = 'aaaaaaaa-0000-0000-0000-000000000003' returning id $$, 'and it can be forgotten');

-- Not without end.
select lives_ok($$ select pg_temp.learn() from generate_series(1, 197) $$, 'up to 200');
select throws_ok($$ select pg_temp.learn() $$, 'P0001', 'too_many', 'the 201st is refused');
select lives_ok($$ insert into public.lessons (id, kind, points, text, source) values ('aaaaaaaa-0000-0000-0000-000000000001', 'reminder', 0, 'x', 'correction') on conflict do nothing $$, 'sending again one that was saved is not one more');

reset role;
select * from finish();
rollback;
