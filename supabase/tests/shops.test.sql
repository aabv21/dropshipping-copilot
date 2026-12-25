-- A shop that says each sale as it happens: whose it is, what waits for an answer, and which ones never came.
begin;

create extension if not exists pgtap with schema extensions;

select plan(90);
-- Whoever runs this may have a shop of their own in the local database. All of it is undone at the end.
delete from public.shops;

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
insert into public.entitlements (user_id, granted, granted_note) values ('11111111-1111-1111-1111-111111111111', true, 'test');
insert into public.products (id, user_id, name)
values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Lámpara de luna'), ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Rodillo');

create function pg_temp.sign_in(p_user text) returns text language sql as $$
  select set_config('request.jwt.claims', case when p_user = '' then '' else json_build_object('sub', p_user, 'role', 'authenticated')::text end, true);
$$;
create function pg_temp.address() returns text language sql security definer as $$ select address from public.shops where user_id = '11111111-1111-1111-1111-111111111111'; $$;
/** What a line of an order says: which product of the shop, what it is called there, and what is paid for it. */
create function pg_temp.line(p_product text, p_title text, p_amount bigint) returns jsonb language sql as $$
  select jsonb_build_object('product', p_product, 'title', p_title, 'units', 1, 'amount', p_amount);
$$;
/** A notice, as the function that listens passes it on. `p_minute` is when Shopify says that the order changed. */
create function pg_temp.tell(p_number integer, p_lines jsonb, p_state text default 'placed', p_topic text default 'orders/create', p_minute integer default 0, p_currency text default 'COP') returns text
language plpgsql security definer as $$
declare v_claims text := current_setting('request.jwt.claims', true); v_said text;
begin
  perform set_config('request.jwt.claims', '', true);
  v_said := public.take_shop_order(pg_temp.address(), p_topic, 'a-shop.myshopify.com', p_number, jsonb_build_object(
    'id', (5500000000 + p_number)::text, 'number', p_number, 'name', p_number::text, 'day', '2025-12-05', 'updated', timestamptz '2025-12-05 23:40Z' + make_interval(mins => p_minute),
    'currency', p_currency, 'state', p_state, 'stateDay', '2025-12-06', 'lines', p_lines));
  perform set_config('request.jwt.claims', v_claims, true);
  return v_said;
end;
$$;
create function pg_temp.lamp(p_amount bigint default 99900) returns jsonb language sql as $$ select jsonb_build_array(pg_temp.line('77', 'Lámpara de luna', p_amount)); $$;
create function pg_temp.sales(p_number text) returns text language sql as $$
  select string_agg(p.name || ' ' || o.amount_minor || ' ' || o.state, ', ' order by p.name, o.amount_minor)
  from public.orders o join public.products p on p.user_id = o.user_id and p.id = o.product_id where o.shop_number = p_number;
$$;
create function pg_temp.waits(p_number integer) returns text language sql as $$ select waits from public.shop_orders where number = p_number; $$;
create function pg_temp.id_of(p_number integer) returns text language sql as $$ select shop_order from public.shop_orders where number = p_number; $$;
create function pg_temp.secrets() returns bigint language sql security definer as $$ select count(*) from vault.secrets where description = 'shop'; $$;

-- Opening it.
set local role authenticated;
select pg_temp.sign_in('22222222-2222-2222-2222-222222222222');
select throws_ok($$ select public.open_shop() $$, 'P0001', 'premium_only', 'by themselves is for premium');
select throws_ok($$ select public.save_shop_key('a-made-up-key') $$, 'P0001', 'not_found', 'a key belongs to a shop');
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');
select matches(public.open_shop(), '^[0-9a-f]{32}$', 'an address that nobody can guess');
select is(public.open_shop(), pg_temp.address(), 'and coming back finds the same one');
select throws_ok($$ select public.save_shop_key(' short ') $$, 'P0001', 'bad_key', 'a key cut short is refused');
select throws_ok($$ select public.save_shop_key('two words here') $$, 'P0001', 'bad_key', 'and one that is not a key');
select lives_ok($$ select public.save_shop_key(E'  a-made-up-key\n') $$, 'the key is saved');
select ok((select has_key from public.shops), 'and the shop says that it has it');
select lives_ok($$ select public.save_shop_key('another-made-up-key') $$, 'it can be changed');
select is(pg_temp.secrets(), 1::bigint, 'and the first one is not left behind');
reset role;
update public.shops set created_told_at = now(), updated_told_at = now(), refused_at = now();
set local role authenticated;
select lives_ok($$ select public.save_shop_key('another-made-up-key') $$, 'the same one can be saved again');
select ok((select created_told_at is not null and refused_at is null from public.shops), 'and what it had proved still counts');
select public.save_shop_key('a-third-made-up-key');
select ok((select created_told_at is null and updated_told_at is null from public.shops), 'but a new one has to prove itself');

