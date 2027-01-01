-- What Meta says that each ad spent: who may bring it, what waits for an answer, and what it does to the accounts.
begin;

create extension if not exists pgtap with schema extensions;

select plan(98);
-- Whoever runs this may have connected Meta in the local database. All of it is undone at the end.
delete from public.meta_links;

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
insert into public.entitlements (user_id, granted, granted_note) values ('11111111-1111-1111-1111-111111111111', true, 'test');
insert into public.products (id, user_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Lámpara  de luna'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Rodillo'),
  ('aaaaaaaa-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222222', 'Ajeno');
insert into public.campaigns (id, user_id, product_id, channel) values
  ('bbbbbbbb-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001', 'whatsapp'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000002', 'shop');
insert into public.ads (user_id, campaign_id, number, angle, text, title, proposed)
select '11111111-1111-1111-1111-111111111111', c.id::uuid, a.number, a.angle, 'Texto', 'Título', 'Texto'
from (values ('bbbbbbbb-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002')) c (id), (values (1, 'problem'), (2, 'seen')) a (number, angle);
insert into public.product_tests (id, user_id, product_id, loss_limit, daily, started_on, verdict, snapshot) values
  ('bbbbbbbb-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001', 100000, 20000, '2025-12-05', 'test', '{}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000002', 100000, 20000, '2025-12-08', 'test', '{}');

create function pg_temp.sign_in(p_user text) returns text language sql as $$
  select set_config('request.jwt.claims', case when p_user = '' then '' else json_build_object('sub', p_user, 'role', 'authenticated')::text end, true);
$$;
create function pg_temp.a() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
create function pg_temp.lamp() returns uuid language sql as $$ select 'aaaaaaaa-0000-0000-0000-000000000001'::uuid $$;
create function pg_temp.roller() returns uuid language sql as $$ select 'aaaaaaaa-0000-0000-0000-000000000002'::uuid $$;
/** What Meta says of an ad: day, amount, chats and clicks, one after another. */
create function pg_temp.ad(p_id text, p_name text, variadic p_days text[]) returns jsonb language sql as $$
  select jsonb_build_object('id', p_id, 'name', p_name, 'days', jsonb_agg(jsonb_build_object('day', split_part(d, ' ', 1), 'amount', split_part(d, ' ', 2)::bigint, 'chats', split_part(d, ' ', 3)::integer, 'clicks', split_part(d, ' ', 4)::integer))) from unnest(p_days) d;
$$;
/** A reading, as the function that asks Meta passes it on. The hour is the one of Bogotá. */
create function pg_temp.read(p_at text, variadic p_ads jsonb[]) returns void language sql security definer as $$
  select public.take_meta('11111111-1111-1111-1111-111111111111', '77', (p_at || ' America/Bogota')::timestamptz, false, (select jsonb_agg(a) from unnest(p_ads) a));
$$;
/** The ads in the accounts of a product, day by day, without what was corrected. */
create function pg_temp.book(p_product uuid) returns text language sql as $$
  select string_agg(to_char(b.day, 'DD') || ' ' || b.sum, ', ' order by b.day) from (
    select e.day, sum(e.main_minor) from public.ledger_entries e where e.type = 'ad_spend' and e.product_id is not distinct from p_product group by e.day having sum(e.main_minor) <> 0
  ) b;
$$;
create function pg_temp.lines() returns bigint language sql as $$ select count(*) from public.ledger_entries; $$;
create function pg_temp.pending() returns text language sql as $$ select string_agg(coalesce(p.name, 'none') || ' ' || to_char(m.day, 'DD') || ' ' || m.main_minor, ', ' order by p.name, m.day) from public.meta_pending() m left join public.products p on p.id = m.product_id; $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'America/Bogota')::date $$;
/** The days that Meta hasn't closed and says nothing of yet, counted from today. */
create function pg_temp.waits() returns text language sql as $$
  select string_agg(p.name || ' ' || (m.day - pg_temp.today()), ', ' order by p.name, m.day) from public.meta_pending() m join public.products p on p.id = m.product_id where m.main_minor = 0;
$$;
create function pg_temp.apart() returns text language sql as $$ select string_agg(to_char(m.day, 'DD') || ' ' || m.meta_minor || ' ' || m.noted_minor, ', ' order by m.day) from public.meta_apart() m; $$;
create function pg_temp.totals(p_campaign text) returns text language sql as $$
  select string_agg(a.number || ': ' || coalesce(a.spent_minor || ' ' || a.contacts || ' ' || to_char(a.counted_on, 'DD'), '-'), ', ' order by a.number) from public.ads a where a.campaign_id = p_campaign::uuid;
