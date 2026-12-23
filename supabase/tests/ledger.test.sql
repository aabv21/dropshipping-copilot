-- ledger_entries: written once, corrected in the open, converted by the database.
begin;

create extension if not exists pgtap with schema extensions;

select plan(54);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
insert into public.products (id, user_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Mine'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Also mine'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Theirs');
delete from public.exchange_rates;
insert into public.exchange_rates (day, base, quote, rate, source) values ('2025-03-03', 'USD', 'COP', 3472.70, 'test'), ('2025-03-20', 'USD', 'COP', 3450, 'test');

create function pg_temp.sign_in(p_user text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.id(p_number int) returns uuid language sql as $$ select ('eeeeeeee-0000-0000-0000-' || lpad(p_number::text, 12, '0'))::uuid; $$;

set local role anon;
select throws_ok($$ select * from public.ledger_entries $$, '42501', null, 'anon cannot read the ledger');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'tool', '2025-03-03', 1, 'COP') $$, '42501', null, 'nor write in it');
select throws_ok($$ select public.correct_entry(gen_random_uuid()) $$, '42501', null, 'nor correct it');
reset role;

set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');

select throws_ok($$ insert into public.ledger_entries (id) values (gen_random_uuid()) $$, '42501', null, 'entries are written only by their functions');
select throws_ok($$ update public.ledger_entries set main_minor = 1 $$, '42501', null, 'and never changed');
select throws_ok($$ delete from public.ledger_entries $$, '42501', null, 'nor deleted');

-- Pesos
select lives_ok($$ select public.add_entry(pg_temp.id(1), 'tool', '2025-03-03', 95000, 'COP', p_note => 'editor') $$, 'A records a cost in pesos');
select results_eq(
  $$ select type, day, amount_minor, currency, main_minor, rate, rate_day, rate_source, note from public.ledger_entries $$,
  $$ values ('tool', '2025-03-03'::date, 95000::bigint, 'COP', 95000::bigint, null::numeric, null::date, null::text, 'editor') $$,
  'as typed, with no rate'
);
select lives_ok($$ select public.add_entry(pg_temp.id(1), 'tool', '2025-03-03', 95000, 'COP', p_note => 'editor') $$, 'sending it again, after losing the answer, is not an error');
select is((select count(*)::int from public.ledger_entries), 1, 'and leaves one');
select throws_ok($$ select public.add_entry(pg_temp.id(1), 'tool', '2025-03-03', 59000, 'COP', p_note => 'editor') $$, 'P0001', 'already_saved', 'with another amount, it says the first one was saved');
select throws_ok($$ select public.add_entry(pg_temp.id(1), 'tool', '2025-03-03', 95000, 'COP') $$, 'P0001', 'already_saved', 'or with another note');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'tool', '2025-03-03', 95000, 'COP', p_rate => 3000) $$, '23514', null, 'pesos have no rate');

-- Dollars
select public.add_entry(pg_temp.id(2), 'ad_spend', '2025-03-03', 1200, 'USD', p_product => 'aaaaaaaa-0000-0000-0000-000000000001');
select results_eq(
  $$ select main_minor, rate, rate_day, rate_source from public.ledger_entries where id = pg_temp.id(2) $$,
  $$ values (41672::bigint, 3472.70::numeric, '2025-03-03'::date, 'official') $$, 'twelve dollars at the official rate of the day'
);
select public.add_entry(pg_temp.id(3), 'ad_spend', '2025-03-08', 1200, 'USD');
select is((select rate_day from public.ledger_entries where id = pg_temp.id(3)), '2025-03-03'::date, 'or at the latest of the five days before, which it remembers');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'ad_spend', '2025-03-09', 1200, 'USD') $$, 'P0001', 'no_rate', 'an older rate is no rate');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'ad_spend', '2025-03-02', 1200, 'USD') $$, 'P0001', 'no_rate', 'nor is a later one');
select public.add_entry(pg_temp.id(4), 'ad_spend', '2025-03-09', 1000, 'USD', p_rate => 3500.5);
select results_eq(
  $$ select main_minor, rate, rate_day, rate_source from public.ledger_entries where id = pg_temp.id(4) $$,
  $$ values (35005::bigint, 3500.5::numeric, '2025-03-09'::date, 'own') $$, 'the person can give their own, and it says so'
);
select lives_ok($$ select public.add_entry(pg_temp.id(4), 'ad_spend', '2025-03-09', 1000, 'USD', p_rate => 3500.5) $$, 'sending that again is fine');
select throws_ok($$ select public.add_entry(pg_temp.id(4), 'ad_spend', '2025-03-09', 1000, 'USD', p_rate => 3600) $$, 'P0001', 'already_saved', 'with another rate, it is not the same entry');
select public.add_entry(pg_temp.id(5), 'ad_spend', '2025-03-20', 1, 'USD');
select is((select main_minor from public.ledger_entries where id = pg_temp.id(5)), 35::bigint, 'half a peso rounds away from zero');
select public.correct_entry(pg_temp.id(5));
select is((select main_minor from public.ledger_entries where reverses = pg_temp.id(5)), -35::bigint, 'and its reversal takes away the same');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'ad_spend', '2025-03-20', 1000, 'USD', p_rate => 0) $$, '23514', null, 'a rate of zero is refused');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'ad_spend', '2025-03-20', 1000000000000, 'USD') $$, '23514', null, 'so is an amount whose pesos no longer add up exactly');

