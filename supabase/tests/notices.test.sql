-- notices: what each person is told, once each, and only about their own.
begin;

create extension if not exists pgtap with schema extensions;

select plan(49);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');

create function pg_temp.id(p_name text) returns uuid language sql as $$ select md5(p_name)::uuid $$;
create function pg_temp.test_of(p_name text, p_from date, p_to date default null, p_limit bigint default 200000, p_daily bigint default 35000, p_user uuid default '11111111-1111-1111-1111-111111111111') returns void language sql as $$
  insert into public.products (id, user_id, name) values (pg_temp.id(p_name), p_user, p_name) on conflict do nothing;
  insert into public.product_tests (id, user_id, product_id, loss_limit, daily, started_on, stopped_on, verdict, snapshot)
  values (pg_temp.id(p_name || p_from), p_user, pg_temp.id(p_name), p_limit, p_daily, p_from, p_to, 'test', '{}');
$$;
create function pg_temp.ads(p_name text, p_day date, p_amount bigint) returns void language sql as $$
  insert into public.ledger_entries (id, user_id, type, day, amount_minor, currency, main_minor, product_id)
  values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'ad_spend', p_day, p_amount, 'COP', p_amount, pg_temp.id(p_name));
$$;
create function pg_temp.orders(p_name text, p_many integer, p_state text, p_placed date) returns void language sql as $$
  insert into public.orders (id, user_id, product_id, units, amount_minor, state, placed_on, shipped_on, delivered_on, returned_on, cancelled_on)
  select gen_random_uuid(), '11111111-1111-1111-1111-111111111111', pg_temp.id(p_name), 1, 100000, p_state, p_placed, case when p_state <> 'cancelled' then p_placed + 1 end,
    case when p_state = 'delivered' then p_placed + 4 end, case when p_state = 'returned' then p_placed + 5 end, case when p_state = 'cancelled' then p_placed end
  from generate_series(1, p_many);
$$;
-- Wednesday 23 December, ten in the morning in Bogotá, unless it says otherwise.
create function pg_temp.look(p_now timestamptz default '2026-12-23 15:00+00') returns void language sql as $$
  select private.make_notices('11111111-1111-1111-1111-111111111111', p_now), private.make_shop_notice('11111111-1111-1111-1111-111111111111', p_now);
$$;
create view pg_temp.mine as select * from public.notices where user_id = '11111111-1111-1111-1111-111111111111';
create function pg_temp.said(p_kind text) returns text language sql as $$
  select coalesce(string_agg(concat_ws(' ', p.name, n.n, case when n.guessed then 'guessed' end), ', ' order by p.name, n.n, n.guessed), '')
  from pg_temp.mine n
  left join public.product_tests t on t.user_id = n.user_id and t.id = n.test_id
  left join public.products p on p.user_id = t.user_id and p.id = t.product_id
  where n.kind = p_kind;
$$;

-- The limit of a test.
select pg_temp.test_of('near', '2026-12-20');
select pg_temp.ads('near', '2026-12-20', 60000), pg_temp.ads('near', '2026-12-21', 60000), pg_temp.ads('near', '2026-12-22', 45000);
select pg_temp.test_of('over', '2026-12-22');
select pg_temp.ads('over', '2026-12-22', 200000);
select pg_temp.test_of('silent', '2026-12-17');
select pg_temp.ads('silent', '2026-12-17', 30000);
select pg_temp.test_of('early', '2026-12-22');
select pg_temp.ads('early', '2026-12-22', 10000), pg_temp.ads('early', '2026-12-01', 500000);
select pg_temp.look();
select is(pg_temp.said('limit'), 'near 80, over 100, silent 100 guessed', 'it warns near the limit and at the limit, and the days with nothing written count as planned');
select pg_temp.look();
select is((select count(*)::int from pg_temp.mine), 3, 'looking again tells nothing twice');
select pg_temp.ads('near', '2026-12-23', 40000);
select pg_temp.look();
select is(pg_temp.said('limit'), 'near 80, near 100, over 100, silent 100 guessed', 'reaching it is told after being near');
update public.product_tests set loss_limit = 240000 where id = pg_temp.id('over2026-12-22');
select pg_temp.look();
select is(pg_temp.said('limit'), 'near 80, near 100, over 80, silent 100 guessed', 'with the limit raised it is told again when it gets near, and that it reached the old one is no longer said');
select pg_temp.ads('silent', d::date, 35000) from generate_series(date '2026-12-18', date '2026-12-22', interval '1 day') d;
select pg_temp.look();
select is(pg_temp.said('limit'), 'near 80, near 100, over 80, silent 100, silent 100 guessed', 'a guess does not stop the real one');

