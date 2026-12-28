-- import_orders: the same file twice, a later one, and what it refuses.
begin;

create extension if not exists pgtap with schema extensions;

select plan(29);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
insert into public.products (id, user_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Mine'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Theirs');

create function pg_temp.sign_in(p_user text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.id(p_number int) returns uuid language sql as $$ select ('eeeeeeee-0000-0000-0000-' || lpad(p_number::text, 12, '0'))::uuid; $$;
/** An order as the app sends it. */
create function pg_temp.one(p_number int, p_state text, p_more jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('id', pg_temp.id(p_number), 'product', 'aaaaaaaa-0000-0000-0000-000000000001', 'units', 1, 'amount', 59900,
    'day', '2025-12-03', 'state', p_state, 'state_day', '2025-12-03', 'shipping', 14500) || p_more;
$$;
/** What it answers, in the order of the numbers. */
create function pg_temp.bring(variadic p_orders jsonb[]) returns text language sql as $$
  select string_agg(i.done, ' ' order by i.id) from public.import_orders(to_jsonb(p_orders)) i;
$$;

set local role anon;
select throws_ok($$ select public.import_orders('[]') $$, '42501', null, 'anon cannot bring orders');
reset role;

set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');

select is(pg_temp.bring(pg_temp.one(1, 'delivered'), pg_temp.one(2, 'shipped'), pg_temp.one(3, 'placed'), pg_temp.one(4, 'returned'), pg_temp.one(5, 'cancelled')),
  'saved saved saved saved saved', 'all of them are new the first time');
select results_eq($$ select state from public.orders order by id $$, array['delivered', 'shipped', 'placed', 'returned', 'cancelled'], 'each one where the file says');
select results_eq($$ select type || ' ' || main_minor || ' ' || day from public.ledger_entries where order_id = pg_temp.id(1) order by type $$,
  array['sale 59900 2025-12-03', 'shipping 14500 2025-12-03'], 'one that arrived has its sale and its shipping');
select results_eq($$ select type from public.ledger_entries where order_id = pg_temp.id(4) $$, array['shipping'], 'one that came back only cost');
select is_empty($$ select 1 from public.ledger_entries where order_id in (pg_temp.id(3), pg_temp.id(5)) $$, 'one that never left has no cost');

create temporary table before on commit drop as select count(*) as entries from public.ledger_entries;
select is(pg_temp.bring(pg_temp.one(1, 'delivered'), pg_temp.one(2, 'shipped'), pg_temp.one(3, 'placed'), pg_temp.one(4, 'returned'), pg_temp.one(5, 'cancelled')),
  'kept kept kept kept kept', 'the same file again changes nothing');
select is((select count(*) from public.ledger_entries), (select entries from before), 'nor adds an entry');

select is(pg_temp.bring(pg_temp.one(2, 'delivered', '{"state_day": "2025-12-08"}'), pg_temp.one(3, 'shipped')), 'moved moved', 'a later file moves them ahead');
select results_eq($$ select type || ' ' || day from public.ledger_entries where order_id = pg_temp.id(2) order by type $$, array['sale 2025-12-08', 'shipping 2025-12-03'], 'with the sale, and the shipping still once');
select results_eq($$ select type from public.ledger_entries where order_id = pg_temp.id(3) $$, array['shipping'], 'the shipping of one is written when it leaves');
select is(pg_temp.bring(pg_temp.one(1, 'shipped'), pg_temp.one(4, 'delivered'), pg_temp.one(5, 'delivered')), 'stays stays stays', 'none goes back, nor from an end to another');
select is(pg_temp.bring(pg_temp.one(1, 'cancelled')), 'stays', 'one that arrived was not cancelled');

-- What the person corrected.
select lives_ok($$ select public.save_order(pg_temp.id(1), 'aaaaaaaa-0000-0000-0000-000000000001', 1, 49900, '2025-12-03') $$, 'the person corrects an amount');
select is(pg_temp.bring(pg_temp.one(1, 'returned')), 'moved', 'it came back afterwards');
select is((select amount_minor from public.orders where id = pg_temp.id(1)), 49900::bigint, 'and the corrected amount stays');
select lives_ok($$ select public.set_order_state(pg_temp.id(3), 'shipped', '2025-12-10') $$, 'the person corrects the day it left');
select is(pg_temp.bring(pg_temp.one(3, 'delivered')), 'moved', 'a file with an earlier day still moves it');
select is((select delivered_on from public.orders where id = pg_temp.id(3)), '2025-12-10'::date, 'to a day that is not before the corrected one');

-- The number the supplier gave it, so the person can tell apart two that look the same.
select is(pg_temp.bring(pg_temp.one(6, 'placed', '{"supplier_number": "70022"}'), pg_temp.one(7, 'placed')), 'saved saved', 'one with its number, and one without');
select results_eq($$ select supplier_number from public.orders where id in (pg_temp.id(6), pg_temp.id(7)) order by id $$, array['70022', null], 'each one says what its file said');
select is(pg_temp.bring(pg_temp.one(6, 'shipped'), pg_temp.one(7, 'shipped', '{"supplier_number": "70023"}')), 'moved moved', 'a later file');
select results_eq($$ select supplier_number from public.orders where id in (pg_temp.id(6), pg_temp.id(7)) order by id $$, array['70022', '70023'], 'adds the one that was missing and never takes one away');

-- What it refuses, with nothing saved.
create temporary table saved on commit drop as select count(*) as orders from public.orders;
select throws_ok($$ select public.import_orders((select jsonb_agg(pg_temp.one(n, 'placed')) from generate_series(100, 300) n)) $$, 'P0001', 'too_many', '201 at a time are too many');
select throws_ok($$ select pg_temp.bring(pg_temp.one(100, 'placed'), pg_temp.one(101, 'placed', '{"product": "bbbbbbbb-0000-0000-0000-000000000001"}')) $$, '23503', null, 'a product of someone else is refused');
select throws_ok($$ select pg_temp.bring(pg_temp.one(100, 'placed'), pg_temp.one(101, 'placed', jsonb_build_object('day', current_date + 2))) $$, 'P0001', 'day_out_of_range', 'and so is a day to come');
select throws_ok($$ select pg_temp.bring(pg_temp.one(100, 'placed'), pg_temp.one(101, 'lost')) $$, '23514', null, 'and a state that does not exist');
select throws_ok($$ select pg_temp.bring(pg_temp.one(100, 'placed', jsonb_build_object('supplier_number', repeat('7', 31)))) $$, '23514', null, 'and a number that is too long');
select is((select count(*) from public.orders), (select orders from saved), 'none of those left anything');

select * from finish();
rollback;