$$;
create function pg_temp.complete(p_product uuid) returns date language sql as $$ select ads_complete_to from public.product_tests where product_id = p_product; $$;
create function pg_temp.secrets() returns bigint language sql security definer as $$ select count(*) from vault.secrets where description = 'meta'; $$;
create function pg_temp.set(p_what text) returns void language plpgsql security definer as $$ begin execute 'update public.meta_links set ' || p_what; end; $$;

-- The key.
set local role service_role;
select is(public.meta_turn('22222222-2222-2222-2222-222222222222', 'key'), 'premium', 'by itself is for Premium');
select throws_ok($$ select public.save_meta_key('22222222-2222-2222-2222-222222222222', 'a-made-up-key-of-meta-01', null) $$, 'P0001', 'premium_only', 'and so is keeping a key');
select is(public.meta_turn(pg_temp.a(), 'key'), 'ok', 'a key may be tried');
select is(public.meta_turn(pg_temp.a(), 'key'), 'wait', 'but not many at once');
select throws_ok($$ select public.save_meta_key(pg_temp.a(), 'two words that are long enough', null) $$, 'P0001', 'bad_key', 'what is not a key is refused');
select lives_ok($$ select public.save_meta_key(pg_temp.a(), 'a-made-up-key-of-meta-01', '2026-02-05') $$, 'it is kept');
select lives_ok($$ select public.save_meta_key(pg_temp.a(), 'a-made-up-key-of-meta-02', null) $$, 'and changed');
select results_eq($$ select key, account, from_day from public.meta_key(pg_temp.a()) $$, $$ values ('a-made-up-key-of-meta-02', null::text, null::date) $$, 'the server reads it');
select is_empty($$ select * from public.due_meta(10) $$, 'with no account chosen there is nothing to read');
select throws_ok($$ select public.choose_meta(pg_temp.a(), '77', 'Mi cuenta', 'EUR', 'America/Bogota') $$, '23514', null, 'an account in another currency is not kept');
select throws_ok($$ select public.choose_meta(pg_temp.a(), '77/insights', 'Mi cuenta', 'COP', 'America/Bogota') $$, '23514', null, 'nor one that is not a number');
select lives_ok($$ select public.choose_meta(pg_temp.a(), '77', 'Mi cuenta', 'COP', 'America/Bogota') $$, 'the account is chosen');
select ok((select from_day = greatest(private_day.today - 90, date '2025-12-05') and until_day = private_day.today from public.meta_key(pg_temp.a()), (select (now() at time zone 'America/Bogota')::date as today) private_day), 'and read since the first test that is open, 90 days at most');
select is_empty($$ select * from public.due_meta(10) $$, 'not again right after asking');
reset role;
select is(pg_temp.secrets(), 1::bigint, 'the first key is not left behind');
select pg_temp.set($$ asked_at = now() - interval '4 hours', since = '2025-12-01' $$);
set local role service_role;
select results_eq($$ select * from public.due_meta(10) $$, $$ select pg_temp.a() $$, 'hours later it is its turn');
select is_empty($$ select * from public.due_meta(10) $$, 'once');
reset role;

-- Who may do what.
set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');
select throws_ok($$ select * from private.meta_keys $$, '42501', null, 'the table of the keys is closed');
select throws_ok($$ select * from public.meta_key(pg_temp.a()) $$, '42501', null, 'a person does not read a key');
select throws_ok($$ select public.take_meta(pg_temp.a(), '77', now(), false, '[]') $$, '42501', null, 'nor speaks for Meta');
select throws_ok($$ select public.save_meta_key(pg_temp.a(), 'a-made-up-key-of-meta-03', null) $$, '42501', null, 'nor keeps a key that nobody checked');
select throws_ok($$ select public.choose_meta(pg_temp.a(), '78', 'Otra', 'COP', 'America/Bogota') $$, '42501', null, 'nor chooses an account by hand');
select throws_ok($$ select public.meta_turn(pg_temp.a(), 'read') $$, '42501', null, 'nor takes a turn');
select throws_ok($$ select public.stop_meta(pg_temp.a()) $$, '42501', null, 'nor says that a key stopped');
select throws_ok($$ select public.due_meta(1) $$, '42501', null, 'nor asks whose turn it is');
select throws_ok($$ insert into public.meta_days (user_id, meta_ad, day, amount_minor) values (pg_temp.a(), '1', '2025-12-05', 1) $$, '42501', null, 'nor writes what an ad spent');
select ok(not (public.export_my_data() -> 'data')::text ~ 'made-up-key', 'the download has no key');

