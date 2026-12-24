-- product_checks and observations: what a person found out about each product, and what they saw on each page on each day.
begin;

create extension if not exists pgtap with schema extensions;

select plan(27);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
insert into public.products (id, user_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Mine'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Theirs');
insert into public.product_checks (user_id, product_id, niche, origin) values ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-000000000001', 'pets', 'US');
insert into public.observations (user_id, product_id, source, country, day, ads) values ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-000000000001', 'ads_here', 'CO', '2026-12-01', 4);

set local role anon;
select throws_ok($$ select * from public.product_checks $$, '42501', null, 'anon cannot read what others check');
select throws_ok($$ select * from public.observations $$, '42501', null, 'nor what they saw');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);

-- A check.
select lives_ok($$ insert into public.product_checks (product_id, name_there, niche, origin) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Pet hair roller', 'pets', 'US') $$, 'A checks a product of theirs');
select is((select count(*)::int from public.product_checks), 1, 'and sees only their own');
select lives_ok(
  $$ insert into public.product_checks (product_id, name_there, niche, origin) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Pet roller', 'home', 'MX')
     on conflict (user_id, product_id) do update set product_id = excluded.product_id, name_there = excluded.name_there, niche = excluded.niche, origin = excluded.origin $$,
  'starting it again changes what it says');
select results_eq($$ select name_there, resells from public.product_checks $$, $$ values ('Pet roller', true) $$, 'and leaves one');
select throws_ok($$ insert into public.product_checks (product_id, niche, origin) values ('bbbbbbbb-0000-0000-0000-000000000001', 'pets', 'US') $$, '23503', null, 'someone else''s product is refused');
select throws_ok($$ insert into public.product_checks (user_id, product_id, niche, origin) values ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-000000000001', 'pets', 'US') $$, '42501', null, 'nobody checks for someone else');
select lives_ok($$ update public.product_checks set q_video = 'yes', q_permit = 'unknown', permit = 'confirmed', price = 119900, cost = 0, fees = 4800, shipping = 14600, back = 9000, arrives = 70, resells = false $$, 'the answers and the costs are saved');
select throws_ok($$ update public.product_checks set price = 0 $$, '23514', null, 'a price of nothing is refused');
select throws_ok($$ update public.product_checks set cost = -1 $$, '23514', null, 'so is a cost below zero');
select throws_ok($$ update public.product_checks set arrives = 0 $$, '23514', null, 'and that no order arrives');
select throws_ok($$ update public.product_checks set q_video = 'maybe' $$, '23514', null, 'and an answer that is not on the screen');
select throws_ok($$ update public.product_checks set dismissed_on = '2026-12-24' $$, '23514', null, 'skipping a product takes a reason');
select lives_ok($$ update public.product_checks set dismissed_on = '2026-12-24', dismissed_why = 'supplier' $$, 'with one, it is skipped');
select throws_ok($$ delete from public.product_checks $$, '42501', null, 'a check is not deleted');

-- What was seen.
select lives_ok(
  $$ insert into public.observations (product_id, source, country, day, trend, rank, found, offers, low, high, ads) values
     ('aaaaaaaa-0000-0000-0000-000000000001', 'trends_origin', 'US', '2026-12-01', 'up', null, null, null, null, null, null),
     ('aaaaaaaa-0000-0000-0000-000000000001', 'amazon', 'US', '2026-12-01', null, 'best', null, null, null, null, null),
     ('aaaaaaaa-0000-0000-0000-000000000001', 'tiktok', 'US', '2026-12-01', null, null, false, null, null, null, null),
     ('aaaaaaaa-0000-0000-0000-000000000001', 'trends_here', 'CO', '2026-12-01', 'none', null, null, null, null, null, null),
     ('aaaaaaaa-0000-0000-0000-000000000001', 'offers_here', 'CO', '2026-12-01', null, null, null, 22, 799000, 1399000, null),
     ('aaaaaaaa-0000-0000-0000-000000000001', 'ads_here', 'CO', '2026-12-01', null, null, null, null, null, null, 0) $$,
  'every page has its own answer');
select is((select count(*)::int from public.observations), 6, 'and A sees only their own');
select lives_ok(
  $$ insert into public.observations (product_id, source, country, day, offers, low, high) values ('aaaaaaaa-0000-0000-0000-000000000001', 'offers_here', 'CO', '2026-12-01', 22, 79900, 139900)
     on conflict (user_id, product_id, source, country, day) do update set product_id = excluded.product_id, source = excluded.source, country = excluded.country, day = excluded.day, offers = excluded.offers, low = excluded.low, high = excluded.high $$,
  'looking again on the same day fixes what was typed');
select results_eq($$ select low, high from public.observations where source = 'offers_here' $$, $$ values (79900::bigint, 139900::bigint) $$, 'and leaves one');
select throws_ok($$ insert into public.observations (product_id, source, country, day, trend) values ('aaaaaaaa-0000-0000-0000-000000000001', 'amazon', 'US', '2026-12-02', 'up') $$, '23514', null, 'an answer from another page is refused');
select throws_ok($$ insert into public.observations (product_id, source, country, day) values ('aaaaaaaa-0000-0000-0000-000000000001', 'tiktok', 'US', '2026-12-02') $$, '23514', null, 'so is no answer');
select throws_ok($$ insert into public.observations (product_id, source, country, day, offers, low, high) values ('aaaaaaaa-0000-0000-0000-000000000001', 'offers_here', 'CO', '2026-12-02', 3, 9000, 8000) $$, '23514', null, 'a lowest price above the highest');
select throws_ok($$ insert into public.observations (product_id, source, country, day, offers, low, high) values ('aaaaaaaa-0000-0000-0000-000000000001', 'offers_here', 'CO', '2026-12-02', 0, 8000, 9000) $$, '23514', null, 'and prices when nobody sells it');
select throws_ok($$ insert into public.observations (product_id, source, country, day, ads) values ('bbbbbbbb-0000-0000-0000-000000000001', 'ads_here', 'CO', '2026-12-02', 1) $$, '23503', null, 'someone else''s product is refused here too');
select throws_ok($$ insert into public.observations (user_id, product_id, source, country, day, ads) values ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-000000000001', 'ads_here', 'CO', '2026-12-02', 1) $$, '42501', null, 'nobody writes for someone else');
select throws_ok($$ delete from public.observations $$, '42501', null, 'what was seen is not deleted');
reset role;

select * from finish();
rollback;
