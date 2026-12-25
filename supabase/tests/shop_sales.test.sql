-- The same sale told by a shop, by the file of a supplier and by hand is one, in whatever order they come.
begin;

create extension if not exists pgtap with schema extensions;

select plan(65);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
insert into public.products (id, user_id, name)
select p.id::uuid, u.id, p.name
from auth.users u, (values ('aaaaaaaa-0000-0000-0000-000000000001', 'lamp'), ('aaaaaaaa-0000-0000-0000-000000000002', 'roller'), ('aaaaaaaa-0000-0000-0000-000000000003', 'other')) p (id, name)
where u.email like 'user-_@example.com';

create function pg_temp.sign_in(p_user text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.product(p_name text) returns uuid language sql as $$ select id from public.products where name = p_name limit 1; $$;
/** An id that is always the same for the same text, as the app makes them. */
create function pg_temp.id(p_text text) returns uuid language sql as $$ select md5(p_text)::uuid; $$;
/** The rows of an order in the file of the shop: `{"lamp": 99900}`. */
create function pg_temp.shop(p_number text, p_parts jsonb, p_state text default 'placed', p_day date default '2025-12-03', p_look boolean default false) returns text language sql as $$
  select string_agg(i.done, ' ' order by i.done) from public.import_orders((
    select jsonb_agg(jsonb_build_object('id', pg_temp.id(p_number || p_day || p.key), 'number', p_number, 'product', pg_temp.product(p.key), 'units', 1, 'amount', p.value::bigint, 'day', p_day, 'state', p_state, 'state_day', p_day))
    from jsonb_each_text(p_parts) p), true, p_look) i;
$$;
/** A row of the file of the supplier, which has an id of its own and, if it knows it, the number of the shop. */
create function pg_temp.dropi(p_id text, p_number text, p_product text, p_amount bigint, p_state text, p_day date default '2025-12-04') returns jsonb language sql as $$
  select jsonb_build_object('id', pg_temp.id(p_id), 'number', p_number, 'product', pg_temp.product(p_product), 'units', 1, 'amount', p_amount, 'day', p_day, 'state', p_state, 'state_day', p_day + 4, 'shipping', 14500);
$$;
create function pg_temp.bring(variadic p_orders jsonb[]) returns text language sql as $$
  select string_agg(i.done || coalesce(' +' || i.shipping, ''), ', ' order by i.done) from public.import_orders(to_jsonb(p_orders)) i;
$$;
/** What the person sees of the sales with a number. */
create function pg_temp.sales(p_number text) returns text language sql as $$
  select string_agg(p.name || ' ' || o.amount_minor || ' ' || o.state, ', ' order by p.name, o.state)
  from public.orders o join public.products p on p.user_id = o.user_id and p.id = o.product_id where o.shop_number = p_number;
$$;
/** What the ledger adds up for them. What was reversed is there twice, with the other sign. */
create function pg_temp.ledger(p_number text, p_type text) returns bigint language sql as $$
  select coalesce(sum(e.main_minor), 0)::bigint from public.ledger_entries e
  join public.orders o on o.user_id = e.user_id and o.id = e.order_id where o.shop_number = p_number and e.type = p_type;
$$;

set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');

-- The file of the shop, twice.
select is(pg_temp.shop('1041', '{"lamp": 108475, "roller": 43325}'), 'saved saved', 'an order with two products is two sales');
select is(pg_temp.shop('1041', '{"lamp": 108475, "roller": 43325}'), 'kept kept', 'and the same file again adds nothing');
select is(pg_temp.sales('1041'), 'lamp 108475 placed, roller 43325 placed', 'they add up to what the customer pays');
select is(pg_temp.shop('1041', '{"lamp": 108475, "roller": 43325}', 'shipped'), 'moved moved', 'a later file moves both');

-- Then the supplier's, with one row for the whole parcel, a day later.
select is(pg_temp.bring(pg_temp.dropi('d-1', '1041', 'lamp', 151800, 'delivered')), 'moved +14500', 'the row of the supplier is about both, and says what the shipping cost');
select is(pg_temp.sales('1041'), 'lamp 108475 delivered, roller 43325 delivered', 'both arrived, with the amounts of the shop');
select is(pg_temp.ledger('1041', 'sale'), 151800::bigint, 'the sale is once in the ledger');
select is(pg_temp.ledger('1041', 'shipping'), 14500::bigint, 'and so is the shipping');
select is(pg_temp.bring(pg_temp.dropi('d-1', '1041', 'lamp', 151800, 'delivered')), 'kept', 'the same row again adds nothing');
select is(pg_temp.ledger('1041', 'shipping'), 14500::bigint, 'nor a second shipping');
select is(pg_temp.shop('1041', '{"lamp": 108475, "roller": 43325}', 'shipped'), 'stays stays', 'an old file of the shop takes nothing back');

-- The other way round: the supplier first.
select is(pg_temp.bring(pg_temp.dropi('d-2', '1042', 'lamp', 151800, 'delivered')), 'saved +14500', 'the supplier tells it first, as one product');
select is(pg_temp.shop('1042', '{"lamp": 108475, "roller": 43325}', 'shipped', '2025-12-03'), 'moved saved', 'the shop shares it out');
select is(pg_temp.sales('1042'), 'lamp 108475 delivered, roller 43325 delivered', 'the second product came in the same parcel');
select is(pg_temp.ledger('1042', 'sale'), 151800::bigint, 'and the sale is still what the customer paid');
select is(pg_temp.bring(pg_temp.dropi('d-2', '1042', 'lamp', 151800, 'delivered')), 'kept', 'the file of the supplier again changes nothing');
select is(pg_temp.ledger('1042', 'sale'), 151800::bigint, 'nor counts it twice');

-- Two suppliers send one order in two parcels.
select is(pg_temp.bring(pg_temp.dropi('d-3', '1043', 'lamp', 99900, 'delivered'), pg_temp.dropi('d-4', '1043', 'roller', 39900, 'returned')), 'saved +14500, saved +14500', 'two rows with the number of one order and other products are two sales');
select is(pg_temp.shop('1043', '{"lamp": 99900, "roller": 39900}', 'shipped'), 'stays stays', 'the shop knows them');
select is(pg_temp.sales('1043'), 'lamp 99900 delivered, roller 39900 returned', 'each one ended its own way');
select is(pg_temp.shop('1044', '{"lamp": 99900, "roller": 39900}'), 'saved saved', 'and when the shop tells it first');
select is(pg_temp.bring(pg_temp.dropi('d-5', '1044', 'lamp', 99900, 'delivered'), pg_temp.dropi('d-6', '1044', 'roller', 39900, 'returned')), 'moved +14500, moved +14500', 'each row moves its own product');
select is(pg_temp.sales('1044'), 'lamp 99900 delivered, roller 39900 returned', 'with nothing repeated');

-- The supplier cancels a parcel and makes another for the same order.
select is(pg_temp.shop('1045', '{"lamp": 99900}'), 'saved', 'one more of the shop');
select is(pg_temp.bring(pg_temp.dropi('d-8', '1045', 'lamp', 99900, 'delivered'), pg_temp.dropi('d-7', '1045', 'lamp', 99900, 'cancelled')), 'moved, saved +14500', 'the one that was made again is the one that sold');
select is(pg_temp.ledger('1045', 'sale'), 99900::bigint, 'once');
select is(pg_temp.bring(pg_temp.dropi('d-8', '1045', 'lamp', 99900, 'delivered'), pg_temp.dropi('d-7', '1045', 'lamp', 99900, 'cancelled')), 'kept, kept', 'and bringing it again changes nothing');
select is(pg_temp.shop('1045', '{"lamp": 99900}'), 'stays', 'nor does the shop');
select is(pg_temp.sales('1045'), 'lamp 99900 cancelled, lamp 99900 delivered', 'the first one stays cancelled');

-- The person called it something else in each file.
select is(pg_temp.bring(pg_temp.dropi('d-9', '1046', 'other', 99900, 'shipped')), 'saved +14500', 'the supplier has another name for it');
select is(pg_temp.shop('1046', '{"lamp": 99900}'), 'stays', 'the shop recognizes it by its number');
select is(pg_temp.sales('1046'), 'other 99900 shipped', 'and it stays with the product that the person said');

-- What the person corrected, and what they didn't.
select lives_ok($$ select public.save_order((select id from public.orders where shop_number = '1045' and state = 'delivered'), pg_temp.product('other'), 1, 80000, '2025-12-04') $$, 'the person corrects the product and the amount');
select is(pg_temp.shop('1045', '{"lamp": 95000}', 'shipped'), 'stays', 'the shop still recognizes it');
select is(pg_temp.sales('1045'), 'lamp 99900 cancelled, other 80000 delivered', 'and what was corrected stays');
select is(pg_temp.shop('1041', '{"lamp": 98475, "roller": 43325}', 'shipped'), 'moved stays', 'an amount that nobody corrected follows the shop');
select is(pg_temp.ledger('1041', 'sale'), 141800::bigint, 'also in the ledger');
select is(pg_temp.shop('1041', '{"lamp": 99900}', 'placed', '2026-01-04'), 'saved', 'the same number a month later is another shop');

select is(pg_temp.shop('1049', '{"lamp": 99900}'), 'saved', 'one more of the shop');
select lives_ok($$ select public.save_order((select id from public.orders where shop_number = '1049'), pg_temp.product('lamp'), 1, 99900, '2025-10-01') $$, 'the person corrects the day by more than a month');
select is(pg_temp.shop('1049', '{"lamp": 99900}'), 'kept', 'the same file still knows which one it is');

-- Two colors in the shop that are one product here.
create function pg_temp.colors(p_state text) returns text language sql as $$
  select string_agg(i.done, ' ') from public.import_orders(jsonb_build_array(
    pg_temp.dropi('red', '1050', 'lamp', 60000, p_state) - 'shipping', pg_temp.dropi('blue', '1050', 'lamp', 40000, p_state) - 'shipping'), true) i;
$$;
select is(pg_temp.colors('placed'), 'saved', 'two rows of the same product are one sale');
select is(pg_temp.sales('1050'), 'lamp 100000 placed', 'with what both add up to');
select is(pg_temp.colors('placed'), 'kept', 'and the same file again adds nothing');
select is((select units from public.orders where shop_number = '1050'), 2, 'the units add up too');

-- A file that already came, and now says the number too.
select is(pg_temp.bring(pg_temp.dropi('d-10', null, 'lamp', 99900, 'shipped')), 'saved +14500', 'a file with no number');
select is(pg_temp.bring(pg_temp.dropi('d-10', '1047', 'lamp', 99900, 'shipped')), 'kept', 'the same one with it');
select is(pg_temp.shop('1047', '{"lamp": 99900}'), 'stays', 'is the one of the shop');
select is(pg_temp.sales('1047'), 'lamp 99900 shipped', 'and only one');

-- Looking.
create temporary table before on commit drop as select (select count(*) from public.orders) as orders, (select count(*) from public.ledger_entries) as entries, (select count(*) from public.products) as products;
select is((select string_agg(i.done || coalesce(' +' || i.shipping, ''), ', ' order by i.done, i.shipping nulls first) from public.import_orders(jsonb_build_array(
  pg_temp.dropi('d-11', '1048', 'lamp', 99900, 'delivered'), pg_temp.dropi('d-12', '1047', 'lamp', 99900, 'delivered'),
  pg_temp.dropi('d-13', null, 'lamp', 5000, 'placed') || '{"product": "aaaaaaaa-0000-0000-0000-00000000000f"}'), p_look => true) i), 'moved, saved, saved +14500', 'says what it would do, also with a product that does not exist yet');
select results_eq($$ select (select count(*) from public.orders), (select count(*) from public.ledger_entries), (select count(*) from public.products) $$, $$ select * from before $$, 'and does none of it');

-- What the person says of one part is said of the parcel.
create function pg_temp.say(p_product text, p_number text, p_state text, p_day date) returns text language sql as $$
  select public.set_order_state((select o.id from public.orders o where o.shop_number = p_number and o.product_id = pg_temp.product(p_product)), p_state, p_day)::text;
$$;
select is(pg_temp.shop('1060', '{"lamp": 60000, "roller": 40000}', 'shipped'), 'saved saved', 'two products in a parcel');
select lives_ok($$ select pg_temp.say('lamp', '1060', 'delivered', '2025-12-08') $$, 'the person says that one arrived');
select is(pg_temp.sales('1060'), 'lamp 60000 delivered, roller 40000 delivered', 'so did the other');
select is(pg_temp.ledger('1060', 'sale'), 100000::bigint, 'and the whole sale is in the ledger');
select lives_ok($$ select pg_temp.say('roller', '1060', 'shipped', '2025-12-03') $$, 'it was a mistake');
select is(pg_temp.sales('1060') || ' ' || pg_temp.ledger('1060', 'sale'), 'lamp 60000 shipped, roller 40000 shipped 0', 'and both go back');
select pg_temp.say('lamp', '1060', 'returned', '2025-12-09');
select is(pg_temp.sales('1060'), 'lamp 60000 returned, roller 40000 returned', 'a parcel comes back whole');
select is(pg_temp.shop('1061', '{"lamp": 60000, "roller": 40000}'), 'saved saved', 'two products that leave on their own');
select is(pg_temp.bring(pg_temp.dropi('d-61', '1061', 'lamp', 60000, 'shipped')), 'moved +14500', 'one of them with a supplier');
select pg_temp.say('lamp', '1061', 'delivered', '2025-12-09');
select is(pg_temp.sales('1061'), 'lamp 60000 delivered, roller 40000 placed', 'are two parcels');
select pg_temp.say('roller', '1061', 'delivered', '2025-12-09'), pg_temp.say('roller', '1061', 'placed', '2025-12-03');
select is(pg_temp.sales('1061'), 'lamp 60000 delivered, roller 40000 placed', 'also when they arrive on the same day and one was a mistake');

-- Someone else with a shop that counts the same.
select pg_temp.sign_in('22222222-2222-2222-2222-222222222222');
select is(pg_temp.shop('1041', '{"lamp": 50000}'), 'saved', 'the number of someone else is another order');
select is((select count(*) from public.orders), 1::bigint, 'and each one sees their own');
select throws_ok($$ select public.import_orders(jsonb_build_array(pg_temp.dropi('x', null, 'lamp', 5000, 'placed')), true) $$, '23502', null, 'an order of a shop has a number');

select * from finish();
rollback;
