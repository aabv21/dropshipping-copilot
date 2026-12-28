-- The limits of the assistant: off at first, a number of messages for each person, and one amount of money for everyone.
begin;

create extension if not exists pgtap with schema extensions;

select plan(86);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');

create function pg_temp.sign_in(p_user text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.a() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
create function pg_temp.b() returns uuid language sql as $$ select '22222222-2222-2222-2222-222222222222'::uuid $$;
/** The day in Bogotá, which is the one the messages count for. */
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'America/Bogota')::date $$;
create function pg_temp.month() returns date language sql as $$ select date_trunc('month', pg_temp.today())::date $$;
/** Another day of this month, whichever day the tests run. */
create function pg_temp.other_day() returns date language sql as $$ select pg_temp.month() + case when pg_temp.today() = pg_temp.month() then 1 else 0 end $$;

-- As a new project has it. The other tests may be using it, and taking the row keeps them waiting until this ends.
update private.assistant_settings set enabled = false, monthly_cap_micros = 0, month = '2026-12-01', spent_micros = 0;
delete from public.assistant_days;

-- Who may do what.
set local role anon;
select throws_ok($$ select public.assistant_status() $$, '42501', null, 'a visitor cannot ask how many are left');
set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');
select throws_ok($$ select public.take_message(pg_temp.a()) $$, '42501', null, 'a person cannot take a message by themselves');
select throws_ok($$ select public.close_message(pg_temp.a(), 'failed', 0) $$, '42501', null, 'nor give one back');
select throws_ok($$ select public.manage_assistant(true, 1000000000) $$, '42501', null, 'nor turn the assistant on');
select throws_ok($$ select * from private.assistant_settings $$, '42501', null, 'nor see the limit of the owner');
select throws_ok($$ insert into public.assistant_days (user_id, day) values (pg_temp.a(), current_date) $$, '42501', null, 'nor write their own days');

-- Off until the owner turns it on, with a limit.
select results_eq($$ select is_on, used, most, again_on from public.assistant_status() $$, $$ values (false, 0, 100, null::date) $$, 'it is off at first');
set local role service_role;
select set_config('request.jwt.claims', '', true);
select is(public.take_message(pg_temp.a()), 'off', 'off, it takes no message');
select throws_ok($$ select public.manage_assistant(true) $$, '23514', null, 'it cannot be turned on with no limit');
select throws_ok($$ select public.manage_assistant(true, 0) $$, '23514', null, 'nor with a limit of nothing');
select results_eq($$ select enabled, monthly_cap_micros, spent_micros, messages from public.manage_assistant(true, 5000000) $$, $$ values (true, 5000000::bigint, 0::bigint, 0::bigint) $$, 'with one, it is on');

-- A message, answered or not.
select is(public.take_message(pg_temp.a()), 'ok', 'a message is taken');
select results_eq($$ select messages, refused, cost_micros from public.assistant_days where user_id = pg_temp.a() and day = pg_temp.today() $$, $$ values (1, 0, 10000::bigint) $$, 'and counted at once, before it is answered, with the most it could cost');
select is((select spent_micros from public.manage_assistant()), 10000::bigint, 'with the most it could cost set aside');
select lives_ok($$ select public.close_message(pg_temp.a(), 'answered', 1800) $$, 'it is answered');
select results_eq($$ select messages, refused, cost_micros from public.assistant_days where user_id = pg_temp.a() $$, $$ values (1, 0, 1800::bigint) $$, 'it counts, with what it cost');
select is((select spent_micros from public.manage_assistant()), 1800::bigint, 'and only that is left as spent');
select is(public.take_message(pg_temp.a()), 'ok', 'another one');
select lives_ok($$ select public.close_message(pg_temp.a(), 'refused', 40) $$, 'that is refused');
select results_eq($$ select messages, refused, cost_micros from public.assistant_days where user_id = pg_temp.a() $$, $$ values (1, 1, 1840::bigint) $$, 'is given back, though it cost something');
select lives_ok($$ select public.close_message(pg_temp.b(), 'failed', 0) $$, 'closing what was never taken does nothing');
select is_empty($$ select 1 from public.assistant_days where user_id = pg_temp.b() $$, 'and leaves nothing written');
select throws_ok($$ select public.close_message(pg_temp.a(), 'answered', -5) $$, '23514', null, 'nothing costs less than nothing');
select throws_ok($$ select public.close_message(pg_temp.a(), 'maybe', 5) $$, '23514', null, 'an outcome that does not exist is refused');

