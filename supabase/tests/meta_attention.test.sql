-- What Meta says counts for the limit of a test before the day is over, and the person is told when nothing more comes from it.
begin;

create extension if not exists pgtap with schema extensions;

select plan(37);
-- Whoever runs this may have connected Meta, or a device, in the local database. All of it is undone at the end.
delete from public.meta_links;
delete from public.push_devices;

insert into public.invitations (email) values ('user-a@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}');
insert into public.entitlements (user_id, granted, granted_note) values ('11111111-1111-1111-1111-111111111111', true, 'test');
insert into public.products (id, user_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Lámpara de luna'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Rodillo');
insert into public.product_tests (id, user_id, product_id, loss_limit, daily, started_on, verdict, snapshot) values
  ('bbbbbbbb-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001', 100000, 20000, '2025-12-05', 'test', '{}');

create function pg_temp.a() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
create function pg_temp.at(p_at text) returns timestamptz language sql as $$ select (p_at || ' America/Bogota')::timestamptz $$;
/** What Meta says of an ad: day and amount, one after another. */
create function pg_temp.ad(p_id text, p_name text, variadic p_days text[]) returns jsonb language sql as $$
  select jsonb_build_object('id', p_id, 'name', p_name, 'days', jsonb_agg(jsonb_build_object('day', split_part(d, ' ', 1), 'amount', split_part(d, ' ', 2)::bigint, 'chats', 0, 'clicks', 0))) from unnest(p_days) d;
$$;
create function pg_temp.read(p_at text, p_stopped boolean, variadic p_ads jsonb[]) returns void language sql as $$
  select public.take_meta(pg_temp.a(), '77', pg_temp.at(p_at), p_stopped, (select jsonb_agg(a) from unnest(p_ads) a));
$$;
create function pg_temp.limits(p_day date) returns text language sql as $$
  select coalesce(string_agg(r.n || case when r.guessed then ' guessed' else '' end, ', ' order by r.guessed, r.n), '') from private.limits_reached(pg_temp.a(), p_day) r;
$$;
/** What there is to tell at some hour, of all that was ever told about Meta. */
create function pg_temp.told(p_at text) returns text language plpgsql as $$
begin
  perform private.make_meta_notice(pg_temp.a(), pg_temp.at(p_at));
  return (select coalesce(string_agg(n.kind || ' ' || to_char(n.day, 'DD') || coalesce(' ' || n.n, ''), ', ' order by n.created_at, n.kind), '') from public.notices n where n.user_id = pg_temp.a() and n.kind like 'meta%');
end;
$$;
create function pg_temp.sent(p_at text) returns text language sql as $$
  select coalesce(string_agg(concat_ws(' ', s.kind, s.n, s.spent), ', ' order by s.kind), '') from public.take_pushes(pg_temp.at(p_at)) s;
$$;

-- Its answer, `ok`, would be read as one more test.
do $$ begin perform public.meta_turn(pg_temp.a(), 'key'); end $$;
select public.save_meta_key(pg_temp.a(), 'a-made-up-key-of-meta-01', null);
select public.choose_meta(pg_temp.a(), '77', 'Mi cuenta', 'COP', 'America/Bogota');
update public.meta_links set since = '2025-12-01';