-- What stops being true is told again if it happens again.
select pg_temp.test_of('forgets', '2026-12-17', null, 210000);
select pg_temp.look();
select alike(pg_temp.said('limit'), '%forgets 100 guessed%', 'six days with nothing written may have reached the limit');
select pg_temp.ads('forgets', d::date, 11000) from generate_series(date '2026-12-17', date '2026-12-22', interval '1 day') d;
select pg_temp.look();
select unalike(pg_temp.said('limit'), '%forgets%', 'once they are written, it is not said any more');
select pg_temp.look('2026-12-28 15:00+00');
select alike(pg_temp.said('limit'), '%forgets 100 guessed%', 'and five more days with nothing are told again');
update public.product_tests set ads_complete_to = '2026-12-27' where id = pg_temp.id('forgets2026-12-17');
select pg_temp.look('2026-12-28 15:00+00');
select unalike(pg_temp.said('limit'), '%forgets%', 'not if the person says that those days had no ads');
select pg_temp.ads('forgets', '2026-12-28', 350000);
select pg_temp.look('2026-12-28 16:00+00');
insert into public.ledger_entries (id, user_id, type, day, amount_minor, currency, main_minor, product_id, reverses)
select gen_random_uuid(), user_id, type, day, -amount_minor, currency, -main_minor, product_id, id from public.ledger_entries where product_id = pg_temp.id('forgets') and amount_minor = 350000;
select pg_temp.look('2026-12-28 17:00+00');
select unalike(pg_temp.said('limit'), '%forgets%', 'nor after correcting an amount that was wrong');

-- A test whose result is known.
select pg_temp.test_of('closed', '2026-12-01', '2026-12-10');
select pg_temp.orders('closed', 8, 'delivered', '2026-12-02'), pg_temp.orders('closed', 1, 'returned', '2026-12-02'), pg_temp.orders('closed', 1, 'shipped', '2026-12-03'), pg_temp.orders('closed', 5, 'cancelled', '2026-12-03');
select pg_temp.test_of('open', '2026-12-01', '2026-12-10');
select pg_temp.orders('open', 8, 'delivered', '2026-12-02'), pg_temp.orders('open', 2, 'shipped', '2026-12-04'), pg_temp.orders('open', 30, 'delivered', '2026-12-12');
select pg_temp.test_of('old', '2026-11-10', '2026-11-23');
select pg_temp.orders('old', 2, 'shipped', '2026-11-12');
select pg_temp.test_of('today', '2026-12-20', '2026-12-23');
select pg_temp.look();
select is(pg_temp.said('done'), 'closed, old', 'it is known with nine of every ten closed, or after thirty days, and never on the day it stopped');
select pg_temp.look('2026-12-24 15:00+00');
select is(pg_temp.said('done'), 'closed, old, today', 'the next day it is');
select pg_temp.test_of('open', '2026-12-04');
select pg_temp.look();
select is(pg_temp.said('done'), 'closed, old, open, today', 'an order of the day the next test began is of that one');

-- Orders that take long.
select is((select n from pg_temp.mine where kind = 'late'), 5, 'the orders that take long are told together');
select pg_temp.orders('closed', 1, 'shipped', '2026-12-17');
select pg_temp.look();
select is((select count(*)::int from pg_temp.mine where kind = 'late'), 1, 'one that left five days ago is not among them yet');
select pg_temp.look('2026-12-24 15:00+00');
select results_eq($$ select n from pg_temp.mine where kind = 'late' order by day $$, $$ values (5), (6) $$, 'when one more takes long they are told again');
update public.orders set state = 'delivered', delivered_on = '2026-12-23' where placed_on = '2026-12-17';
select pg_temp.look('2026-12-24 15:00+00');
select is((select count(*)::int from pg_temp.mine where kind = 'late'), 2, 'and not when one of them arrives');