-- What the person sees.
set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');
select results_eq($$ select is_on, used, most, again_on from public.assistant_status() $$, $$ values (true, 1, 100, null::date) $$, 'the person sees how many they used');
select pg_temp.sign_in('22222222-2222-2222-2222-222222222222');
select is_empty($$ select 1 from public.assistant_days $$, 'and nobody sees the days of someone else');

-- The month: 100, or 500 with premium.
reset role;
select set_config('request.jwt.claims', '', true);
delete from public.assistant_days;
insert into public.assistant_days (user_id, day, messages) values
  (pg_temp.a(), pg_temp.month() - 1, 90), (pg_temp.a(), (pg_temp.month() + interval '1 month')::date, 90), (pg_temp.a(), pg_temp.other_day(), 99);
select is(public.take_message(pg_temp.a()), 'ok', 'the messages of other months do not count');
select is(public.take_message(pg_temp.a()), 'month', 'message 101 is too many');
set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');
select results_eq($$ select used, again_on from public.assistant_status() $$, $$ select 100, (pg_temp.month() + interval '1 month')::date $$, 'and they are told when they can write again');
reset role;
select set_config('request.jwt.claims', '', true);
insert into public.entitlements (user_id, granted) values (pg_temp.a(), true);
select is(public.take_message(pg_temp.a()), 'ok', 'with premium there are more');
update public.assistant_days set messages = 498 where day = pg_temp.other_day();
select is(public.take_message(pg_temp.a()), 'month', 'but not more than 500');

-- The day: 60 attempts, also the ones given back.
delete from public.assistant_days;
insert into public.assistant_days (user_id, day, messages, refused) values (pg_temp.a(), pg_temp.today(), 1, 58);
select is(public.take_message(pg_temp.a()), 'ok', 'the attempt 60 of a day goes');
select is(public.take_message(pg_temp.a()), 'today', 'and 61 does not, though most were given back');
set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');
select results_eq($$ select used, again_on from public.assistant_status() $$, $$ select 2, pg_temp.today() + 1 $$, 'tomorrow, then');
reset role;
select set_config('request.jwt.claims', '', true);

-- The money of the owner, which is one for everyone.
select lives_ok($$ select public.manage_assistant(true, 25000) $$, 'the owner lowers the limit');
update private.assistant_settings set spent_micros = 15001;
select is(public.take_message(pg_temp.b()), 'cap', 'what one more could cost does not fit, so nobody writes');
update private.assistant_settings set month = month - interval '1 month';
select is(public.take_message(pg_temp.b()), 'ok', 'a new month starts from nothing');