-- What enters by itself, and what waits.
select lives_ok($$ select pg_temp.read('2025-12-06 02:00', pg_temp.ad('1', 'lámpara de luna, anuncio 1', '2025-12-05 12000 6 20', '2025-12-06 500 0 1'), pg_temp.ad('2', 'Video nuevo', '2025-12-05 4000 1 9')) $$, 'a first reading, two hours after the day ended');
select is(pg_temp.book(pg_temp.lamp()), null, 'nothing is written yet: Meta still changes it');
select is(pg_temp.pending(), 'Lámpara  de luna 05 12000, Lámpara  de luna 06 500', 'but what is known is said');
select results_eq($$ select name, place, product_id, ad_number::integer from public.meta_ads order by meta_ad $$, $$ values ('lámpara de luna, anuncio 1', 'product', pg_temp.lamp(), 1), ('Video nuevo', null, null, null) $$, 'an ad with the name of the app is recognized, and another waits');
select is(pg_temp.totals('bbbbbbbb-0000-0000-0000-000000000001'), '1: 12500 6 06, 2: -', 'what each ad took is up to today; of the other, nothing is known while one waits');
select pg_temp.read('2025-12-06 09:00', pg_temp.ad('1', 'Lámpara de luna, anuncio 1', '2025-12-05 12000 6 20', '2025-12-06 3000 1 5'), pg_temp.ad('2', 'Video nuevo', '2025-12-05 4000 1 9'));
select is(pg_temp.book(pg_temp.lamp()), '05 12000', 'the day that ended is in the accounts');
select is(pg_temp.pending(), 'Lámpara  de luna 06 3000', 'and today is not');
select is((select note from public.ledger_entries), 'Meta', 'the entry says where it came from');
select pg_temp.read('2025-12-06 12:00', pg_temp.ad('1', 'Lámpara de luna, anuncio 1', '2025-12-05 12000 6 20', '2025-12-06 6000 2 9'));
select is(pg_temp.lines(), 1::bigint, 'read again, nothing is written twice');
select pg_temp.read('2025-12-06 10:00', pg_temp.ad('1', 'Lámpara de luna, anuncio 1', '2025-12-06 1 0 0'));
select is(pg_temp.pending(), 'Lámpara  de luna 06 6000', 'an older reading that comes late changes nothing');
select is(pg_temp.complete(pg_temp.lamp()), null, 'while an ad waits, nobody knows if the days are complete');

-- The answer.
select throws_ok($$ select public.place_meta_ads(array['2'], 'product', 'aaaaaaaa-0000-0000-0000-000000000003') $$, '23503', null, 'it has to be a product of theirs');
select throws_ok($$ select public.place_meta_ads(array['2'], 'product') $$, '23514', null, 'and one of them');
select lives_ok($$ select public.place_meta_ads(array['2'], 'product', pg_temp.lamp(), 2) $$, 'the person says which one it is');
select is(pg_temp.book(pg_temp.lamp()), '05 16000', 'and its days enter right away');
select is(pg_temp.lines(), 3::bigint, 'with what was there corrected');
select is(pg_temp.totals('bbbbbbbb-0000-0000-0000-000000000001'), '1: 18000 8 06, 2: 4000 1 06', 'and its total');
select is(pg_temp.complete(pg_temp.lamp()), '2025-12-05', 'now every day that ended is complete');
select lives_ok($$ select public.place_meta_ads(array['2'], 'product', pg_temp.roller(), 1) $$, 'they were wrong');
select is(pg_temp.book(pg_temp.lamp()) || ' / ' || pg_temp.book(pg_temp.roller()), '05 12000 / 05 4000', 'and the money moves');
select is(pg_temp.totals('bbbbbbbb-0000-0000-0000-000000000001'), '1: 18000 8 06, 2: 0 0 06', 'the ad that never went out spent nothing');
select lives_ok($$ select public.place_meta_ads(array['2'], 'none') $$, 'it is of no product');
select is(pg_temp.book(pg_temp.roller()) is null and pg_temp.book(null) = '05 4000', true, 'and it is still money of the business');
select lives_ok($$ select public.place_meta_ads(array['2'], 'out') $$, 'it is of something else');
select is(pg_temp.book(null), null, 'and it is out of the accounts');
select pg_temp.sign_in('22222222-2222-2222-2222-222222222222');
select lives_ok($$ select public.place_meta_ads(array['1'], 'out') $$, 'someone else answers');
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');
select is((select place from public.meta_ads where meta_ad = '1'), 'product', 'and nothing happens to it');