-- What is refused
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'gift', '2025-03-03', 1, 'COP') $$, '23514', null, 'an unknown type');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'tool', '2025-03-03', 1, 'EUR') $$, '23514', null, 'an unknown currency');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'tool', '2025-03-03', 0, 'COP') $$, '23514', null, 'nothing');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'tool', '2025-03-03', -5, 'COP') $$, '23514', null, 'a negative amount: only a reversal takes away');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'tool', '2025-03-03', 1, 'COP', p_note => repeat('a', 281)) $$, '23514', null, 'a note of 281 characters');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'tool', current_date + 2, 1, 'COP') $$, 'P0001', 'day_out_of_range', 'the future');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'tool', '1999-12-31', 1, 'COP') $$, 'P0001', 'day_out_of_range', 'the last century');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'tool', null, 1, 'COP') $$, 'P0001', 'day_out_of_range', 'no day');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'tool', '2025-03-03', 1, 'COP', p_product => 'bbbbbbbb-0000-0000-0000-000000000001') $$, '23503', null, 'someone else''s product');

-- Orders own their sales
select public.save_order(pg_temp.id(90), 'aaaaaaaa-0000-0000-0000-000000000001', 1, 89900, '2025-03-01', null, 'delivered', '2025-03-04');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'sale', '2025-03-04', 89900, 'COP') $$, 'P0001', 'belongs_to_order', 'a sale is recorded as an order');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'refund', '2025-03-04', 89900, 'COP', p_order => pg_temp.id(90)) $$, 'P0001', 'belongs_to_order', 'and its refund by returning it');
select throws_ok($$ select public.correct_entry((select id from public.ledger_entries where type = 'sale')) $$, 'P0001', 'belongs_to_order', 'and neither is corrected by hand');
select public.add_entry(pg_temp.id(6), 'shipping', '2025-03-04', 14500, 'COP', p_product => 'aaaaaaaa-0000-0000-0000-000000000002', p_order => pg_temp.id(90));
select is((select product_id::text from public.ledger_entries where id = pg_temp.id(6)), 'aaaaaaaa-0000-0000-0000-000000000001', 'a cost of an order is a cost of its product');
select lives_ok($$ select public.add_entry(pg_temp.id(6), 'shipping', '2025-03-04', 14500, 'COP', p_product => 'aaaaaaaa-0000-0000-0000-000000000002', p_order => pg_temp.id(90)) $$, 'and repeating it is still harmless');

-- Corrections
select lives_ok($$ select public.correct_entry(pg_temp.id(1), pg_temp.id(7), 'tool', '2025-04-01', 59000, 'COP', p_note => 'editor') $$, 'A corrects the first entry');
select results_eq(
  $$ select day, main_minor, reverses is not null, replaces from public.ledger_entries where pg_temp.id(1) in (id, reverses, replaces) order by day, main_minor desc $$,
  $$ values ('2025-03-03'::date, 95000::bigint, false, null::uuid), ('2025-03-03'::date, -95000::bigint, true, null::uuid), ('2025-04-01'::date, 59000::bigint, false, pg_temp.id(1)) $$,
  'the first stays, a reversal cancels it on its own day, and the new one says what it replaces'
);
select lives_ok($$ select public.correct_entry(pg_temp.id(1), pg_temp.id(7), 'tool', '2025-04-01', 59000, 'COP', p_note => 'editor') $$, 'sending the correction again is fine');
select is((select count(*)::int from public.ledger_entries where pg_temp.id(1) in (id, reverses, replaces)), 3, 'and writes nothing more');
select throws_ok($$ select public.correct_entry(pg_temp.id(1), gen_random_uuid(), 'tool', '2025-04-01', 1, 'COP') $$, 'P0001', 'already_corrected', 'an entry is corrected once: from then on, its replacement is');
select throws_ok($$ select public.correct_entry(pg_temp.id(1)) $$, 'P0001', 'already_corrected', 'nor cancelled after being corrected');
select lives_ok($$ select public.correct_entry(pg_temp.id(5)) $$, 'cancelling twice is fine');
select is((select count(*)::int from public.ledger_entries where reverses = pg_temp.id(5)), 1, 'and takes away once');
select throws_ok($$ select public.correct_entry((select id from public.ledger_entries where reverses = pg_temp.id(5))) $$, 'P0001', 'not_found', 'a reversal is not an entry to correct');
select throws_ok($$ select public.correct_entry(pg_temp.id(2), pg_temp.id(8), 'ad_spend', '2025-06-01', 1200, 'USD') $$, 'P0001', 'no_rate', 'a correction that cannot be written');
select is_empty($$ select 1 from public.ledger_entries where reverses = pg_temp.id(2) $$, 'cancels nothing');

-- Someone else
select pg_temp.sign_in('22222222-2222-2222-2222-222222222222');
select is_empty($$ select * from public.ledger_entries $$, 'B sees none of A''s entries');
select throws_ok($$ select public.correct_entry(pg_temp.id(2)) $$, 'P0001', 'not_found', 'nor corrects them');
select throws_ok($$ select public.add_entry(gen_random_uuid(), 'shipping', '2025-03-04', 1, 'COP', p_order => pg_temp.id(90)) $$, 'P0001', 'not_found', 'nor hangs a cost from their order');
select lives_ok($$ select public.add_entry(pg_temp.id(2), 'tool', '2025-03-03', 7, 'COP') $$, 'using the id of one makes an entry of their own');
reset role;
select results_eq(
  $$ select user_id::text, type, currency from public.ledger_entries where id = pg_temp.id(2) order by user_id $$,
  $$ values ('11111111-1111-1111-1111-111111111111', 'ad_spend', 'USD'), ('22222222-2222-2222-2222-222222222222', 'tool', 'COP') $$, 'and A''s entry is as it was'
);

select * from finish();
rollback;