-- The limit.
select pg_temp.read('2025-12-07 10:00', false, pg_temp.ad('1', 'Luna', '2025-12-05 40000', '2025-12-06 30000', '2025-12-07 12000'));
select is(pg_temp.limits('2025-12-07'), '', 'an ad that nobody has said what it is counts for no test');
update public.meta_ads set place = 'product', product_id = 'aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.read('2025-12-07 10:20', false, pg_temp.ad('1', 'Luna', '2025-12-05 40000', '2025-12-06 30000', '2025-12-07 12000'));
select is((select sum(main_minor)::integer from public.ledger_entries where user_id = pg_temp.a()), 70000, 'what is over is in the accounts');
select is(pg_temp.limits('2025-12-07'), '80, 80 guessed', 'and with what goes of today it is close to the limit');
select pg_temp.read('2025-12-10 10:00', false, pg_temp.ad('1', 'Luna', '2025-12-07 12000'));
select is(pg_temp.limits('2025-12-10'), '80, 80 guessed', 'the days that Meta says had no ads are not guessed');
select is(pg_temp.limits('2025-12-12'), '80, 80 guessed, 100 guessed', 'the ones it has said nothing of are');
select pg_temp.read('2025-12-12 10:00', false, pg_temp.ad('1', 'Luna', '2025-12-12 17999'));
select is(pg_temp.limits('2025-12-12'), '80, 80 guessed', 'one peso less than the limit is not the limit');
select pg_temp.read('2025-12-12 11:00', false, pg_temp.ad('1', 'Luna', '2025-12-12 18000'));
select is(pg_temp.limits('2025-12-12'), '80, 100, 80 guessed, 100 guessed', 'today can reach it');
insert into public.push_devices (endpoint, user_id, p256dh, auth) select 'https://web.push.apple.com/a', pg_temp.a(), rpad('B', 87, 'x'), rpad('', 22, 'y');
update public.profiles set notify_details = true, notify_limit = false, notify_late = false, notify_week = false where user_id = pg_temp.a();
insert into public.notices (user_id, key, kind, test_id, day, n, created_at) values (pg_temp.a(), 'limit:100', 'limit', 'bbbbbbbb-0000-0000-0000-000000000001', '2025-12-12', 100, pg_temp.at('2025-12-12 11:05'));
select is(pg_temp.sent('2025-12-12 11:10'), 'limit 100 100000', 'the phone says the same figure as the screen');
insert into public.ledger_entries (id, user_id, type, day, amount_minor, currency, main_minor, product_id)
values (gen_random_uuid(), pg_temp.a(), 'ad_spend', '2025-12-12', 5000, 'COP', 5000, 'aaaaaaaa-0000-0000-0000-000000000001');
select is(pg_temp.limits('2025-12-12'), '80, 100, 80 guessed, 100 guessed', 'what they write of today is a part of it: it is not added, and it hides nothing');
insert into public.ledger_entries (id, user_id, type, day, amount_minor, currency, main_minor, product_id)
values (gen_random_uuid(), pg_temp.a(), 'ad_spend', '2025-12-12', 12999, 'COP', 12999, 'aaaaaaaa-0000-0000-0000-000000000001');
select is(pg_temp.limits('2025-12-12'), '80, 80 guessed', 'when they write almost the same, theirs is what counts');
update public.product_tests set stopped_on = '2025-12-12';
delete from public.notices;

-- An ad that waits for an answer.
select is(pg_temp.told('2025-12-12 12:00'), '', 'with everything answered there is nothing to tell');
select pg_temp.read('2025-12-12 12:10', false, pg_temp.ad('2', 'Promo', '2025-12-12 1000'), pg_temp.ad('3', 'Otra', '2025-12-12 1000'), pg_temp.ad('4', 'Nada', '2025-12-12 0'));
update public.meta_ads set seen_at = pg_temp.at('2025-12-12 12:10') where meta_ad in ('2', '3', '4');
select is(pg_temp.told('2025-12-12 12:20'), 'meta_ads 12 2', 'those that took money and wait are told together');
update public.meta_ads set seen_at = pg_temp.at('2025-12-12 13:00') where meta_ad = '4';
update public.meta_days set amount_minor = 500, main_minor = 500 where meta_ad = '4';
select is(pg_temp.told('2025-12-12 13:10'), 'meta_ads 12 2', 'once a day at most');
select is(pg_temp.told('2025-12-13 09:00'), 'meta_ads 12 2, meta_ads 13 3', 'and the next day if there is a new one');
select is(pg_temp.told('2025-12-14 09:00'), 'meta_ads 12 2, meta_ads 13 3', 'not again for the same ones');
select is(pg_temp.sent('2025-12-14 08:50'), 'meta_ads 3', 'it goes to the phone while some ad waits');
update public.notices set pushed_at = null;
update public.meta_ads set place = 'out' where place is null;
select is(pg_temp.sent('2025-12-14 08:55'), '', 'and not when none does');
delete from public.notices;

