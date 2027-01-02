-- Downloading everything of one's own, and deleting the account after proving who is asking.
begin;

create extension if not exists pgtap with schema extensions;

select plan(21);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
insert into auth.sessions (id, user_id) values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111');
insert into public.entitlements (user_id, granted) values ('11111111-1111-1111-1111-111111111111', true), ('22222222-2222-2222-2222-222222222222', true);
update public.profiles set display_name = 'Ana' where user_id = '11111111-1111-1111-1111-111111111111';
update public.profiles set display_name = 'Leo' where user_id = '22222222-2222-2222-2222-222222222222';

insert into public.products (id, user_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Brush'), ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Lamp');

-- A table from some later day, to prove that nobody has to remember to add it to the download.
create table public.later_notes (user_id uuid primary key references auth.users on delete cascade, note text check (note <> ''));
alter table public.later_notes enable row level security;
create policy "later_notes_select_own" on public.later_notes for select to authenticated using (user_id = (select auth.uid()));
grant select on public.later_notes to authenticated;
insert into public.later_notes values ('11111111-1111-1111-1111-111111111111', 'mine'), ('22222222-2222-2222-2222-222222222222', 'theirs');

create function pg_temp.sign_in(p_user text, p_seconds_ago int) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', p_user, 'role', 'authenticated', 'email', 'user-a@example.com',
    'amr', json_build_array(
      json_build_object('method', 'otp', 'timestamp', extract(epoch from now())::bigint - 90000),
      json_build_object('method', 'otp', 'timestamp', extract(epoch from now())::bigint - p_seconds_ago)
    )
  )::text, true);
$$;

select is_empty(
  $$
    select c.relname::text
    from pg_catalog.pg_class c
    join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id'
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not has_table_privilege('authenticated', c.oid, 'select')
  $$,
  'a person can read every table with rows of theirs, or the download would miss it'
);

select is_empty(
  $$
    select c.relname::text
    from pg_catalog.pg_class c
    join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id'
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not exists (
      select from pg_catalog.pg_constraint f
      where f.conrelid = c.oid and f.confrelid = 'auth.users'::regclass and f.confdeltype = 'c' and f.conkey = array[a.attnum]
    )
  $$,
  'every table with rows of theirs is erased with the account, or deleting it would fail'
);

set local role anon;
select throws_ok($$ select public.export_my_data() $$, '42501', null, 'nobody downloads without signing in');
select throws_ok($$ select public.delete_my_account() $$, '42501', null, 'nobody deletes without signing in');
reset role;

set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111', 60);
-- Rows that point at each other, corrections included: none of them may stop the account from being deleted.
select public.save_order('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 1000, '2026-12-01', null, 'delivered', '2026-12-02');
select public.save_order('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 2000, '2026-12-01');
insert into public.time_entries (id, product_id, day, minutes) values (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-01', 45);
insert into public.product_checks (product_id, niche, origin) values ('aaaaaaaa-0000-0000-0000-000000000001', 'pets', 'US');
insert into public.observations (product_id, source, country, day, ads) values ('aaaaaaaa-0000-0000-0000-000000000001', 'ads_here', 'CO', '2026-12-01', 4);
insert into public.idea_lists (page, day, names) values ('other', '2026-12-01', array['x']);
insert into public.product_photos (product_id, image) values ('aaaaaaaa-0000-0000-0000-000000000001', 'data:image/jpeg;base64,AAAA');
insert into public.product_tests (id, product_id, loss_limit, daily, started_on, verdict, snapshot) values (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001', 210000, 35000, '2026-12-01', 'test', '{}');
insert into public.corrections (id, product_id, about, snapshot) values (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001', 'price', '{}');
-- That test has been running for days with nothing written, so there is something to tell.
select public.read_notices();
insert into public.lessons (id, kind, points, text, source) values (gen_random_uuid(), 'reminder', 0, 'x', 'correction');
select public.save_push('https://web.push.apple.com/a', rpad('B', 87, 'x'), rpad('', 22, 'y'));

select is(jsonb_array_length(public.export_my_data() #> '{data,ledger_entries}'), 3, 'it has the whole ledger, corrections included');
select is(public.export_my_data() ->> 'email', 'user-a@example.com', 'the download says whose it is');
select is(public.export_my_data() #>> '{data,profiles,0,display_name}', 'Ana', 'it has the profile');
select is(public.export_my_data() #>> '{data,entitlements,0,granted}', 'true', 'it has the premium access');
select is(public.export_my_data() #>> '{data,later_notes,0,note}', 'mine', 'it has the tables that came later');
select is(
  (select count(*)::int from unnest(array['product_checks', 'observations', 'idea_lists', 'product_photos', 'product_tests', 'corrections', 'lessons', 'notices', 'push_devices']) as made (name) where jsonb_array_length(public.export_my_data() -> 'data' -> name) = 1),
  9, 'it has what they found out about their products, with the lists they pasted, its photos and tests, what the app learned, and their notices and devices'
);
select unalike(public.export_my_data()::text, '%22222222-%', 'it has nothing of anyone else');
select is(public.export_my_data() -> 'data' ? 'exchange_rates', false, 'it leaves out what belongs to nobody');

select pg_temp.sign_in('11111111-1111-1111-1111-111111111111', 601);
select throws_ok($$ select public.delete_my_account() $$, 'P0001', 'reauth_required', 'a sign-in from more than 10 minutes ago is not enough');
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111', -400);
select throws_ok($$ select public.delete_my_account() $$, 'P0001', 'reauth_required', 'nor one from the future');
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
select throws_ok($$ select public.delete_my_account() $$, 'P0001', 'reauth_required', 'nor a session that does not say when it began');

select pg_temp.sign_in('11111111-1111-1111-1111-111111111111', 60);
select lives_ok($$ select public.delete_my_account() $$, 'a recent sign-in is enough');
select lives_ok($$ select public.delete_my_account() $$, 'asking again, after losing the answer, is not an error');
reset role;

select is(
  (select count(*)::int from (
    select user_id from public.profiles union all select user_id from public.entitlements union all select user_id from public.later_notes
    union all select user_id from public.products union all select user_id from public.orders union all select user_id from public.ledger_entries union all select user_id from public.time_entries
    union all select user_id from public.product_checks union all select user_id from public.observations union all select user_id from public.idea_lists union all select user_id from public.product_photos
    union all select user_id from public.product_tests union all select user_id from public.corrections union all select user_id from public.lessons union all select user_id from public.notices union all select user_id from public.push_devices
    union all select user_id from auth.sessions union all select id from auth.users
  ) rows (user_id) where user_id = '11111111-1111-1111-1111-111111111111'),
  0, 'nothing of theirs is left, sessions included'
);
select is((select count(*)::int from public.invitations where email = 'user-a@example.com'), 0, 'not even the email in the invitation');
select is((select display_name from public.profiles where user_id = '22222222-2222-2222-2222-222222222222'), 'Leo', 'the other person keeps their profile');
select is((select count(*)::int from public.invitations where email = 'user-b@example.com'), 1, 'and their invitation');

select * from finish();
rollback;