-- A day that Meta changes.
select pg_temp.read('2025-12-07 09:00', pg_temp.ad('1', 'Lámpara de luna, anuncio 1', '2025-12-05 12100 6 20', '2025-12-06 20000 9 30'));
select is(pg_temp.book(pg_temp.lamp()), '05 12100, 06 20000', 'it follows Meta');
select pg_temp.read('2025-12-07 15:00', pg_temp.ad('1', 'Lámpara de luna, anuncio 1', '2025-12-05 12200 6 20', '2025-12-06 20100 9 30'));
select is(pg_temp.book(pg_temp.lamp()), '05 12100, 06 20000', 'but not several times a day');
select pg_temp.read('2025-12-08 09:00', pg_temp.ad('1', 'Lámpara de luna, anuncio 1', '2025-12-05 12200 6 20', '2025-12-06 20100 9 30'));
select is(pg_temp.book(pg_temp.lamp()), '05 12200, 06 20100', 'the next day, yes');
select is(pg_temp.complete(pg_temp.lamp()), '2025-12-07', 'a day with nothing is complete too');
select pg_temp.read('2025-12-09 09:00', pg_temp.ad('1', 'Lámpara de luna, anuncio 1', '2025-12-07 700 0 2'));
select is(pg_temp.book(pg_temp.lamp()), '05 12200, 06 20100, 07 700', 'and if Meta finds something of it later, it enters');

-- What the person corrected.
select public.correct_entry((select e.id from public.ledger_entries e where e.day = '2025-12-07'), 'cccccccc-0000-0000-0000-000000000007', 'ad_spend', '2025-12-07', 900, 'COP', p_product => pg_temp.lamp());
select pg_temp.read('2025-12-11 09:00', pg_temp.ad('1', 'Lámpara de luna, anuncio 1', '2025-12-07 5000 0 2'));
select is(pg_temp.book(pg_temp.lamp()), '05 12200, 06 20100, 07 900', 'what they corrected stays');
select is(pg_temp.apart(), null, 'and isn''t asked again');

-- What the person had written.
select public.add_entry('cccccccc-0000-0000-0000-000000000011', 'ad_spend', '2025-12-11', 10000, 'COP', p_product => pg_temp.lamp());
select public.add_entry('cccccccc-0000-0000-0000-000000000012', 'ad_spend', '2025-12-12', 10000, 'COP', p_product => pg_temp.lamp());
select public.add_entry('cccccccc-0000-0000-0000-000000000013', 'ad_spend', '2025-12-13', 10000, 'COP', p_product => pg_temp.lamp());
select public.add_entry('cccccccc-0000-0000-0000-000000000014', 'ad_spend', '2025-12-14', 9800, 'COP', p_product => pg_temp.lamp());
select public.add_entry('cccccccc-0000-0000-0000-000000000015', 'ad_spend', '2025-12-15', 30000, 'COP');
select pg_temp.read('2025-12-14 09:00', pg_temp.ad('1', 'Lámpara de luna, anuncio 1', '2025-12-14 1000 0 0'));
select is(pg_temp.pending(), null, 'what they wrote of today is what counts');
select pg_temp.read('2025-12-16 09:00', pg_temp.ad('1', 'Lámpara de luna, anuncio 1', '2025-12-11 25000 5 9', '2025-12-12 26000 5 9', '2025-12-13 27000 5 9', '2025-12-14 10000 2 2', '2025-12-15 8000 2 2'));
select is(pg_temp.book(pg_temp.lamp()), '05 12200, 06 20100, 07 900, 11 10000, 12 10000, 13 10000, 14 9800', 'theirs stays, also what they wrote with no product');
select is(pg_temp.apart(), '11 25000 10000, 12 26000 10000, 13 27000 10000', 'and the days that Meta says more of are asked, if it isn''t a trifle');
select throws_ok($$ select public.tell_meta_days(pg_temp.lamp(), array['2025-12-11']::date[], 'maybe') $$, 'P0001', 'bad_answer', 'the answer is one of three');
select lives_ok($$ select public.tell_meta_days(pg_temp.lamp(), array['2025-12-11']::date[], 'meta') $$, 'theirs was half of the day');
select lives_ok($$ select public.tell_meta_days(pg_temp.lamp(), array['2025-12-12']::date[], 'both') $$, 'theirs was of something else');
select lives_ok($$ select public.tell_meta_days(pg_temp.lamp(), array['2025-12-13']::date[], 'kept') $$, 'theirs is right');
select is(pg_temp.book(pg_temp.lamp()), '05 12200, 06 20100, 07 900, 11 25000, 12 36000, 13 10000, 14 9800', 'each one does what it says');
select is(pg_temp.apart(), null, 'and nothing is left to ask');
select is(pg_temp.complete(pg_temp.lamp()), '2025-12-15', 'the days are complete');