-- The key.
update public.meta_links set key_ends_on = '2025-12-22', read_at = pg_temp.at('2025-12-15 10:00');
select is(pg_temp.told('2025-12-14 10:00'), '', 'eight days before the key ends it is early');
select is(pg_temp.told('2025-12-15 10:00'), 'meta_ends 22', 'a week before, it is told');
select is(pg_temp.told('2025-12-16 10:00'), 'meta_ends 22', 'once');
select public.save_meta_key(pg_temp.a(), 'a-made-up-key-of-meta-02', '2026-02-10');
select is(pg_temp.sent('2025-12-16 09:00'), '', 'with another key, the phone says nothing of the old one');
select is(pg_temp.told('2026-02-04 10:00'), 'meta_ends 22, meta_ends 10, meta_quiet 04', 'each key has its own, and that nothing was read for days is told apart');
delete from public.notices;
update public.meta_links set trouble = 'key', trouble_at = pg_temp.at('2025-12-17 08:00'), key_ends_on = '2025-12-18';
select is(pg_temp.told('2025-12-17 10:00'), 'meta_key 17', 'a key that stopped is told, and not that it ends soon');
select is(pg_temp.told('2025-12-20 10:00'), 'meta_key 17', 'once, however long it takes');
select is(pg_temp.sent('2025-12-17 10:10'), 'meta_key', 'it goes to the phone');
select public.save_meta_key(pg_temp.a(), 'a-made-up-key-of-meta-03', null);
update public.meta_links set read_at = pg_temp.at('2025-12-20 10:00');
update public.notices set pushed_at = null;
select is(pg_temp.sent('2025-12-17 10:20'), '', 'and not once there is another');
update public.meta_links set trouble = 'key', trouble_at = pg_temp.at('2025-12-21 08:00');
select is(pg_temp.told('2025-12-21 10:00'), 'meta_key 17, meta_key 21', 'if that one stops too, it is told again');
delete from public.notices;

-- The account, and silence.
update public.meta_links set trouble = null, trouble_at = null;
select pg_temp.read('2025-12-22 10:00', true, pg_temp.ad('1', 'Luna', '2025-12-22 0'));
select is(pg_temp.told('2025-12-22 10:10'), 'meta_account 22', 'an account that Meta stopped is told');
select pg_temp.read('2025-12-22 13:00', true, pg_temp.ad('1', 'Luna', '2025-12-22 0'));
select is(pg_temp.told('2025-12-22 13:10'), 'meta_account 22', 'once while it is stopped');
select pg_temp.read('2025-12-22 16:00', false, pg_temp.ad('1', 'Luna', '2025-12-22 0'));
select is(pg_temp.told('2025-12-24 15:59'), 'meta_account 22', 'some hours with nothing read are not strange');
select is(pg_temp.told('2025-12-24 16:01'), 'meta_account 22, meta_quiet 24', 'two days are');
select is(pg_temp.told('2025-12-26 16:01'), 'meta_account 22, meta_quiet 24', 'told once');
delete from public.notices;

-- Whoever doesn't want it, or can't have it.
update public.profiles set notify_meta = false;
select is(pg_temp.told('2025-12-26 17:00'), '', 'nothing for whoever turned it off');
update public.profiles set notify_meta = true;
update public.entitlements set granted = false, granted_note = null;
select is(pg_temp.told('2025-12-26 17:00'), '', 'nor without Premium, when it is known why nothing comes');

-- Nobody calls them from outside.
set local role authenticated;
select throws_ok($$ select private.make_meta_notice('11111111-1111-1111-1111-111111111111') $$, '42501', null, 'nobody makes a notice for another');
select throws_ok($$ select * from private.meta_says('11111111-1111-1111-1111-111111111111', now()) $$, '42501', null, 'nor asks how the account of another is');
select lives_ok($$ update public.profiles set notify_meta = false where false $$, 'each one chooses for themselves');
reset role;

select * from finish();
rollback;
