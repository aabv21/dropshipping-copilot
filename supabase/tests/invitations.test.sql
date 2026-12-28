-- Accounts by invitation: the hook lets in only an invited email, and nobody else can read the list.
begin;

create extension if not exists pgtap with schema extensions;

select plan(21);

insert into public.invitations (email, note) values ('guest@example.com', 'first tester');

select is(public.hook_invited_only('{"user": {"email": "guest@example.com"}}'), '{}'::jsonb, 'an invited email gets in');
select is(public.hook_invited_only('{"user": {"email": " Guest@Example.COM "}}'), '{}'::jsonb, 'capitals and spaces do not matter');

prepare refusal as select '{"error": {"http_code": 403, "message": "not_invited"}}'::jsonb;
select results_eq($$ select public.hook_invited_only('{"user": {"email": "other@example.com"}}') $$, 'refusal', 'an unknown email is refused');
select results_eq($$ select public.hook_invited_only('{"user": {"email": ""}}') $$, 'refusal', 'an empty email is refused');
select results_eq($$ select public.hook_invited_only('{"user": {"email": null}}') $$, 'refusal', 'a null email is refused');
select results_eq($$ select public.hook_invited_only('{"user": {}}') $$, 'refusal', 'a user without an email is refused');
select results_eq($$ select public.hook_invited_only('{}') $$, 'refusal', 'an empty event is refused');
select results_eq($$ select public.hook_invited_only(null) $$, 'refusal', 'a null event is refused');

select throws_ok($$ insert into public.invitations (email) values ('Upper@example.com') $$, '23514', null, 'an invitation is stored in lower case');
select throws_ok($$ insert into public.invitations (email) values ('no-at-sign') $$, '23514', null, 'an invitation needs an email');

select ok(has_function_privilege('supabase_auth_admin', 'public.hook_invited_only(jsonb)', 'execute'), 'the sign-in service can call the hook');
select ok(not has_function_privilege('anon', 'public.hook_invited_only(jsonb)', 'execute'), 'anon cannot call it');
select ok(not has_function_privilege('authenticated', 'public.hook_invited_only(jsonb)', 'execute'), 'a signed-in user cannot call it');

-- Changing the email of an account is a second door: without this, one invited person could let anyone in.
insert into auth.users (id, instance_id, aud, role, email)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'guest@example.com');
insert into public.invitations (email) values ('second-guest@example.com');
select throws_ok($$ insert into auth.users (id, instance_id, aud, role, email) values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'stranger@example.com') $$, '42501', 'not_invited', 'no account without an invitation, even if the hook is switched off');
select throws_ok($$ update auth.users set email = 'stranger@example.com' where email = 'guest@example.com' $$, '42501', 'not_invited', 'an account cannot move to an email without an invitation');
select lives_ok($$ update auth.users set email = 'second-guest@example.com' where email = 'guest@example.com' $$, 'it can move to an invited one');
delete from public.invitations where email = 'second-guest@example.com';
select lives_ok($$ update auth.users set email = email, last_sign_in_at = now() where email = 'second-guest@example.com' $$, 'an account whose invitation was removed keeps working');
select ok(not has_function_privilege('authenticated', 'public.refuse_uninvited_email()', 'execute'), 'clients cannot call the function');

set local role anon;
select throws_ok($$ select * from public.invitations $$, '42501', null, 'anon cannot read the invitations');
reset role;
set local role authenticated;
select throws_ok($$ select * from public.invitations $$, '42501', null, 'a signed-in user cannot read them');
select throws_ok($$ insert into public.invitations (email) values ('me@example.com') $$, '42501', null, 'nor invite anyone');
reset role;

select * from finish();
rollback;