-- The same day written by hand after Meta had it in.
select public.add_entry('cccccccc-0000-0000-0000-000000000016', 'ad_spend', '2025-12-15', 7000, 'COP', p_product => pg_temp.roller());
select pg_temp.read('2025-12-16 10:00', pg_temp.ad('5', 'Rodillo, anuncio 1', '2025-12-14 6000 0 3'));
select is(pg_temp.book(pg_temp.roller()), '14 6000, 15 7000', 'a day of another product enters');
select public.add_entry('cccccccc-0000-0000-0000-000000000017', 'ad_spend', '2025-12-14', 6100, 'COP', p_product => pg_temp.roller());
select pg_temp.read('2025-12-16 11:00', pg_temp.ad('5', 'Rodillo, anuncio 1', '2025-12-14 6000 0 3'));
select is(pg_temp.book(pg_temp.roller()), '14 6100, 15 7000', 'what they write goes first, also when it comes second: the day isn''t counted twice');
select public.place_meta_ads(array['5'], 'out');

-- The person said that a day had no ads, before Meta said a word of it.
update public.product_tests set ads_complete_to = '2025-12-17' where product_id = pg_temp.lamp();
select pg_temp.read('2025-12-18 09:00', pg_temp.ad('1', 'Lámpara de luna, anuncio 1', '2025-12-16 9000 5 9'));
select is(pg_temp.apart(), '16 9000 0', 'it is asked, and not written over what they said');

-- An ad of a shop counts who enters it.
select pg_temp.read('2025-12-18 10:00', pg_temp.ad('3', 'Rodillo, anuncio 2', '2025-12-16 7000 0 41'), pg_temp.ad('4', 'Rodillo, anuncio 2', '2025-12-17 1000 0 9'));
select is(pg_temp.totals('bbbbbbbb-0000-0000-0000-000000000002'), '1: 0 0 18, 2: 8000 50 18', 'two ads of Meta that are one here add up');

-- A test that is over.
update public.product_tests set stopped_on = '2025-12-17' where product_id = pg_temp.roller();
select pg_temp.read('2025-12-20 09:00', pg_temp.ad('3', 'Rodillo, anuncio 2', '2025-12-19 500 0 1'));
select is(pg_temp.totals('bbbbbbbb-0000-0000-0000-000000000002'), '1: 0 0 17, 2: 8000 50 17', 'what comes after it is not of the test');
select is(pg_temp.book(pg_temp.roller()), '14 6100, 15 7000, 16 7000, 17 1000, 19 500', 'but it is of the accounts');
select is(pg_temp.complete(pg_temp.roller()), '2025-12-17', 'and its days end with it');

