-- When the person and Meta both say what was spent on a day: nothing is counted twice, nothing is hidden, and the limit of a test never depends
-- on what was written being all of it.
begin;

create extension if not exists pgtap with schema extensions;

select plan(46);
-- Whoever runs this may have connected Meta in the local database. All of it is undone at the end.
delete from public.meta_links;

insert into public.invitations (email) values ('user-a@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}');
insert into public.entitlements (user_id, granted, granted_note) values ('11111111-1111-1111-1111-111111111111', true, 'test');
insert into public.products (id, user_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Lamp'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Roller');
insert into public.product_tests (id, user_id, product_id, loss_limit, daily, started_on, verdict, snapshot) values
  ('bbbbbbbb-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001', 100000, 20000, '2025-12-10', 'test', '{}');
insert into public.campaigns (id, user_id, product_id, channel) values
  ('bbbbbbbb-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001', 'whatsapp');
insert into public.ads (user_id, campaign_id, number, angle, text, title, proposed)
select '11111111-1111-1111-1111-111111111111', 'bbbbbbbb-0000-0000-0000-000000000001', a.number, a.angle, 'Text', 'Title', 'Text' from (values (1, 'problem'), (2, 'seen')) a (number, angle);
insert into public.meta_ads (user_id, meta_ad, name, place, product_id, ad_number) values
  ('11111111-1111-1111-1111-111111111111', '1', 'One', 'product', 'aaaaaaaa-0000-0000-0000-000000000001', 1),
  ('11111111-1111-1111-1111-111111111111', '2', 'Two', 'product', 'aaaaaaaa-0000-0000-0000-000000000002', null),
  ('11111111-1111-1111-1111-111111111111', '3', 'Three', 'none', null, null);

create function pg_temp.a() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
create function pg_temp.lamp() returns uuid language sql as $$ select 'aaaaaaaa-0000-0000-0000-000000000001'::uuid $$;
create function pg_temp.roller() returns uuid language sql as $$ select 'aaaaaaaa-0000-0000-0000-000000000002'::uuid $$;
/** A reading of a moment in Bogotá. Each day is the ad, the day and what it spent. */
create function pg_temp.read(p_at text, variadic p_days text[]) returns void language sql security definer as $$
  select public.take_meta(pg_temp.a(), '77', (p_at || ' America/Bogota')::timestamptz, false, (
    select jsonb_agg(jsonb_build_object('id', d.ad, 'name', 'Ad ' || d.ad, 'days', d.days)) from (
      select split_part(p, ' ', 1) as ad, jsonb_agg(jsonb_build_object('day', '2025-' || split_part(p, ' ', 2), 'amount', split_part(p, ' ', 3)::bigint, 'chats', 1, 'clicks', 0)) as days from unnest(p_days) p group by 1
    ) d));
$$;
/** They write by hand what they spent on a day, of a product or of none. */
create function pg_temp.write(p_day text, p_amount integer, p_product uuid default null) returns void language plpgsql as $$
begin
  perform public.add_entry(gen_random_uuid(), 'ad_spend', ('2025-' || p_day)::date, p_amount, 'COP', p_product => p_product);
end;
$$;
/** What the accounts have of a day, by product. */
create function pg_temp.book(p_day text) returns text language sql as $$
  select string_agg(b.name || ' ' || b.sum, ', ' order by b.name) from (
    select coalesce(p.name, 'none') as name, sum(e.main_minor) from public.ledger_entries e left join public.products p on p.id = e.product_id
    where e.type = 'ad_spend' and e.day = ('2025-' || p_day)::date group by 1 having sum(e.main_minor) <> 0
  ) b;
$$;
/** What isn't there and counts. */
create function pg_temp.pending(p_day text) returns text language sql as $$
  select string_agg(coalesce(p.name, 'none') || ' ' || m.main_minor, ', ' order by coalesce(p.name, 'none')) from public.meta_pending() m left join public.products p on p.id = m.product_id where m.day = ('2025-' || p_day)::date;