-- One person never uses all of it: a fifth, or two with premium.
delete from public.assistant_days;
update private.assistant_settings set monthly_cap_micros = 100000, spent_micros = 0;
insert into public.assistant_days (user_id, day, messages, cost_micros) values (pg_temp.b(), pg_temp.month() - 1, 5, 90000), (pg_temp.b(), pg_temp.other_day(), 5, 19999);
select is(public.take_message(pg_temp.b()), 'ok', 'under a fifth of the money of the month, they go on');
select is(public.take_message(pg_temp.b()), 'cap', 'over it they do not, though there is money left and what they asked is not answered yet');
select is(public.take_draft(pg_temp.b()), 'cap', 'nor for anything else that costs');
select is(public.take_message(pg_temp.a()), 'ok', 'and the others go on');
set local role authenticated;
select pg_temp.sign_in('22222222-2222-2222-2222-222222222222');
select results_eq($$ select used, again_on, drafts_used, drafts_again_on from public.assistant_status() $$, $$ select 6, (pg_temp.month() + interval '1 month')::date, 0, (pg_temp.month() + interval '1 month')::date $$, 'they are told until when');
reset role;
select set_config('request.jwt.claims', '', true);
select lives_ok($$ select public.close_message(pg_temp.b(), 'answered', 1) $$, 'the answer cost less than was set aside');
select is((select sum(cost_micros)::bigint from public.assistant_days where user_id = pg_temp.b() and day >= pg_temp.month()), 20000::bigint, 'and only that is left');
insert into public.entitlements (user_id, granted) values (pg_temp.b(), true) on conflict (user_id) do update set granted = true;
select is(public.take_message(pg_temp.b()), 'ok', 'with premium there is more');
update public.assistant_days set cost_micros = 40000 where user_id = pg_temp.b() and day = pg_temp.other_day();
select is(public.take_message(pg_temp.b()), 'cap', 'up to two fifths');
update private.assistant_settings set monthly_cap_micros = 25000, spent_micros = 10000;
delete from auth.users where id = pg_temp.b();
select is((select spent_micros from public.manage_assistant()), 10000::bigint, 'deleting an account does not give its money back to spend');

-- Writing the ads: its own times a month, on the same money.
delete from public.assistant_days;
delete from public.entitlements;
update private.assistant_settings set monthly_cap_micros = 5000000, spent_micros = 0;
set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');
select throws_ok($$ select public.take_draft(pg_temp.a()) $$, '42501', null, 'a person cannot take a time to write ads by themselves');
select throws_ok($$ select public.close_draft(pg_temp.a(), 'failed', 0) $$, '42501', null, 'nor give one back');
select results_eq($$ select drafts_used, drafts_most, drafts_again_on from public.assistant_status() $$, $$ values (0, 2, null::date) $$, 'everyone has two a month');
set local role service_role;
select set_config('request.jwt.claims', '', true);
select is(public.take_draft(pg_temp.a()), 'ok', 'one is taken');
select is((select spent_micros from public.manage_assistant()), 50000::bigint, 'with the most it could cost set aside, which is more than a message');
select is(public.take_message(pg_temp.a()), 'ok', 'and a message on the same day');
select lives_ok($$ select public.close_draft(pg_temp.a(), 'answered', 21000) $$, 'the ads are written');
select lives_ok($$ select public.close_message(pg_temp.a(), 'refused', 40) $$, 'and the message is given back');
select results_eq($$ select kind, messages, refused, cost_micros from public.assistant_days where user_id = pg_temp.a() order by kind $$, $$ values ('draft', 1, 0, 21000::bigint), ('message', 0, 1, 40::bigint) $$, 'each one is counted apart');
select results_eq($$ select spent_micros, messages, drafts from public.manage_assistant() $$, $$ values (21040::bigint, 0::bigint, 1::bigint) $$, 'and paid from the same money');
select is(public.take_draft(pg_temp.a()), 'ok', 'the second of the month');
select lives_ok($$ select public.close_draft(pg_temp.a(), 'failed', 900) $$, 'that fails');
select is(public.take_draft(pg_temp.a()), 'ok', 'was not one');
select is(public.take_draft(pg_temp.a()), 'month', 'the third is too many');
select is(public.take_message(pg_temp.a()), 'ok', 'which says nothing of the messages');
set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');
select results_eq($$ select used, again_on, drafts_used, drafts_again_on from public.assistant_status() $$, $$ select 1, null::date, 2, (pg_temp.month() + interval '1 month')::date $$, 'and they are told when there will be more');
reset role;
select set_config('request.jwt.claims', '', true);
insert into public.entitlements (user_id, granted) values (pg_temp.a(), true);
select is(public.take_draft(pg_temp.a()), 'ok', 'with premium there are more');
delete from public.assistant_days;
insert into public.assistant_days (user_id, day, kind, messages) values (pg_temp.a(), pg_temp.other_day(), 'draft', 19);
select is(public.take_draft(pg_temp.a()), 'ok', 'up to 20');
select is(public.take_draft(pg_temp.a()), 'month', 'and not 21');
delete from public.assistant_days;
insert into public.assistant_days (user_id, day, kind, messages, refused) values (pg_temp.a(), pg_temp.today(), 'draft', 1, 8), (pg_temp.a(), pg_temp.today(), 'message', 1, 40);
select is(public.take_draft(pg_temp.a()), 'ok', 'the attempt 10 of a day goes');
select is(public.take_draft(pg_temp.a()), 'today', 'and 11 does not');
update private.assistant_settings set spent_micros = 4960000;
delete from public.assistant_days;
select is(public.take_draft(pg_temp.a()), 'cap', 'what the ads could cost does not fit');
select is(public.take_message(pg_temp.a()), 'ok', 'though a message does');
select throws_ok($$ insert into public.assistant_days (user_id, day, kind) values (pg_temp.a(), pg_temp.today(), 'poem') $$, '23514', null, 'nothing else is counted here');

