-- products and orders: whose they are, and how an order writes its own income in the ledger.
begin;

create extension if not exists pgtap with schema extensions;

select plan(59);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
insert into public.products (id, user_id, name) values ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Theirs');

create function pg_temp.sign_in(p_user text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
-- What the ledger says of an order: every row that adds or takes away, by day.
create function pg_temp.written(p_order uuid) returns table (type text, day date, total bigint) language sql as $$
  select type, day, sum(main_minor)::bigint from public.ledger_entries where order_id = p_order group by 1, 2 having sum(main_minor) <> 0 order by 2, 1;
$$;

set local role anon;
select throws_ok($$ select * from public.products $$, '42501', null, 'anon cannot read products');
select throws_ok($$ select * from public.orders $$, '42501', null, 'anon cannot read orders');
select throws_ok($$ select public.save_order(gen_random_uuid(), gen_random_uuid(), 1, 1, '2025-12-01') $$, '42501', null, 'anon cannot save an order');
select throws_ok($$ select public.set_order_state(gen_random_uuid(), 'shipped', '2025-12-01') $$, '42501', null, 'nor change one');
reset role;

set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');

-- Products
select lives_ok($$ insert into public.products (id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Clothes steam brush') $$, 'A adds a product, which is theirs without saying so');
select is((select array_agg(name) from public.products), array['Clothes steam brush'], 'and sees only their own');
select throws_ok($$ insert into public.products (id, name) values (gen_random_uuid(), 'CLOTHES steam brush') $$, '23505', null, 'the same name again is refused, whatever the case');
select throws_ok($$ insert into public.products (id, name) values (gen_random_uuid(), ' x') $$, '23514', null, 'a name with spaces around is refused');
select throws_ok($$ insert into public.products (id, name) values (gen_random_uuid(), '') $$, '23514', null, 'an empty name is refused');
select throws_ok($$ insert into public.products (id, name) values (gen_random_uuid(), repeat('a', 121)) $$, '23514', null, 'a name of 121 characters is refused');
select throws_ok($$ insert into public.products (id, user_id, name) values (gen_random_uuid(), '22222222-2222-2222-2222-222222222222', 'x') $$, '42501', null, 'nobody adds a product to someone else');
select lives_ok($$ update public.products set name = 'Steam brush' $$, 'A renames it');
select throws_ok($$ delete from public.products $$, '42501', null, 'a product is not deleted: its history hangs from it');

-- Orders
select throws_ok($$ insert into public.orders (id) values (gen_random_uuid()) $$, '42501', null, 'orders are written only by their functions');
select throws_ok($$ update public.orders set amount_minor = 1 $$, '42501', null, 'and changed only by them');
select throws_ok($$ delete from public.orders $$, '42501', null, 'and never deleted');

select lives_ok($$ select public.save_order('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 89900, '2025-12-01', 'guide 123') $$, 'A saves an order');
select results_eq($$ select state::text, units, amount_minor, note::text from public.orders $$, $$ values ('placed', 1, 89900::bigint, 'guide 123') $$, 'it starts as placed');
select is_empty($$ select * from public.ledger_entries $$, 'and is not income yet');
select throws_ok($$ select public.save_order(gen_random_uuid(), 'bbbbbbbb-0000-0000-0000-000000000001', 1, 1000, '2025-12-01') $$, '23503', null, 'an order of someone else''s product is refused');

select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000001', 'shipped', '2025-12-02');
select is_empty($$ select * from public.ledger_entries $$, 'on its way, it is still not income');

select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000001', 'delivered', '2025-12-05');
select results_eq($$ select * from pg_temp.written('aaaaaaaa-1111-0000-0000-000000000001') $$, $$ values ('sale', '2025-12-05'::date, 89900::bigint) $$, 'delivered, it is income on that day');
select is((select product_id::text from public.ledger_entries), 'aaaaaaaa-0000-0000-0000-000000000001', 'of its product');
select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000001', 'delivered', '2025-12-05');
select is((select count(*)::int from public.ledger_entries), 1, 'saying it twice writes it once');

select public.save_order('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 79900, '2025-12-01', 'guide 123');
select results_eq($$ select * from pg_temp.written('aaaaaaaa-1111-0000-0000-000000000001') $$, $$ values ('sale', '2025-12-05'::date, 79900::bigint) $$, 'a new price replaces the income');
select is((select count(*)::int from public.ledger_entries where replaces is not null), 1, 'and the entry says which one it replaces');
select is((select state::text from public.orders), 'delivered', 'editing leaves the state alone');

select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000001', 'returned', '2026-01-03');
select results_eq(
  $$ select * from pg_temp.written('aaaaaaaa-1111-0000-0000-000000000001') $$,
  $$ values ('sale', '2025-12-05'::date, 79900::bigint), ('refund', '2026-01-03'::date, 79900::bigint) $$,
  'returned after delivery, the sale stays on its day and the refund goes on the day it came back'
);
select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000001', 'delivered', '2025-12-05');
select results_eq($$ select * from pg_temp.written('aaaaaaaa-1111-0000-0000-000000000001') $$, $$ values ('sale', '2025-12-05'::date, 79900::bigint) $$, 'if that was a mistake, the refund goes away');
select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000001', 'shipped', '2025-12-02');
select is_empty($$ select * from pg_temp.written('aaaaaaaa-1111-0000-0000-000000000001') $$, 'if it never arrived, so does the sale');
select results_eq($$ select shipped_on, delivered_on, returned_on from public.orders $$, $$ values ('2025-12-02'::date, null::date, null::date) $$, 'and the later days are forgotten');

select throws_ok($$ select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000001', 'delivered', '2025-12-05', 'placed') $$, 'P0001', 'moved_elsewhere', 'from an old list, what was done since stays');
select results_eq($$ select state, shipped_on, delivered_on from public.orders $$, $$ values ('shipped', '2025-12-02'::date, null::date) $$, 'the order is where it was');
select lives_ok($$ select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000001', 'shipped', '2025-12-02', 'placed') $$, 'asking again for what is already done, after losing the answer, is not an error');
select lives_ok($$ select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000001', 'delivered', '2025-12-05', 'shipped') $$, 'from where it is, it moves');
select throws_ok($$ select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000001', 'delivered', '2025-12-20', 'shipped') $$, 'P0001', 'moved_elsewhere', 'said again with another day, from an old list, the sale stays on its day');
select lives_ok($$ select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000001', 'shipped', '2025-12-02', 'delivered') $$, 'and goes back');

select lives_ok($$ select public.save_order('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 2, 150000, '2025-12-03', null, 'delivered', '2025-12-04') $$, 'an order can be saved when it already arrived');
select lives_ok($$ select public.save_order('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 2, 150000, '2025-12-03', null, 'delivered', '2025-12-04') $$, 'and saving it again, after losing the answer, is not an error');
select results_eq($$ select type, main_minor from public.ledger_entries where order_id = 'aaaaaaaa-1111-0000-0000-000000000002' $$, $$ values ('sale', 150000::bigint) $$, 'with one sale');

-- A new one whose answer was lost can be sent again, even with something else. In this test every moment is the same one, so it is made older.
select lives_ok($$ select public.save_order('aaaaaaaa-1111-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 60000, '2025-12-03', null, 'shipped', '2025-12-03') $$, 'another one is saved');
select lives_ok($$ select public.save_order('aaaaaaaa-1111-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 65000, '2025-12-03', null, 'shipped', '2025-12-04') $$, 'and sent again with another price');
reset role;
update public.orders set created_at = created_at - interval '1 hour' where id = 'aaaaaaaa-1111-0000-0000-000000000004';
set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');
select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000004', 'delivered', '2025-12-08', 'shipped');
select throws_ok($$ select public.save_order('aaaaaaaa-1111-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 60000, '2025-12-03', null, 'shipped', '2025-12-04') $$, 'P0001', 'already_saved', 'but not once it arrived');
select results_eq($$ select o.state, o.delivered_on, e.main_minor from public.orders o join public.ledger_entries e on e.order_id = o.id where o.id = 'aaaaaaaa-1111-0000-0000-000000000004' $$, $$ values ('delivered', '2025-12-08'::date, 65000::bigint) $$, 'it stays where it was, and so does its sale');
select lives_ok($$ select public.save_order('aaaaaaaa-1111-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 65000, '2025-12-03', null, 'delivered', '2025-12-08') $$, 'the same that it says now is not an error');
select lives_ok($$ select public.save_order('aaaaaaaa-1111-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 64000, '2025-12-03') $$, 'what it says can still be changed from its own page');

select public.save_order('aaaaaaaa-1111-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 50000, '2025-12-03', null, 'returned', '2025-12-09');
select is_empty($$ select * from public.ledger_entries where order_id = 'aaaaaaaa-1111-0000-0000-000000000003' $$, 'an order that came back without being delivered was never income');

select throws_ok($$ select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000001', 'delivered', '2025-11-30') $$, '23514', null, 'it cannot arrive before it was placed');
select throws_ok($$ select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000001', 'delivered', current_date + 2) $$, 'P0001', 'day_out_of_range', 'nor in the future');
select throws_ok($$ select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000001', 'lost', '2025-12-09') $$, '23514', null, 'an unknown state is refused');
select throws_ok($$ select public.save_order(gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001', 0, 1000, '2025-12-01') $$, '23514', null, 'an order of nothing is refused');
select throws_ok($$ select public.save_order(gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001', 1, 0, '2025-12-01') $$, '23514', null, 'an order for nothing is refused');

-- The wrong product, fixed after its costs were recorded
insert into public.products (id, name) values ('aaaaaaaa-0000-0000-0000-000000000002', 'Cable organizer');
select public.add_entry('aaaaaaaa-2222-0000-0000-000000000001', 'shipping', '2025-12-04', 1000, 'USD', p_rate => 3500, p_order => 'aaaaaaaa-1111-0000-0000-000000000002');
select public.save_order('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', 2, 150000, '2025-12-03');
select results_eq(
  $$ select product_id::text, type, sum(main_minor)::bigint from public.ledger_entries where order_id = 'aaaaaaaa-1111-0000-0000-000000000002' group by 1, 2 having sum(main_minor) <> 0 order by 2 $$,
  $$ values ('aaaaaaaa-0000-0000-0000-000000000002', 'sale', 150000::bigint), ('aaaaaaaa-0000-0000-0000-000000000002', 'shipping', 35000::bigint) $$,
  'the sale and the costs of an order follow its product'
);
select results_eq(
  $$ select amount_minor, currency, rate, rate_source from public.ledger_entries where replaces = 'aaaaaaaa-2222-0000-0000-000000000001' $$,
  $$ values (1000::bigint, 'USD', 3500::numeric, 'own') $$, 'with the amount and the rate they had'
);

-- Someone else
select pg_temp.sign_in('22222222-2222-2222-2222-222222222222');
select is_empty($$ select * from public.orders $$, 'B sees none of A''s orders');
select throws_ok($$ select public.set_order_state('aaaaaaaa-1111-0000-0000-000000000001', 'cancelled', '2025-12-09') $$, 'P0001', 'not_found', 'B cannot change one');
select lives_ok($$ select public.save_order('aaaaaaaa-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 1, 1, '2025-12-09') $$, 'using its id makes an order of their own');
reset role;
select results_eq(
  $$ select user_id::text, amount_minor from public.orders where id = 'aaaaaaaa-1111-0000-0000-000000000001' order by user_id $$,
  $$ values ('11111111-1111-1111-1111-111111111111', 79900::bigint), ('22222222-2222-2222-2222-222222222222', 1::bigint) $$, 'and A''s order is as it was'
);
select ok(not has_table_privilege('service_role', 'public.ledger_entries', 'update') and not has_table_privilege('service_role', 'public.ledger_entries', 'delete'), 'not even the server rewrites the ledger');

select * from finish();
rollback;
