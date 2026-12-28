-- What goes on in a shop that isn't the usual: what comes first, what changes, two shops, and what was written by hand a little differently.
begin;

create extension if not exists pgtap with schema extensions;

select plan(40);
-- Whoever runs this may have a shop of their own in the local database. All of it is undone at the end.
delete from public.shops;

insert into public.invitations (email) values ('user-a@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}');
insert into public.entitlements (user_id, granted, granted_note) values ('11111111-1111-1111-1111-111111111111', true, 'test');
insert into public.products (id, user_id, name)
values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Lamp'), ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Roller');
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-1111-1111-111111111111', 'role', 'authenticated')::text, true);
select public.open_shop(), public.save_shop_key('a-made-up-key');

/** The products of an order: `{"Lamp": 99900}`. */
create function pg_temp.lines(p_parts jsonb) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('product', p.key, 'title', p.key, 'units', 1, 'amount', p.value::bigint)) from jsonb_each_text(p_parts) p;
$$;
/** A notice, as the function that listens passes it on. Each shop has its own ids, and may repeat the numbers of another. */
create function pg_temp.tell(p_number integer, p_parts jsonb, p_state text default 'placed', p_topic text default 'orders/create', p_minute integer default 0, p_shop text default 'one', p_day date default '2025-12-05') returns text language sql as $$
  select public.take_shop_order((select address from public.shops), p_topic, p_shop || '-shop.myshopify.com', p_number, jsonb_build_object(
    'id', (abs(hashtext(p_shop))::bigint * 100000 + p_number)::text, 'number', p_number, 'name', p_number::text, 'day', p_day, 'updated', timestamptz '2025-12-05 23:40Z' + make_interval(mins => p_minute),
    'currency', 'COP', 'state', p_state, 'stateDay', p_day + 1, 'lines', pg_temp.lines(p_parts)));
$$;
/** An order in the file of the shop. */
create function pg_temp.file(p_number text, p_parts jsonb) returns text language sql as $$
  select string_agg(i.done, ' ') from public.import_orders((
    select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'number', p_number, 'product', (select id from public.products where name = p.key), 'units', 1, 'amount', p.value::bigint, 'day', '2025-12-05', 'state', 'placed', 'state_day', '2025-12-05'))
    from jsonb_each_text(p_parts) p), true) i;
$$;
create function pg_temp.hand(p_amount bigint, p_day date, p_product text default 'Lamp') returns void language sql as $$
  select public.save_order(gen_random_uuid(), (select id from public.products where name = p_product), 1, p_amount, p_day);
$$;
create function pg_temp.sales(p_number text) returns text language sql as $$
  select string_agg(p.name || ' ' || o.amount_minor || ' ' || o.state, ', ' order by p.name, o.amount_minor, o.state)
  from public.orders o join public.products p on p.user_id = o.user_id and p.id = o.product_id where o.shop_number = p_number;
$$;
create function pg_temp.waits(p_number integer) returns text language sql as $$ select string_agg(coalesce(waits, 'in'), ' ' order by heard_at) from public.shop_orders where number = p_number; $$;
create function pg_temp.missing() returns text language sql as $$
  select string_agg(number::text, ' ' order by number) from private.shop_row('11111111-1111-1111-1111-111111111111', now() + interval '5 hours') where state = 'missing';
$$;

-- Someone connects the shop and then sends an order from before. Nobody knows yet where the new ones begin.
select is(pg_temp.tell(1041, '{"Lamp": 99900}', 'shipped', 'orders/updated'), 'taken', 'the first thing that comes is about an old order');
select is(pg_temp.missing(), null, 'so the ones before it are not missing');
select is(private.shop_needs('11111111-1111-1111-1111-111111111111', now() + interval '5 hours'), 0, 'and nothing is asked about them');
select is(pg_temp.tell(1043, '{"Lamp": 99900}'), 'taken', 'the first new one');
select is(pg_temp.tell(1045, '{"Lamp": 99900}'), 'taken', 'and another');
select is(pg_temp.missing(), '1044', 'from the first new one on, a hole is one that is missing');

-- Free with the file first, and by itself later. A product was given back before the shop told anything.
select is(pg_temp.file('1060', '{"Lamp": 66667, "Roller": 33333}'), 'saved saved', 'the file brings an order with two products');
select is(pg_temp.tell(1060, '{"Lamp": 100000}', 'placed', 'orders/updated'), 'taken', 'and the shop tells it with one');
select is(pg_temp.sales('1060'), 'Lamp 100000 placed, Roller 33333 cancelled', 'the one that was taken out is not counted any more');

-- An app of the shop adds a product after the sale, and nobody knows it here.
select is(pg_temp.tell(1070, '{"Lamp": 99900}'), 'taken', 'a sale that is in the accounts');
select is(pg_temp.tell(1070, '{"Lamp": 99900, "New thing": 30000}', 'shipped', 'orders/updated', 1), 'taken', 'gets a product that is not known, and leaves');
select is(pg_temp.waits(1070) || ': ' || pg_temp.sales('1070'), 'product: Lamp 99900 shipped', 'what is known goes on, and only the rest waits');
select is(pg_temp.tell(1070, '{"Lamp": 99900, "New thing": 30000}', 'cancelled', 'orders/updated', 2), 'taken', 'then it is cancelled');
select is(pg_temp.waits(1070) || ': ' || pg_temp.sales('1070'), 'in: Lamp 99900 cancelled', 'and there is nothing left to ask');
select is(pg_temp.tell(1071, '{"Lamp": 99900}'), 'taken', 'another one');
select is(pg_temp.tell(1071, '{"New thing": 120000}', 'placed', 'orders/updated', 1), 'taken', 'whose product was changed for one that is not known');
select is(pg_temp.waits(1071) || ': ' || pg_temp.sales('1071'), 'product: Lamp 99900 cancelled', 'does not go on counting the first one');
select is(public.tell_product('New thing', (select id from public.products where name = 'Roller')), 1, 'the answer');
select is(pg_temp.sales('1071'), 'Lamp 99900 cancelled, Roller 120000 placed', 'brings the rest');