-- Saying what is in a photo: its own times a month, and far less money.
delete from public.assistant_days;
delete from public.entitlements;
update private.assistant_settings set monthly_cap_micros = 5000000, spent_micros = 0;
set local role authenticated;
select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');
select throws_ok($$ select public.take_photo(pg_temp.a()) $$, '42501', null, 'a person cannot take a photo by themselves');
select throws_ok($$ select public.close_photo(pg_temp.a(), 'failed', 0) $$, '42501', null, 'nor give one back');
select results_eq($$ select photos_used, photos_most, photos_again_on from public.assistant_status() $$, $$ values (0, 10, null::date) $$, 'everyone has ten a month');
set local role service_role;
select set_config('request.jwt.claims', '', true);
select is(public.take_photo(pg_temp.a()), 'ok', 'one is taken');
select is((select spent_micros from public.manage_assistant()), 5000::bigint, 'with the most it could cost set aside');
select lives_ok($$ select public.close_photo(pg_temp.a(), 'answered', 300) $$, 'it is named');
select results_eq($$ select spent_micros, messages, drafts, photos from public.manage_assistant() $$, $$ values (300::bigint, 0::bigint, 0::bigint, 1::bigint) $$, 'and counted apart, on the same money');
select is(public.take_photo(pg_temp.a()), 'ok', 'another');
select lives_ok($$ select public.close_photo(pg_temp.a(), 'refused', 300) $$, 'where nothing is clear');
reset role;
update public.assistant_days set messages = 10 where kind = 'photo';
select is(public.take_photo(pg_temp.a()), 'month', 'is given back, and the eleventh is too many');
insert into public.entitlements (user_id, granted) values (pg_temp.a(), true);
update public.assistant_days set messages = 1, refused = 18 where kind = 'photo';
select is(public.take_photo(pg_temp.a()), 'ok', 'the attempt 20 of a day goes');
select is(public.take_photo(pg_temp.a()), 'today', 'and 21 does not');
delete from public.assistant_days;
insert into public.assistant_days (user_id, day, kind, messages) values (pg_temp.a(), pg_temp.other_day(), 'photo', 99);
select is(public.take_photo(pg_temp.a()), 'ok', 'with premium there are 100');
select is(public.take_photo(pg_temp.a()), 'month', 'and not 101');

select is(private.assistant_day('2026-12-01 03:00+00'), '2026-11-30'::date, 'the day is the one in Bogotá');

select * from finish();
rollback;