$$;
/** What is asked: what Meta says and what they wrote. */
create function pg_temp.apart(p_day text) returns text language sql as $$
  select string_agg(coalesce(p.name, 'none') || ' ' || m.meta_minor || ' ' || m.noted_minor, ', ' order by coalesce(p.name, 'none')) from public.meta_apart() m left join public.products p on p.id = m.product_id where m.day = ('2025-' || p_day)::date;
$$;
create function pg_temp.tell(p_product uuid, p_day text, p_answer text) returns void language sql as $$ select public.tell_meta_days(p_product, array[('2025-' || p_day)::date], p_answer); $$;
create function pg_temp.limits(p_day text) returns text language sql security definer as $$
  select coalesce(string_agg(r.n::text, ', ' order by r.n), '') from private.limits_reached(pg_temp.a(), ('2025-' || p_day)::date) r where not r.guessed;
$$;
create function pg_temp.told(p_at text) returns text language plpgsql security definer as $$
begin
  perform private.make_meta_notice(pg_temp.a(), (p_at || ' America/Bogota')::timestamptz);
  return (select coalesce(string_agg(n.kind || ' ' || to_char(n.day, 'DD') || coalesce(' ' || n.n, ''), ', ' order by n.created_at, n.kind), '') from public.notices n where n.user_id = pg_temp.a() and n.kind like 'meta%');
end;
$$;
create function pg_temp.totals() returns text language sql as $$ select string_agg(a.number || ': ' || coalesce(a.spent_minor || ' ' || a.contacts, '-'), ', ' order by a.number) from public.ads a; $$;
create function pg_temp.complete() returns text language sql as $$ select to_char(ads_complete_to, 'MM-DD') from public.product_tests; $$;

do $$ begin perform public.meta_turn(pg_temp.a(), 'key'); end $$;
select public.save_meta_key(pg_temp.a(), 'a-made-up-key-of-meta-01', null);
select public.choose_meta(pg_temp.a(), '77', 'Mine', 'COP', 'America/Bogota');
update public.meta_links set since = '2025-10-01';
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.a(), 'role', 'authenticated')::text, true);

-- Today. They write a part at noon, and Meta says that it is past the limit.
select pg_temp.write('12-10', 20000, pg_temp.lamp());
select pg_temp.read('2025-12-10 18:00', '1 12-10 105000');
select is(pg_temp.pending('12-10'), 'Lamp 85000', 'what they wrote is taken off, and the rest counts');
select is(pg_temp.limits('12-10'), '80, 100', 'so a part written at noon doesn''t turn the limit off');
select is(pg_temp.told('2025-12-10 18:00'), '', 'nothing is asked while the day isn''t over');
select pg_temp.read('2025-12-11 09:00', '1 12-10 105000');
select is(pg_temp.book('12-10'), 'Lamp 20000', 'in the accounts theirs stays');
select is(pg_temp.apart('12-10'), 'Lamp 105000 20000', 'and it is asked');
select is(pg_temp.limits('12-11'), '80, 100', 'the limit doesn''t wait for the answer');
select is(pg_temp.told('2025-12-11 09:10'), 'meta_apart 11 1', 'which they are told that is missing');
select is(pg_temp.told('2025-12-12 09:10'), 'meta_apart 11 1', 'once for the same day');
select pg_temp.tell(pg_temp.lamp(), '12-10', 'kept');
select is(pg_temp.pending('12-10') is null and pg_temp.limits('12-11') = '', true, 'if they say that theirs is right, theirs is what counts');

-- A trifle isn't asked, and it isn't a part that is missing either.
select pg_temp.write('12-11', 9800, pg_temp.lamp());
select pg_temp.read('2025-12-12 09:00', '1 12-11 10000');
select is(pg_temp.pending('12-11') is null and pg_temp.apart('12-11') is null, true, 'a small difference is of nobody');

