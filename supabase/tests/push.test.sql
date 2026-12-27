-- push: which devices belong to whom, and what may be sent to them now.
begin;

create extension if not exists pgtap with schema extensions;

select plan(47);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
-- Whoever else is in this database must not be counted.
delete from public.push_devices;

create function pg_temp.sign_in(p_who text) returns text language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('sub', p_who, 'role', 'authenticated')::text, true) $$;
create function pg_temp.save(p_endpoint text, p_p256dh text default rpad('B', 87, 'x'), p_auth text default rpad('', 22, 'y')) returns void language sql as $$ select public.save_push(p_endpoint, p_p256dh, p_auth) $$;
create function pg_temp.id(p_name text) returns uuid language sql as $$ select md5(p_name)::uuid $$;
create function pg_temp.tell(p_kind text, p_at timestamptz, p_name text default null, p_n integer default null, p_guessed boolean default false) returns void language plpgsql as $$
begin
  if p_name is not null then
    insert into public.products (id, user_id, name) values (pg_temp.id(p_name), '11111111-1111-1111-1111-111111111111', p_name) on conflict do nothing;
    insert into public.product_tests (id, user_id, product_id, loss_limit, daily, started_on, verdict, snapshot)
    values (pg_temp.id('t' || p_name), '11111111-1111-1111-1111-111111111111', pg_temp.id(p_name), 200000, 1, '2026-12-22', 'test', '{}') on conflict do nothing;
  end if;
  insert into public.notices (user_id, key, kind, test_id, day, n, guessed, created_at)
  values ('11111111-1111-1111-1111-111111111111', concat_ws(':', p_kind, p_name, p_n, p_guessed, p_at), p_kind, case when p_name is not null then pg_temp.id('t' || p_name) end, '2026-12-22', p_n, p_guessed, p_at);
end;
$$;
-- What would be sent at some hour of 23 December in Bogotá.
create function pg_temp.sent(p_hour text, p_day text default '2026-12-23') returns text language sql as $$
  select coalesce(string_agg(concat_ws(' ', s.kind, s.n, case when s.guessed then 'guessed' end), ', ' order by s.kind, s.n), '') from public.take_pushes((p_day || ' ' || p_hour || '-05')::timestamptz) s;
$$;

-- Devices.
set local role anon;
select throws_ok($$ select pg_temp.save('https://fcm.googleapis.com/fcm/send/a') $$, '42501', null, 'nobody saves a device without signing in');
select throws_ok($$ select * from public.push_devices $$, '42501', null, 'nor reads one');
reset role;
set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');
select lives_ok($$ select pg_temp.save('https://fcm.googleapis.com/fcm/send/a') $$, 'A turns the notices on in a device');
select lives_ok($$ select pg_temp.save('https://fcm.googleapis.com/fcm/send/a', rpad('B', 87, 'z')) $$, 'and again with new keys');
select is((select string_agg(left(p256dh, 2), ',') from public.push_devices), 'Bz', 'that is one device, with the last keys');
select lives_ok($$ select pg_temp.save(e) from unnest(array['https://updates.push.services.mozilla.com/wpush/v2/a', 'https://web.push.apple.com/a', 'https://wns2-by3p.notify.windows.com/w/?token=a']) e $$, 'the four makers of browsers are accepted');
select throws_ok(format('select pg_temp.save(%L)', e), '23514', null, 'an address of another place is refused: ' || e)
from unnest(array['https://example.com/a', 'http://fcm.googleapis.com/a', 'https://fcm.googleapis.com.example.com/a', 'https://example.com/fcm.googleapis.com/a', 'https://fcm.googleapis.com@example.com/a', 'https://fcm.googleapis.com:8080/a', 'https://notify.windows.com.example.com/a']) e;
select throws_ok($$ select pg_temp.save('https://fcm.googleapis.com/b', 'short') $$, '23514', null, 'so is a key that is not one');
select throws_ok($$ insert into public.push_devices (endpoint, user_id, p256dh, auth) values ('https://fcm.googleapis.com/c', '11111111-1111-1111-1111-111111111111', rpad('B', 87, 'x'), rpad('', 22, 'y')) $$, '42501', null, 'there is no other way to add one');
select pg_temp.save('https://web.push.apple.com/' || n) from generate_series(1, 15) n;
select is((select count(*)::int from public.push_devices), 10, 'a person has ten at most');

select pg_temp.sign_in('22222222-2222-2222-2222-222222222222');
select is((select count(*)::int from public.push_devices), 0, 'B sees none of them');
select pg_temp.save('https://web.push.apple.com/15');
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');
select is((select count(*)::int from public.push_devices where endpoint = 'https://web.push.apple.com/15'), 0, 'a device belongs to the last person who saved it');
select lives_ok($$ delete from public.push_devices $$, 'A turns them all off');
select throws_ok($$ select * from public.take_pushes() $$, '42501', null, 'nobody takes what is to be sent');
reset role;
select is((select count(*)::int from public.push_devices), 1, 'and the one of B stays');
delete from public.push_devices;