-- Dollars.
reset role;
delete from public.exchange_rates where base = 'USD' and quote = 'COP' and day between '2025-12-10' and '2025-12-26';
insert into public.exchange_rates (base, quote, day, rate, source) values ('USD', 'COP', '2025-12-20', 4000, 'test'), ('USD', 'COP', '2025-12-17', 4000, 'test');
select pg_temp.set($$ currency = 'USD' $$);
set local role authenticated;
select pg_temp.read('2025-12-22 09:00', pg_temp.ad('3', 'Rodillo, anuncio 2', '2025-12-21 1250 0 1', '2025-12-22 100 0 1'));
select results_eq($$ select amount_minor, currency, main_minor from public.ledger_entries where day = '2025-12-21' $$, $$ values (1250::bigint, 'USD', 50000::bigint) $$, 'they enter with the official rate');
select is(pg_temp.pending(), 'Lámpara  de luna 15 8000, Lámpara  de luna 16 9000, Rodillo 22 4000, none 15 -8000', 'and today is said in pesos, with the days that aren''t as Meta says');
-- A day with two currencies: the ad that was in pesos is of the account they had before.
select pg_temp.read('2025-12-22 10:00', pg_temp.ad('3', 'Rodillo, anuncio 2', '2025-12-22 100 0 1'), pg_temp.ad('6', 'Rodillo, anuncio 1', '2025-12-17 200 0 1'));
select is(pg_temp.book(pg_temp.roller()), '14 6100, 15 7000, 16 7000, 17 9000, 19 500, 21 50000', 'adds up in pesos');
reset role;
delete from public.exchange_rates where source = 'test';
set local role authenticated;
select pg_temp.read('2025-12-26 09:00', pg_temp.ad('3', 'Rodillo, anuncio 2', '2025-12-25 1000 0 1'));
select is(pg_temp.book(pg_temp.roller()), '14 6100, 15 7000, 16 7000, 17 9000, 19 500, 21 50000', 'with no rate there is no entry: better none than a wrong one');

-- When it stops.
reset role;
set local role service_role;
select lives_ok($$ select public.stop_meta(pg_temp.a()) $$, 'the key stopped working');
reset role;
select ok((select trouble = 'key' and trouble_at is not null and read_at is not null from public.meta_links), 'the last reading stays with its date');
select pg_temp.set($$ asked_at = now() - interval '1 day' $$);
set local role service_role;
select is_empty($$ select * from public.due_meta(10) $$, 'and Meta isn''t asked again with it');
select lives_ok($$ select public.save_meta_key(pg_temp.a(), 'a-made-up-key-of-meta-04', null) $$, 'until there is another');
select results_eq($$ select * from public.due_meta(10) $$, $$ select pg_temp.a() $$, 'then it goes on');
reset role;
update public.entitlements set granted = false, granted_note = null;
select pg_temp.set($$ asked_at = now() - interval '1 day' $$);
-- Meta closes a day three hours after midnight. Until it is read again, what it hasn't said isn't for the person to write.
set local role authenticated;
select pg_temp.set(format($$ read_at = %L $$, (pg_temp.today()::timestamp - interval '1 hour') at time zone 'America/Bogota'));
select is(pg_temp.waits(), 'Lámpara  de luna -1, Lámpara  de luna 0', 'after midnight, yesterday waits for Meta');
select pg_temp.set(format($$ read_at = %L $$, (pg_temp.today()::timestamp + interval '4 hours') at time zone 'America/Bogota'));
select is(pg_temp.waits(), 'Lámpara  de luna 0', 'once it is over, only today does');
select pg_temp.set($$ read_at = now() - interval '3 days' $$);
select is(pg_temp.waits(), null, 'with nothing read for days, they are for the person');
select pg_temp.set($$ read_at = now(), trouble = 'key', trouble_at = now() $$);
select is(pg_temp.waits(), null, 'and so they are when the key stopped');
reset role;
set local role service_role;
select is_empty($$ select * from public.due_meta(10) $$, 'without Premium it isn''t read');
select is(public.meta_turn(pg_temp.a(), 'read'), 'premium', 'nor when they ask');
reset role;
set local role authenticated;
select lives_ok($$ select public.close_meta() $$, 'closing it is always possible');
select is(pg_temp.secrets(), 0::bigint, 'the key goes');
select is(pg_temp.book(pg_temp.roller()), '14 6100, 15 7000, 16 7000, 17 9000, 19 500, 21 50000', 'what was written stays');
select is(pg_temp.pending(), null, 'and what wasn''t is the person''s to write');
reset role;
insert into public.entitlements (user_id, granted, granted_note) values (pg_temp.a(), true, 'test') on conflict (user_id) do update set granted = true, granted_note = 'test';
select public.save_meta_key(pg_temp.a(), 'a-made-up-key-of-meta-05', null);
delete from auth.users where id = pg_temp.a();
select is(pg_temp.secrets(), 0::bigint, 'and with the account goes everything');

select * from finish();
rollback;
