-- profiles: one row per user, read and changed only by its owner, with the budget and niche rules.
begin;

create extension if not exists pgtap with schema extensions;

select plan(39);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com'), ('user-c@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{"locale": "en"}'),
  ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-c@example.com', '{}', '{"locale": "xx"}');

select is(
  (select count(*)::int from public.profiles p join auth.users u on u.id = p.user_id where u.email in ('user-a@example.com', 'user-b@example.com', 'user-c@example.com')),
  3, 'signing up creates one profile'
);
select results_eq(
  $$ select language::text, theme::text, palette::text, country, main_currency, onboarding_completed_at is null from public.profiles where user_id = '11111111-1111-1111-1111-111111111111' $$,
  $$ values ('es', 'system', 'blue', 'CO', 'COP', true) $$,
  'the defaults are Spanish, the device theme, blue, Colombia and pesos'
);
select is((select language::text from public.profiles where user_id = '22222222-2222-2222-2222-222222222222'), 'en', 'the language chosen at sign-in is kept');
select is((select language::text from public.profiles where user_id = '33333333-3333-3333-3333-333333333333'), 'es', 'an unknown language falls back to Spanish');

set local role anon;
select throws_ok($$ select * from public.profiles $$, '42501', null, 'anon cannot read profiles');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-1111-1111-111111111111', 'role', 'authenticated')::text, true);

select is((select array_agg(user_id::text) from public.profiles), array['11111111-1111-1111-1111-111111111111'], 'A sees only their own profile');

select lives_ok(
  $$ update public.profiles set display_name = 'Ana', language = 'en', theme = 'dark', palette = 'pink', timezone = 'America/Bogota', sells_on = '{shopify,whatsapp}',
     niches_liked = '{home,pets}', niches_never = '{health}', experience = 'starting', premium_interest_at = now() $$,
  'A updates every setting'
);
select is((select display_name from public.profiles), 'Ana', 'and the change is stored');
select is((select palette::text from public.profiles), 'pink', 'the color too');

with changed as (update public.profiles set display_name = 'x' where user_id = '22222222-2222-2222-2222-222222222222' returning 1)
select is((select count(*)::int from changed), 0, 'A changes no row of B''s');

select throws_ok($$ insert into public.profiles (user_id) values ('11111111-1111-1111-1111-111111111111') $$, '42501', null, 'insert is refused');
select throws_ok($$ delete from public.profiles $$, '42501', null, 'delete is refused');
select throws_ok($$ update public.profiles set country = 'CO' $$, '42501', null, 'the country is not writable');
select throws_ok($$ update public.profiles set main_currency = 'COP' $$, '42501', null, 'the main currency is not writable');
select throws_ok($$ update public.profiles set onboarding_completed_at = now() $$, '42501', null, 'the onboarding date is not writable');
select throws_ok($$ update public.profiles set user_id = '22222222-2222-2222-2222-222222222222' $$, '42501', null, 'the owner is not writable');

select throws_ok($$ update public.profiles set niches_liked = '{home}', niches_never = '{home}' $$, '23514', null, 'a niche cannot be liked and refused');
select throws_ok($$ update public.profiles set niches_liked = '{weapons}' $$, '23514', null, 'an unknown niche is refused');
select throws_ok($$ update public.profiles set niches_liked = array[null]::text[] $$, '23514', null, 'an empty niche is refused');
select throws_ok($$ update public.profiles set sells_on = '{ebay}' $$, '23514', null, 'an unknown channel is refused');
select throws_ok($$ update public.profiles set palette = 'gold' $$, '23514', null, 'an unknown color is refused');
select throws_ok($$ update public.profiles set experience = 'expert' $$, '23514', null, 'an unknown experience is refused');
select throws_ok($$ update public.profiles set display_name = repeat('a', 61) $$, '23514', null, 'a name of 61 characters is refused');
select throws_ok($$ update public.profiles set display_name = '' $$, '23514', null, 'an empty name is refused');
select throws_ok($$ update public.profiles set display_name = '   ' $$, '23514', null, 'a blank name is refused');

select throws_ok($$ select public.complete_onboarding() $$, 'P0001', 'budget_required', 'onboarding needs a budget');

select throws_ok($$ update public.profiles set monthly_test_budget = 0 $$, '23514', null, 'a budget of 0 is refused');
select throws_ok($$ update public.profiles set monthly_test_budget = -1 $$, '23514', null, 'a negative budget is refused');
select throws_ok($$ update public.profiles set monthly_test_budget = 1000000000001 $$, '23514', null, 'an absurd budget is refused');
select throws_ok($$ update public.profiles set monthly_test_budget = 700000, max_loss_per_test = 700001 $$, '23514', null, 'the loss per test cannot pass the budget');
select throws_ok($$ update public.profiles set max_loss_per_test = 1 $$, '23514', null, 'a loss per test needs a budget');
select lives_ok($$ update public.profiles set monthly_test_budget = 700000, max_loss_per_test = 700000 $$, 'it can equal the budget');
select throws_ok($$ update public.profiles set monthly_test_budget = 600000 $$, '23514', null, 'lowering the budget under the loss per test is refused');

select lives_ok($$ select public.complete_onboarding() $$, 'with a budget, onboarding finishes');
select isnt((select onboarding_completed_at from public.profiles), null, 'and its date is stored');

reset role;
update public.profiles set onboarding_completed_at = '2026-01-01T00:00:00Z' where user_id = '11111111-1111-1111-1111-111111111111';
set local role authenticated;
select public.complete_onboarding();
select is((select onboarding_completed_at from public.profiles), '2026-01-01T00:00:00Z'::timestamptz, 'finishing again keeps the first date');

reset role;
select set_config('request.jwt.claims', '', true);
select throws_ok($$ select public.complete_onboarding() $$, '42501', null, 'without a session it is refused');
select ok(not has_function_privilege('anon', 'public.complete_onboarding()', 'execute'), 'anon cannot finish onboarding');

delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select is((select count(*)::int from public.profiles where user_id = '11111111-1111-1111-1111-111111111111'), 0, 'deleting the user deletes the profile');

select * from finish();
rollback;