-- The clock of Shopify counts seconds, and two things can happen in one.
select is(pg_temp.tell(1080, '{"Lamp": 99900}') || pg_temp.tell(1080, '{"Lamp": 99900}', 'cancelled', 'orders/updated'), 'takentaken', 'made and cancelled in the same second');
select is(pg_temp.sales('1080'), 'Lamp 99900 cancelled', 'is cancelled');
select is(pg_temp.tell(1081, '{"Lamp": 99900}', 'cancelled', 'orders/updated') || pg_temp.tell(1081, '{"Lamp": 99900}'), 'takentaken', 'also when the news comes first');
select is((select state from public.shop_orders where number = 1081) || pg_temp.waits(1081), 'cancelledin', 'and it does not come back');

-- Written by hand a little differently: the next morning, or without what the customer pays for the shipping.
select pg_temp.hand(81000, '2025-12-07');
select is(pg_temp.tell(1090, '{"Lamp": 81000}') || ' ' || pg_temp.waits(1090), 'taken same', 'two days later with the same price: it asks');
select pg_temp.hand(50000, '2025-12-05', 'Roller');
select is(pg_temp.tell(1091, '{"Roller": 58000}') || ' ' || pg_temp.waits(1091), 'taken same', 'the same day with another price: it asks');
select public.tell_same((select shop_order from public.shop_orders where number = 1091), true);
select is(pg_temp.sales('1091'), 'Roller 58000 placed', 'and there is one, with what the customer pays');
select pg_temp.hand(45000, '2025-12-04', 'Roller');
select is(pg_temp.tell(1092, '{"Roller": 58000}') || ' ' || pg_temp.waits(1092), 'taken in', 'with another day and another price there is no reason to ask');
select pg_temp.hand(58000, '2025-12-08', 'Roller');
select is(pg_temp.tell(1093, '{"Roller": 58000}') || ' ' || pg_temp.waits(1093), 'taken in', 'nor three days later');
-- The one that is most alike is the one to ask about, whichever comes first. The other would enter without asking, and be counted twice.
select pg_temp.hand(39900, '2025-12-12', 'Roller');
select is(pg_temp.tell(1094, '{"Roller": 43000}', p_day => '2025-12-12') || ' ' || pg_temp.waits(1094), 'taken same', 'the same day with another price: it asks');
select is(pg_temp.tell(1095, '{"Roller": 39900}', p_day => '2025-12-12') || ' ' || pg_temp.waits(1095), 'taken same', 'one with the same price too: it asks about this one');
select is(pg_temp.waits(1094) || ' ' || pg_temp.sales('1094'), 'in Roller 43000 placed', 'and the first one was another sale');
select is(pg_temp.tell(1096, '{"Roller": 41000}', p_day => '2025-12-12') || ' ' || pg_temp.waits(1096) || ' ' || pg_temp.waits(1095), 'taken in same', 'one that is less alike does not take it');
select public.tell_same((select shop_order from public.shop_orders where number = 1095), true);
select is((select count(*)::integer from public.orders where placed_on = '2025-12-12'), 3, 'three sales in all, and none twice');

-- Every new shop of Shopify begins at the same number, and whoever tries products opens more than one.
select is(pg_temp.tell(1100, '{"Lamp": 99900}') || pg_temp.tell(1101, '{"Lamp": 99900}') || pg_temp.tell(1102, '{"Lamp": 99900}'), 'takentakentaken', 'three sales of the first shop');
select is(pg_temp.tell(1100, '{"Lamp": 77000}', p_shop => 'two', p_day => '2025-12-20'), 'taken', 'the second one tells its own with the same number and product');
select is(pg_temp.sales('1100'), 'Lamp 77000 placed, Lamp 99900 placed', 'and they are two sales');
select is(pg_temp.tell(1101, '{"Roller": 40000}', p_shop => 'two', p_day => '2025-12-20') || ' ' || pg_temp.sales('1101'), 'taken Lamp 99900 placed, Roller 40000 placed', 'with another product, it does not cancel the one of the first');
update public.shops set since = '2025-12-15';
select is(pg_temp.tell(1103, '{"Lamp": 77000}', p_shop => 'two', p_day => '2025-12-20'), 'taken', 'one of the second never came');
update public.shop_orders set heard_at = '2025-12-06' where day < '2025-12-15';
select is(pg_temp.missing(), '1102', 'and the sale of the first with that number does not hide it');

select pg_temp.hand(66000, '2025-12-20');
select is(pg_temp.tell(1092, '{"Lamp": 66000}', p_shop => 'two', p_day => '2025-12-20') || ' ' || pg_temp.waits(1092), 'taken in same', 'nor is it taken for one that is already in');

select * from finish();
rollback;