-- Written when Meta's was already in the accounts.
select pg_temp.read('2025-12-13 09:00', '1 12-12 35000');
select is(pg_temp.book('12-12'), 'Lamp 35000', 'a day of Meta is in the accounts');
select pg_temp.write('12-12', 5000, pg_temp.lamp());
select pg_temp.read('2025-12-13 12:00', '1 12-12 35000');
select is(pg_temp.book('12-12'), 'Lamp 40000', 'much less than that is something else, and it adds up');
select is(pg_temp.apart('12-12'), null, 'with nothing to ask');
select pg_temp.read('2025-12-14 09:00', '1 12-12 36000', '1 12-13 35000');
select is(pg_temp.book('12-12'), 'Lamp 41000', 'Meta may still correct its part');
select pg_temp.write('12-13', 34500, pg_temp.lamp());
select pg_temp.read('2025-12-14 12:00', '1 12-13 35000');
select is(pg_temp.book('12-13'), 'Lamp 34500', 'the same amount is the same money');
select is(pg_temp.apart('12-13'), null, 'and there is nothing to ask');

-- One amount with no product, for several.
select pg_temp.write('12-14', 50000);
select pg_temp.read('2025-12-15 09:00', '1 12-14 40000', '2 12-14 45000');
select is(pg_temp.book('12-14'), 'none 50000', 'what has no product may be of any, and stays');
select is(pg_temp.apart('12-14'), 'none 85000 50000', 'it is compared with all of them together');
select is(pg_temp.pending('12-14'), 'Lamp 40000, none -50000, Roller 45000', 'each test counts its own, and the whole counts once');
select pg_temp.tell(null, '12-14', 'meta');
select is(pg_temp.book('12-14'), 'Lamp 40000, Roller 45000', 'Meta''s in place of theirs is only Meta''s');
select is(pg_temp.apart('12-14') is null and pg_temp.pending('12-14') is null, true, 'and nothing is left');

select pg_temp.write('12-15', 50000);
select pg_temp.read('2025-12-16 09:00', '1 12-15 60000', '3 12-15 1000');
select is(pg_temp.apart('12-15'), 'none 61000 50000', 'an ad of no product is one more');
select pg_temp.tell(null, '12-15', 'both');
select is(pg_temp.book('12-15'), 'Lamp 60000, none 51000', 'both are both');
select pg_temp.read('2025-12-17 09:00', '1 12-15 60000', '2 12-15 7000');
select is(pg_temp.book('12-15'), 'Lamp 60000, none 51000, Roller 7000', 'once they said that it was something else, it hides nothing');

select pg_temp.write('12-16', 50000);
select pg_temp.read('2025-12-17 10:00', '1 12-16 49000');
select is(pg_temp.apart('12-16'), null, 'if it covers what Meta says, there is nothing to ask');
select is(pg_temp.pending('12-16'), 'Lamp 49000, none -49000', 'and the limit still knows');

-- With no product, and when Meta's was already there.
select pg_temp.read('2025-12-18 09:00', '1 12-17 40000');
select pg_temp.write('12-17', 40000);
select pg_temp.read('2025-12-18 12:00', '1 12-17 40000');
select is(pg_temp.book('12-17'), 'none 40000', 'the same amount again is counted once');
select pg_temp.read('2025-12-19 09:00', '1 12-18 40000');
select pg_temp.write('12-18', 3000);
select pg_temp.read('2025-12-19 12:00', '1 12-18 40000');
select is(pg_temp.book('12-18'), 'Lamp 40000, none 3000', 'and much less is something else');

-- One with the product, and another with none.
select pg_temp.write('12-19', 10000, pg_temp.lamp());
select pg_temp.write('12-19', 30000);
select pg_temp.read('2025-12-20 09:00', '1 12-19 25000');
select is(pg_temp.apart('12-19'), 'Lamp 25000 10000', 'the one with the product is the one to compare');
select pg_temp.tell(pg_temp.lamp(), '12-19', 'meta');
select is(pg_temp.book('12-19'), 'Lamp 25000, none 30000', 'and the only one that goes');