-- A shop with something for the person: a sale that waits for an answer, or one that never came.
create function pg_temp.heard(p_number integer, p_waits text, p_at timestamptz) returns void language sql as $$
  insert into public.shop_orders (user_id, shop_order, number, name, day, updated_at, currency, state, state_day, lines, waits, is_new, heard_at)
  values ('11111111-1111-1111-1111-111111111111', p_number::text, p_number, p_number::text, '2026-12-20', p_at, 'COP', 'placed', '2026-12-20', '[]', p_waits, true, p_at);
$$;
create function pg_temp.told_shop() returns text language sql as $$ select coalesce(string_agg(day || ' ' || n, ', ' order by day, n), '') from pg_temp.mine where kind = 'shop'; $$;
insert into public.shops (user_id, since) values ('11111111-1111-1111-1111-111111111111', '2026-12-01');
select pg_temp.heard(1001, null, '2026-12-23 09:00+00');
select pg_temp.look();
select is(pg_temp.told_shop(), '', 'a shop with nothing to ask is not told');
select pg_temp.heard(1002, 'product', '2026-12-23 14:00+00'), pg_temp.heard(1003, 'same', '2026-12-23 14:00+00'), pg_temp.heard(1004, 'currency', '2026-12-23 14:00+00');
select pg_temp.look();
select is(pg_temp.told_shop(), '2026-12-23 2', 'what waits for an answer is told together, and what is in dollars has none to give');
select pg_temp.heard(1005, 'product', '2026-12-23 16:00+00');
select pg_temp.look('2026-12-23 17:00+00');
select is(pg_temp.told_shop(), '2026-12-23 2', 'once a day at most');
select pg_temp.look('2026-12-24 15:00+00');
select is(pg_temp.told_shop(), '2026-12-23 2, 2026-12-24 3', 'the next day, with the new one');
select pg_temp.look('2026-12-25 15:00+00');
select is(pg_temp.told_shop(), '2026-12-23 2, 2026-12-24 3', 'and not again for the same ones');
update public.shop_orders set waits = null where user_id = '11111111-1111-1111-1111-111111111111';
select pg_temp.heard(1008, null, '2026-12-25 16:00+00');
select pg_temp.look('2026-12-25 19:00+00');
select is(pg_temp.told_shop(), '2026-12-23 2, 2026-12-24 3', 'a hole in the row may still be on its way');
select pg_temp.look('2026-12-25 21:00+00');
select is(pg_temp.told_shop(), '2026-12-23 2, 2026-12-24 3, 2026-12-25 2', 'four hours later those sales are missing');
select pg_temp.look('2026-12-26 21:00+00');
select is(pg_temp.told_shop(), '2026-12-23 2, 2026-12-24 3, 2026-12-25 2', 'which is told once');
select pg_temp.heard(1010, null, '2026-12-26 22:00+00');
update public.profiles set notify_shop = false where user_id = '11111111-1111-1111-1111-111111111111';
select pg_temp.look('2026-12-27 21:00+00');
select is(pg_temp.told_shop(), '2026-12-23 2, 2026-12-24 3, 2026-12-25 2', 'and not if they do not want to know');
update public.profiles set notify_shop = true where user_id = '11111111-1111-1111-1111-111111111111';
select pg_temp.look('2026-12-27 21:00+00');
select is(pg_temp.told_shop(), '2026-12-23 2, 2026-12-24 3, 2026-12-25 2, 2026-12-27 3', 'one more that is missing is news');
update public.shops set since = '2026-12-28 00:00+00' where user_id = '11111111-1111-1111-1111-111111111111';
select pg_temp.heard(7, null, '2026-12-28 10:00+00'), pg_temp.heard(9, null, '2026-12-28 10:00+00');
select pg_temp.look('2026-12-28 21:00+00');
select is(pg_temp.told_shop(), '2026-12-23 2, 2026-12-24 3, 2026-12-25 2, 2026-12-27 3, 2026-12-28 1', 'and the numbers of another shop begin again');

