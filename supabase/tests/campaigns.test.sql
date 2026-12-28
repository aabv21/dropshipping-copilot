-- campaigns and ads: what a person tells of a product, and the three ads made of it.
begin;

create extension if not exists pgtap with schema extensions;

select plan(40);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
insert into public.products (id, user_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Mine'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Mine too'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Theirs');
insert into public.campaigns (id, user_id, product_id, does) values ('bbbbbbbb-4444-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-000000000001', 'Shines');
insert into public.ads (user_id, campaign_id, number, angle, text, title, proposed)
values ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-4444-0000-0000-000000000001', 1, 'problem', 'Shines.', 'Theirs', 'Shines.');

set local role anon;
select throws_ok($$ select * from public.campaigns $$, '42501', null, 'anon cannot read what others tell of their products');
select throws_ok($$ select * from public.ads $$, '42501', null, 'nor their ads');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);

create function pg_temp.ad(p_number int, p_text text default 'Shines at night.', p_title text default 'Moon lamp', p_campaign text default 'aaaaaaaa-4444-0000-0000-000000000001') returns void language sql as $$
  insert into public.ads (campaign_id, number, angle, text, title, proposed)
  values (p_campaign::uuid, p_number::smallint, 'problem', p_text, p_title, 'Shines.');
$$;

-- What they tell.
select lives_ok($$ insert into public.campaigns (id, product_id, does) values ('aaaaaaaa-4444-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Shines at night') $$, 'A tells of a product of theirs');
select is((select count(*)::int from public.campaigns), 1, 'and sees only their own');
select throws_ok($$ insert into public.campaigns (id, product_id) values (gen_random_uuid(), 'bbbbbbbb-0000-0000-0000-000000000001') $$, '23503', null, 'someone else''s product is refused');
select throws_ok($$ insert into public.campaigns (id, user_id, product_id) values (gen_random_uuid(), '22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-000000000001') $$, '42501', null, 'nobody writes for someone else');
select lives_ok($$ insert into public.campaigns (id, product_id, does) values ('aaaaaaaa-4444-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Lights the room')
  on conflict (user_id, id) do update set product_id = excluded.product_id, does = excluded.does $$, 'saving it again changes the same one');
select is((select does from public.campaigns), 'Lights the room', 'with what was said last');
select throws_ok(format('update public.campaigns set %s = %L', c, repeat('x', 121)), '23514', null, c || ' has 120 letters at most') from unnest(array['problem', 'does', 'seen', 'brings']) c;
select throws_ok($$ update public.campaigns set arrives = 'soon' $$, '23514', null, 'how long it takes is one of those on the screen');
select throws_ok($$ update public.campaigns set loss_limit = 0 $$, '23514', null, 'a limit of nothing is refused');

-- Its ads.
select lives_ok($$ select pg_temp.ad(1), pg_temp.ad(2), pg_temp.ad(3, repeat('x', 600), repeat('x', 60)) $$, 'it has three ads');
select throws_ok($$ select pg_temp.ad(4) $$, '23514', null, 'and not a fourth');
select throws_ok($$ update public.ads set text = repeat('x', 601) where number = 1 $$, '23514', null, 'an ad of 601 letters is refused');
select throws_ok($$ update public.ads set title = '' where number = 1 $$, '23514', null, 'and so is one with no title');
select is((select count(*)::int from public.ads), 3, 'nobody sees the ads of someone else');
select throws_ok($$ select pg_temp.ad(2, p_campaign => 'bbbbbbbb-4444-0000-0000-000000000001') $$, '23503', null, 'nor adds one to them');
select lives_ok($$ update public.ads set spent_minor = 0, contacts = 3, counted_on = '2026-12-30' where number = 1 $$, 'what Meta says of one is written, and nothing spent is a number');
select throws_ok($$ update public.ads set spent_minor = 1, counted_on = null where number = 2 $$, '23514', null, 'always with the day it was looked at');
select throws_ok($$ delete from public.ads $$, '42501', null, 'an ad is not deleted');