-- What is sent, and when. Only what is written here: nothing is made up on the way.
select set_config('request.jwt.claims', '{}', true);
update public.profiles set notify_limit = false, notify_late = false, notify_done = false, notify_shop = false where user_id = '11111111-1111-1111-1111-111111111111';
insert into public.push_devices (endpoint, user_id, p256dh, auth) select 'https://web.push.apple.com/a', '11111111-1111-1111-1111-111111111111', rpad('B', 87, 'x'), rpad('', 22, 'y');

select pg_temp.tell('limit', '2026-12-23 08:00-05', 'Lamp', 80), pg_temp.tell('limit', '2026-12-23 08:01-05', 'Lamp', 100), pg_temp.tell('limit', '2026-12-23 08:01-05', 'Lamp', 100, true);
select pg_temp.tell('done', '2026-12-23 08:00-05', 'Brush'), pg_temp.tell('done', '2026-12-23 08:02-05', 'Vacuum'), pg_temp.tell('week', '2026-12-23 08:00-05');
select is(pg_temp.sent('22:30'), '', 'nothing at night');
select is(pg_temp.sent('06:59'), '', 'nor before the morning');
select is(pg_temp.sent('09:00'), 'done, done, limit 100', 'two at most, and the limit apart: once, the most serious');
select is(pg_temp.sent('09:15'), '', 'none is sent twice, and the third waits');
select is(pg_temp.sent('07:30', '2026-12-24'), 'week', 'until the next day');
select pg_temp.tell('week', '2026-12-20 08:00-05');
select is(pg_temp.sent('09:00', '2026-12-25'), '', 'what is more than a day old is not news');

select pg_temp.tell('done', '2026-12-26 08:00-05', 'Brush');
update public.notices set seen_at = now() where pushed_at is null;
select is(pg_temp.sent('09:00', '2026-12-26'), '', 'nor is what was seen in the app');
select pg_temp.tell('limit', '2026-12-26 08:00-05', 'Lamp', 80);
update public.product_tests set stopped_on = '2026-12-26' where id = pg_temp.id('tLamp');
select is(pg_temp.sent('09:00', '2026-12-26'), '', 'nor the limit of a test that was already stopped');
select pg_temp.tell('late', '2026-12-26 08:00-05', p_n => 2);
select is(pg_temp.sent('09:00', '2026-12-26'), '', 'nor orders that were already confirmed');
insert into public.orders (id, user_id, product_id, units, amount_minor, state, placed_on, shipped_on) values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111', pg_temp.id('Lamp'), 1, 1000, 'shipped', '2026-12-10', '2026-12-20');
select is(pg_temp.sent('09:00', '2026-12-26'), 'late 2', 'while one waits, they are');

select pg_temp.tell('shop', '2026-12-26 08:00-05', p_n => 1);
select is(pg_temp.sent('09:00', '2026-12-26'), '', 'nor a sale of the shop that was already answered');
insert into public.shop_orders (user_id, shop_order, number, name, day, updated_at, heard_at, currency, state, state_day, lines, waits)
values ('11111111-1111-1111-1111-111111111111', '1', 1001, '1001', '2026-12-25', '2026-12-25 10:00-05', '2026-12-25 10:00-05', 'COP', 'placed', '2026-12-25', '[]', 'product');
select is(pg_temp.sent('09:00', '2026-12-26'), 'shop 1', 'while it waits, it is');
-- The two of the day were sent.
insert into public.entitlements (user_id, granted, granted_note) values ('11111111-1111-1111-1111-111111111111', true, 'test') on conflict (user_id) do update set granted = true;
insert into public.shops (user_id, last_at) values ('11111111-1111-1111-1111-111111111111', '2026-12-27 08:00-05');
update public.notices set seen_at = now() where pushed_at is null;
insert into public.notices (user_id, key, kind, day, n, created_at) values ('11111111-1111-1111-1111-111111111111', 'shop-stopped:x', 'shop', '2026-12-27', 0, '2026-12-27 08:10-05');
select is(pg_temp.sent('08:20', '2026-12-27'), '', 'nor that the shop is silent when it is not any more');
update public.shops set last_at = '2026-12-10 08:00-05';
select is(pg_temp.sent('08:30', '2026-12-27'), 'shop 0', 'while it is, it is sent');
delete from public.shops;