-- Or nothing comes any more. Shopify doesn't tell when it deletes a notice, and then no number is missing either.
delete from public.notices where kind = 'shop';
delete from public.shop_orders;
insert into public.entitlements (user_id, granted, granted_note) values ('11111111-1111-1111-1111-111111111111', true, 'test') on conflict (user_id) do update set granted = true;
update public.shops set since = '2026-12-01', last_at = '2026-12-10 12:00+00';
select pg_temp.look('2026-12-17 11:00+00');
select is(pg_temp.told_shop(), '', 'some days with no sale are nothing strange');
select pg_temp.look('2026-12-17 13:00+00'), pg_temp.look('2026-12-19 13:00+00');
select is(pg_temp.told_shop(), '2026-12-17 0', 'a whole week is told, once');
update public.shops set last_at = '2026-12-19 14:00+00';
select pg_temp.heard(1, 'product', '2026-12-19 14:00+00');
select pg_temp.look('2026-12-19 15:00+00');
select pg_temp.heard(2, 'product', '2026-12-19 16:00+00');
update public.shops set last_at = '2026-12-19 16:00+00', refused_at = '2026-12-19 17:00+00';
select pg_temp.look('2026-12-19 18:00+00');
select is(pg_temp.told_shop(), '2026-12-17 0, 2026-12-19 0, 2026-12-19 1', 'so is another key, which lets nothing in');
select pg_temp.look('2026-12-20 15:00+00');
select is(pg_temp.told_shop(), '2026-12-17 0, 2026-12-19 0, 2026-12-19 1, 2026-12-20 2', 'and it does not hide a sale that nobody was told about');
update public.shops set last_at = '2026-12-10 12:00+00', refused_at = null;
update public.entitlements set granted = false where user_id = '11111111-1111-1111-1111-111111111111';
delete from public.notices where kind = 'shop';
delete from public.shop_orders;
select pg_temp.look('2026-12-21 15:00+00');
select is(pg_temp.told_shop(), '', 'without premium nothing comes, and it is known why');
-- Told on days that haven't come yet, so they would go before anything else.
delete from public.notices where kind = 'shop';
delete from public.shops;

-- The week, only for who asks.
select is(pg_temp.said('week'), '', 'the week is not told unless it is asked for');
update public.profiles set notify_week = true, notify_limit = false where user_id = '11111111-1111-1111-1111-111111111111';
select pg_temp.look();
select is((select day from pg_temp.mine where kind = 'week'), date '2026-12-14', 'then it is the last whole one');
select pg_temp.look('2027-02-10 15:00+00');
select is((select count(*)::int from pg_temp.mine where kind = 'week'), 1, 'and only if something was written in it');
select pg_temp.test_of('quiet', '2026-12-22');
select pg_temp.ads('quiet', '2026-12-22', 200000);
select pg_temp.look();
select unalike(pg_temp.said('limit'), '%quiet%', 'a kind turned off is not written');

-- Which day it is depends on where the person is.
select is(private.local_time(null, '2026-12-24 04:00+00'), timestamp '2026-12-23 23:00', 'without a time zone it is the hour in Bogotá');
select is(private.local_time('Asia/Tokyo', '2026-12-23 20:00+00'), timestamp '2026-12-24 05:00', 'with one, the hour there');
select is(private.local_time('Not/AZone', '2026-12-24 04:00+00'), timestamp '2026-12-23 23:00', 'and with one that does not exist, the hour in Bogotá');

-- Each person, their own.
set local role anon;
select throws_ok($$ select * from public.read_notices() $$, '42501', null, 'anon cannot ask for notices');
select throws_ok($$ select * from public.notices $$, '42501', null, 'nor read them');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
select is((select count(*)::int from public.read_notices()), 0, 'B has none');
select throws_ok($$ select private.make_notices('11111111-1111-1111-1111-111111111111') $$, '42501', null, 'and makes none for someone else');
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
select cmp_ok((select count(*)::int from public.read_notices()), '>', 10, 'A reads theirs');
select is((select kind from public.read_notices() limit 1), 'limit', 'the limit of a test goes before what was written at the same moment');
select lives_ok($$ update public.notices set seen_at = now() where seen_at is null $$, 'and says they saw them');
select throws_ok($$ update public.notices set n = 1 $$, '42501', null, 'and changes nothing else');

-- As many entries as anyone could write, each as big as they can be. The last one, because deleting them here is slow.
reset role;
select pg_temp.test_of('huge', '2026-12-17', null, 210000);
insert into public.ledger_entries (id, user_id, type, day, amount_minor, currency, main_minor, product_id)
select gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'ad_spend', '2026-12-20', 1000000000000, 'COP', 1000000000000, pg_temp.id('huge') from generate_series(1, 93000);
select lives_ok($$ select pg_temp.look('2026-12-28 17:00+00') $$, 'no total is too big to compare');

select * from finish();
rollback;