-- Who may do what.
select throws_ok($$ select * from private.shop_keys $$, '42501', null, 'the table of the keys is closed');
select throws_ok($$ select * from vault.decrypted_secrets $$, '42501', null, 'and so is the vault');
select throws_ok($$ select * from public.shop_key(pg_temp.address()) $$, '42501', null, 'a person does not read a key');
select throws_ok($$ select public.refuse_shop(pg_temp.address()) $$, '42501', null, 'nor says that a notice was refused');
select throws_ok($$ select public.take_shop_order(pg_temp.address(), 'orders/create', null, 1, null) $$, '42501', null, 'nor tells an order in the name of the shop');
select throws_ok($$ insert into public.shop_orders (user_id, shop_order) values ('11111111-1111-1111-1111-111111111111', '1') $$, '42501', null, 'nor writes one');
select throws_ok($$ update public.shops set address = repeat('0', 32) $$, '42501', null, 'nor chooses an address');
select ok(not (public.export_my_data() -> 'data')::text ~ 'made-up-key', 'the download has no key');
select is(jsonb_array_length(public.export_my_data() -> 'data' -> 'shops'), 1, 'and has the shop');

reset role;
select pg_temp.sign_in('');
set local role service_role;
select results_eq($$ select * from public.shop_key(pg_temp.address()) $$, $$ values ('a-third-made-up-key', true) $$, 'the server reads it, to check who signs');
select is_empty($$ select * from public.shop_key(repeat('0', 32)) $$, 'an address that is not one has none');
select lives_ok($$ select public.refuse_shop(pg_temp.address()) $$, 'it can say that one was refused');
reset role;
select ok((select refused_at is not null from public.shops), 'and the shop says so');

set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');

-- One that is called the same enters by itself.
select is(pg_temp.tell(1041, pg_temp.lamp()), 'taken', 'a sale comes');
select is(pg_temp.sales('1041'), 'Lámpara de luna 99900 placed', 'and it is in the accounts');
select results_eq($$ select domain, created_told_at is not null, updated_told_at is null, refused_at is null from public.shops $$, $$ values ('a-shop.myshopify.com', true, true, true) $$, 'the shop says which notices came, and forgets what was refused');
select is(pg_temp.tell(1041, pg_temp.lamp()), 'taken', 'the same notice again');
select is(pg_temp.tell(1041, pg_temp.lamp(), 'shipped', 'orders/updated', 5), 'taken', 'then it leaves');
select is(pg_temp.tell(1041, pg_temp.lamp(50000), 'cancelled', 'orders/updated', 3), 'taken', 'an old one that comes late');
select is(pg_temp.sales('1041'), 'Lámpara de luna 99900 shipped', 'changes nothing');

-- In the wrong order.
select is(pg_temp.tell(1042, pg_temp.lamp(), 'shipped', 'orders/updated', 5), 'taken', 'it left before we heard of it');
select ok((select not is_new from public.shop_orders where number = 1042), 'what changed may be from before the shop was connected');
select is(pg_temp.tell(1042, pg_temp.lamp(), 'placed'), 'taken', 'and then it was made');
select is(pg_temp.sales('1042'), 'Lámpara de luna 99900 shipped', 'it did leave');
select ok((select is_new from public.shop_orders where number = 1042), 'and it is a new one');