-- Names and amounts leave the database only for who asked to see them.
update public.product_tests set stopped_on = null where id = pg_temp.id('tLamp');
insert into public.ledger_entries (id, user_id, type, day, amount_minor, currency, main_minor, product_id) values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'ad_spend', '2026-12-22', 170000, 'COP', 170000, pg_temp.id('Lamp'));
select pg_temp.tell('limit', '2026-12-27 08:00-05', 'Lamp', 80);
select results_eq($$ select name, spent, loss_limit, details from public.take_pushes('2026-12-27 09:00-05') $$, $$ values (null::text, null::bigint, null::bigint, false) $$, 'without asking, no name and no amount');
update public.profiles set notify_details = true, quiet_from = '08:00', quiet_to = '12:00' where user_id = '11111111-1111-1111-1111-111111111111';
select pg_temp.tell('limit', '2026-12-28 07:00-05', 'Lamp', 100);
select is(pg_temp.sent('09:00', '2026-12-28'), '', 'the quiet hours are the ones the person chose');
select results_eq($$ select name, spent, loss_limit, details from public.take_pushes('2026-12-28 12:00-05') $$, $$ values ('Lamp', 170000::bigint, 200000::bigint, true) $$, 'asking for them, both');

-- It is written at night, and by the morning the person has raised the limit.
update public.profiles set notify_limit = true, quiet_from = '21:00', quiet_to = '07:00' where user_id = '11111111-1111-1111-1111-111111111111';
update public.product_tests set loss_limit = 170000 where id = pg_temp.id('tLamp');
select private.make_notices('11111111-1111-1111-1111-111111111111', '2026-12-29 22:00-05');
update public.notices set created_at = '2026-12-29 22:00-05' where pushed_at is null;
update public.product_tests set loss_limit = 900000 where id = pg_temp.id('tLamp');
select is(pg_temp.sent('09:00', '2026-12-30'), '', 'a limit that is no longer reached is not sent');

-- What fails for one person doesn't leave the others without theirs.
alter table public.product_tests drop constraint product_tests_days;
insert into public.products (id, user_id, name) values (pg_temp.id('Broken'), '22222222-2222-2222-2222-222222222222', 'Broken');
insert into public.product_tests (id, user_id, product_id, loss_limit, daily, started_on, ads_complete_to, verdict, snapshot)
values (pg_temp.id('tBroken'), '22222222-2222-2222-2222-222222222222', pg_temp.id('Broken'), 200000, 1, '2026-12-22', 'infinity', 'test', '{}');
insert into public.push_devices (endpoint, user_id, p256dh, auth) values ('https://web.push.apple.com/broken', '22222222-2222-2222-2222-222222222222', rpad('B', 87, 'x'), rpad('', 22, 'y'));
select pg_temp.tell('done', '2026-12-31 08:00-05', 'Still');
select lives_ok($$ create temp table went as select pg_temp.sent('09:00', '2026-12-31') as said $$, 'someone with data that can not be read does not stop the rest');
select alike((select said from went), '%done%', 'who get what was waiting for them');

-- An answer has room for 1,000: whoever has many tests waits, and nobody is left without theirs.
delete from public.notices;
delete from public.push_devices where endpoint like '%broken';
select pg_temp.tell('limit', '2027-01-04 08:00-05', 'Many' || n, 100) from generate_series(1, 8) n;
update public.profiles set notify_limit = false where user_id = '11111111-1111-1111-1111-111111111111';
create temp table rounds as select 1 as round, count(*)::int as many from public.take_pushes('2027-01-04 09:00-05');
insert into rounds select 2, count(*)::int from public.take_pushes('2027-01-04 09:15-05');
insert into rounds select 3, count(*)::int from public.take_pushes('2027-01-04 09:30-05');
select is((select string_agg(many::text, ', ' order by round) from rounds), '5, 3, 0', 'five limits at a time, and the rest fifteen minutes later');
insert into public.invitations (email) select 'crowd-' || n || '@example.com' from generate_series(1, 60) n;
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
select pg_temp.id('crowd' || n), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'crowd-' || n || '@example.com', '{}', '{}' from generate_series(1, 60) n;
insert into public.push_devices (endpoint, user_id, p256dh, auth)
select 'https://web.push.apple.com/crowd-' || n || '-' || d, pg_temp.id('crowd' || n), rpad('B', 87, 'x'), rpad('', 22, 'y') from generate_series(1, 60) n, generate_series(1, 10) d;
insert into public.notices (user_id, key, kind, day, created_at)
select pg_temp.id('crowd' || n), 'week:' || k, 'week', '2026-12-28', '2027-01-04 09:40-05' from generate_series(1, 60) n, generate_series(1, 2) k;
truncate rounds;
insert into rounds select 1, count(*)::int from public.take_pushes('2027-01-04 09:45-05');
insert into rounds select 2, count(*)::int from public.take_pushes('2027-01-04 10:00-05');
select cmp_ok((select many from rounds where round = 1), '<=', 1000, 'no answer is longer than what fits');
select is((select sum(many)::int from rounds), 1200, 'and the next one has everything that was left');
select is((select count(*)::int from public.notices where pushed_at is null), 0, 'so none is lost');

-- Without the owner's keys nothing is asked to anyone.
delete from vault.secrets where name in ('push_url', 'push_secret');
select lives_ok($$ select private.send_pushes() $$, 'without its keys it does nothing');
select is((select count(*)::int from cron.job where jobname = 'push' and schedule = '*/15 * * * *'), 1, 'and it looks every fifteen minutes');

select * from finish();
rollback;