-- The orders each ad brought.
insert into public.campaigns (id, product_id, does) values ('aaaaaaaa-4444-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', 'Shines too');
select pg_temp.ad(1, p_campaign => 'aaaaaaaa-4444-0000-0000-000000000002');
create function pg_temp.sold(p_id int, p_campaign text, p_ad int, p_product text default 'aaaaaaaa-0000-0000-0000-000000000001') returns void language sql as $$
  select public.save_order(('aaaaaaaa-1111-0000-0000-00000000000' || p_id)::uuid, p_product::uuid, 1, 99900, '2026-12-23', p_campaign => p_campaign::uuid, p_ad => p_ad::smallint);
$$;
create function pg_temp.ad_of(p_id int) returns text language sql as $$
  select campaign_id || ' ' || ad_number from public.orders where id = ('aaaaaaaa-1111-0000-0000-00000000000' || p_id)::uuid;
$$;
select lives_ok($$ select pg_temp.sold(1, 'aaaaaaaa-4444-0000-0000-000000000001', 2) $$, 'an order says which ad it came from');
select is(pg_temp.ad_of(1), 'aaaaaaaa-4444-0000-0000-000000000001 2', 'and it is kept');
select lives_ok($$ select pg_temp.sold(1, 'aaaaaaaa-4444-0000-0000-000000000001', 3) $$, 'it can be another one');
select is(pg_temp.ad_of(1), 'aaaaaaaa-4444-0000-0000-000000000001 3', 'and the last one said is kept');
select lives_ok($$ select pg_temp.sold(2, null, null) $$, 'an order can say no ad');
select is(pg_temp.ad_of(2), null, 'and then it has none');
select throws_ok($$ select pg_temp.sold(3, 'bbbbbbbb-4444-0000-0000-000000000001', 1) $$, '23503', null, 'the ad of someone else is refused');
select throws_ok($$ select pg_temp.sold(3, 'aaaaaaaa-4444-0000-0000-000000000002', 1) $$, '23503', null, 'and so is one of another product');
select throws_ok($$ select pg_temp.sold(3, 'aaaaaaaa-4444-0000-0000-000000000002', 2, 'aaaaaaaa-0000-0000-0000-000000000002') $$, '23503', null, 'and one that isn''t there');
select throws_ok($$ select pg_temp.sold(3, 'aaaaaaaa-4444-0000-0000-000000000001', null) $$, '23514', null, 'a campaign with no ad says nothing');
select throws_ok($$ select pg_temp.sold(3, null, 1) $$, '23514', null, 'nor an ad with no campaign');
reset role;
delete from public.ads where user_id = '11111111-1111-1111-1111-111111111111' and campaign_id = 'aaaaaaaa-4444-0000-0000-000000000001' and number = 3;
select is((select count(*)::int from public.orders where id = 'aaaaaaaa-1111-0000-0000-000000000001' and campaign_id is null and ad_number is null), 1, 'without its ad an order stays, and says none');
insert into public.ads (user_id, campaign_id, number, angle, text, title, proposed)
values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-4444-0000-0000-000000000001', 3, 'trust', 'Shines.', 'Mine', 'Shines.');
set local role authenticated;
select lives_ok($$ select pg_temp.sold(1, 'aaaaaaaa-4444-0000-0000-000000000001', 3) $$, 'and it can say one again');

-- The data of a person can be taken away, and nothing stays when they leave.
select is(jsonb_array_length((public.export_my_data() -> 'data' -> 'ads')), 4, 'the ads go with the copy of their data');
reset role;
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select is((select count(*)::int from public.campaigns where user_id = '11111111-1111-1111-1111-111111111111'), 0, 'with the account go its campaigns');
select is((select count(*)::int from public.ads where user_id = '11111111-1111-1111-1111-111111111111'), 0, 'and its ads');
select is((select count(*)::int from public.orders where user_id = '11111111-1111-1111-1111-111111111111'), 0, 'and the orders they brought');

select * from finish();
rollback;