-- One that is called something else.
select is(pg_temp.tell(1043, jsonb_build_array(pg_temp.line('90', 'Lámpara 3D', 60000), pg_temp.line('88', 'Rodillo', 39900))), 'taken', 'a product with another name');
select is(pg_temp.waits(1043), 'product', 'waits for the person to say which one it is');
select is(pg_temp.sales('1043'), null, 'and none of it is in the accounts');
select is(pg_temp.tell(1044, jsonb_build_array(pg_temp.line('90', 'Lámpara 3D', 60000), pg_temp.line('91', 'Lámpara 3D azul', 40000))), 'taken', 'another one, with a second unknown');
select is(pg_temp.tell(1045, jsonb_build_array(pg_temp.line('91', 'Lámpara 3D azul', 40000)), 'cancelled'), 'taken', 'one that was cancelled');
select is(pg_temp.waits(1045), null, 'asks nothing');
select is(public.tell_product('90', 'aaaaaaaa-0000-0000-0000-000000000001'), 1, 'the answer lets one in');
select is(pg_temp.sales('1043'), 'Lámpara de luna 60000 placed, Rodillo 39900 placed', 'whole');
select is(public.tell_product('91', 'aaaaaaaa-0000-0000-0000-000000000001'), 1, 'and the second answer the other');
select is(pg_temp.sales('1044'), 'Lámpara de luna 100000 placed', 'two products of the shop that are one here add up');
select throws_ok($$ select public.tell_product('90', gen_random_uuid()) $$, '23503', null, 'it has to be a product of theirs');

-- One that was written by hand.
select lives_ok($$ select public.save_order('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002', 1, 39900, '2025-12-05', 'a mano', 'shipped', '2025-12-06') $$, 'the person had written it');
select lives_ok($$ select public.add_entry('cccccccc-0000-0000-0000-000000000001', 'shipping', '2025-12-06', 12000, 'COP', p_product => 'aaaaaaaa-0000-0000-0000-000000000002', p_order => 'bbbbbbbb-0000-0000-0000-000000000001') $$, 'with what it cost to send');
select is(pg_temp.tell(1046, jsonb_build_array(pg_temp.line('88', 'Rodillo', 39900))), 'taken', 'and the shop tells it');
select is((select waits || ' ' || like_order from public.shop_orders where number = 1046), 'same bbbbbbbb-0000-0000-0000-000000000001', 'it asks if it is that one');
select is(pg_temp.tell(1047, jsonb_build_array(pg_temp.line('88', 'Rodillo', 39900))), 'taken', 'another one just like it');
select is(pg_temp.waits(1047), null, 'can not be the same one too');
select lives_ok($$ select public.tell_same(pg_temp.id_of(1046), true) $$, 'it is the same');
select results_eq($$ select o.note, o.state, (select sum(e.main_minor)::bigint from public.ledger_entries e where e.order_id = o.id) from public.orders o where o.shop_number = '1046' $$, $$ values ('a mano', 'shipped', 12000::bigint) $$, 'there is one, with what the person had written');
select lives_ok($$ select public.save_order('bbbbbbbb-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 70000, '2025-12-05') $$, 'one more by hand');
select is(pg_temp.tell(1048, pg_temp.lamp(70000)), 'taken', 'and one of the shop like it');
select lives_ok($$ select public.tell_same(pg_temp.id_of(1048), false) $$, 'this time it is another sale');
select is((select count(*) from public.orders where amount_minor = 70000), 2::bigint, 'and there are two');

-- Another currency, and what isn't a sale.
select is(pg_temp.tell(1049, pg_temp.lamp(2500), p_currency => 'USD'), 'taken', 'one in dollars');
select is(coalesce(pg_temp.sales('1049'), pg_temp.waits(1049)), 'currency', 'is not added to pesos');

-- Which ones never came.
create function pg_temp.numbers(p_state text) returns text language sql as $$ select string_agg(name, ' ' order by number) from public.shop_row() where state = p_state; $$;
select is(pg_temp.numbers('missing'), null, 'none is missing');
select is(pg_temp.tell(1053, pg_temp.lamp()), 'taken', 'four numbers later');
select is(pg_temp.numbers('missing'), null, 'none is missing yet');
select is(pg_temp.numbers('soon'), '1050 1051 1052', 'the ones between may still be on their way');
reset role;
update public.shop_orders set heard_at = now() - interval '4 hours 1 minute';
update public.shops set since = '2025-12-04';
select is(public.take_shop_order(pg_temp.address(), 'orders/updated', null, 1050, null), 'test', 'a test of the shop is not a sale');
set local role authenticated;
select is(pg_temp.numbers('missing'), '1051 1052', 'four hours later they are missing, but not the test');
select lives_ok($$ select public.not_sales(array[1051]) $$, 'the person says that one was not a sale');
select lives_ok($$ select public.import_orders(jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'number', '1052', 'product', 'aaaaaaaa-0000-0000-0000-000000000001', 'units', 1, 'amount', 5000, 'day', '2025-12-05', 'state', 'placed', 'state_day', '2025-12-05')), true) $$, 'and brings the other with the file');
select results_eq($$ select number, state from public.shop_row() where number between 1049 and 1053 $$, $$ values (1049, 'here'), (1050, 'no_sale'), (1051, 'no_sale'), (1052, 'here'), (1053, 'here') $$, 'each number says what is known of it');
select is((select min(number) || ' ' || max(number) from public.shop_row()), '1041 1053', 'from the first new one to the last');
select throws_ok($$ select private.shop_row('11111111-1111-1111-1111-111111111111') $$, '42501', null, 'nobody asks for the row of someone else');