-- Written again after the answer.
select pg_temp.write('12-20', 10000, pg_temp.lamp());
select pg_temp.read('2025-12-21 09:00', '1 12-20 40000');
select pg_temp.tell(pg_temp.lamp(), '12-20', 'meta');
select is(pg_temp.book('12-20'), 'Lamp 40000', 'they kept Meta''s');
select pg_temp.write('12-20', 40000, pg_temp.lamp());
select pg_temp.read('2025-12-21 12:00', '1 12-20 40000');
select is(pg_temp.book('12-20'), 'Lamp 40000', 'and writing it again doesn''t count it twice');

-- However long ago.
select pg_temp.read('2025-12-21 13:00', '2 10-05 30000', '2 10-06 30000');
select pg_temp.write('10-05', 30000, pg_temp.roller());
select pg_temp.read('2025-12-21 14:00', '2 10-05 30000');
select is(pg_temp.book('10-05'), 'Roller 30000', 'a day of two months ago isn''t counted twice either');
select pg_temp.write('10-07', 10000, pg_temp.roller());
select pg_temp.read('2025-12-21 15:00', '2 10-07 30000');
select is(pg_temp.apart('10-07'), 'Roller 30000 10000', 'and is asked');
select pg_temp.tell(pg_temp.roller(), '10-07', 'both');

-- An ad that waits.
select is(pg_temp.complete(), '12-20', 'with none waiting, the days that are over are complete');
select pg_temp.read('2025-12-22 09:00', '9 12-01 8000');
select is(pg_temp.complete(), '12-21', 'one that spent only before the test began leaves nothing in doubt');
select pg_temp.read('2025-12-23 09:00', '8 12-22 8000');
select is(pg_temp.complete(), '12-21', 'one that spent during it does');
reset role;
update public.meta_links set since = '2025-12-23';
update public.product_tests set ads_complete_to = '2025-12-22';
select is(pg_temp.told('2025-12-23 09:10'), 'meta_apart 11 1', 'an ad of before this account isn''t asked');
set local role authenticated;
select pg_temp.read('2025-12-24 09:00', '1 12-23 100');
select is(pg_temp.complete(), '12-23', 'nor waited for');
reset role;
update public.meta_links set since = '2025-10-01';
update public.meta_ads set place = 'out' where place is null;

-- What each ad of the app took.
update public.ads set spent_minor = 60000, contacts = 14, counted_on = '2025-12-20' where number = 2;
set local role authenticated;
select pg_temp.read('2025-12-24 10:00', '1 12-23 100');
select matches(pg_temp.totals(), '^1: [0-9]+ [0-9]+, 2: 60000 14$', 'what they wrote of an ad that isn''t in Meta stays');
reset role;
update public.ads set spent_minor = null, contacts = null, counted_on = null where number = 2;
insert into public.meta_ads (user_id, meta_ad, name, place, product_id) values (pg_temp.a(), '4', 'Four', 'product', pg_temp.lamp());
set local role authenticated;
select pg_temp.read('2025-12-24 11:00', '1 12-23 100', '4 12-23 9000');
select matches(pg_temp.totals(), ', 2: -$', 'while one of the product doesn''t say which it is, nobody knows that another took nothing');
select public.place_meta_ads(array['4'], 'out');
select matches(pg_temp.totals(), ', 2: 0 0$', 'when all of them say it, one that isn''t there took nothing');
select pg_temp.read('2025-12-25 11:00', '1 12-24 100');
select is((select counted_on from public.ads where number = 2), '2025-12-25', 'and that goes on being so each day');

-- What waits is told while it waits.
select pg_temp.write('12-25', 10000, pg_temp.lamp());
select pg_temp.read('2025-12-26 09:00', '1 12-25 90000');
select is(pg_temp.told('2025-12-26 09:10'), 'meta_apart 11 1, meta_apart 26 1', 'another day is told apart');
reset role;
select is((select count(*)::integer from private.meta_says(pg_temp.a(), now()) where kind = 'meta_apart'), 1, 'and is true while nobody answers');
select private.settle_meta(pg_temp.a());
update public.meta_written set whose = 'kept' where whose = 'person';
select is((select count(*)::integer from private.meta_says(pg_temp.a(), now()) where kind = 'meta_apart'), 0, 'and not after');

select * from finish();
rollback;