-- The file answers what was waiting.
select is(pg_temp.tell(1054, jsonb_build_array(pg_temp.line('92', 'Masajeador', 80000))), 'taken', 'one that waits');
select lives_ok($$ select public.import_orders(jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'number', '1054', 'product', 'aaaaaaaa-0000-0000-0000-000000000002', 'units', 1, 'amount', 80000, 'day', '2025-12-05', 'state', 'placed', 'state_day', '2025-12-05')), true) $$, 'comes with the file, where the person said what it is');
select is(coalesce(pg_temp.waits(1054), pg_temp.sales('1054')), 'Rodillo 80000 placed', 'so nothing is asked, and it is there once');

-- Someone else.
select pg_temp.sign_in('22222222-2222-2222-2222-222222222222');
select is((select count(*) from public.shops) + (select count(*) from public.shop_orders) + (select count(*) from public.shop_products), 0::bigint, 'nobody sees the shop of another person');
select throws_ok($$ select public.tell_same(pg_temp.id_of(1041), true) $$, 'P0001', 'not_found', 'nor answers for them');
select is(public.tell_product('77', null), 0, 'an answer about nothing lets nothing in');

-- Too many in a day.
reset role;
select pg_temp.sign_in('');
insert into public.shop_orders (user_id, shop_order, number, name, day, updated_at, currency, state, state_day, lines, is_new, heard_at)
select '11111111-1111-1111-1111-111111111111', 'many' || n, 100000 + n, 'many' || n, '2025-12-05', now(), 'COP', 'cancelled', '2025-12-05', '[]', false, now() - interval '2 hours' from generate_series(1, 5000) n;
select is(pg_temp.tell(1060, pg_temp.lamp()), 'ignored', 'five thousand in a day is not a shop any more');
select is(pg_temp.tell(1041, pg_temp.lamp(), 'delivered', 'orders/updated', 9), 'taken', 'but what changes of the ones it has still comes');
delete from public.shop_orders where shop_order like 'many%';

-- Premium ends.
update public.entitlements set granted_until = now() - interval '1 minute';
select results_eq($$ select takes from public.shop_key(pg_temp.address()) $$, $$ values (false) $$, 'without premium the server is told not to take them');
select is(pg_temp.tell(1061, pg_temp.lamp()), 'ignored', 'and one that slips through is not taken');

-- Another shop with the same address: its numbers begin again.
update public.entitlements set granted_until = null;
select is(public.take_shop_order(pg_temp.address(), 'orders/updated', 'another-shop.myshopify.com', 7, null), 'test', 'the person moves the key to another shop');
select results_eq($$ select domain, since > now() - interval '1 minute', created_told_at is null, updated_told_at is not null, not_sales from public.shops $$, $$ values ('another-shop.myshopify.com', true, true, true, array[7]) $$, 'what was known of the first one is no longer about this one');

-- Closing it.
set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');
select lives_ok($$ select public.close_shop() $$, 'it can be closed');
select results_eq($$ select (select count(*) from public.shops), pg_temp.secrets(), (select count(*) > 5 from public.orders where shop_number is not null) $$, $$ values (0::bigint, 0::bigint, true) $$, 'the key goes, and the sales stay');
select public.open_shop(), public.save_shop_key('a-made-up-key');
reset role;
select is(pg_temp.secrets(), 1::bigint, 'opened again');
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select is(pg_temp.secrets(), 0::bigint, 'deleting the account leaves no key behind');

select * from finish();
rollback;
