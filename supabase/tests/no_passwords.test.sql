-- Nobody signs in with a password. Otherwise a person who knows an invited email could sign up first with a password
-- of their own, wait for the invited person to confirm the account with a code, and then get in with that password.
begin;

create extension if not exists pgtap with schema extensions;

select plan(3);

insert into public.invitations (email) values ('user-a@example.com');
insert into auth.users (id, instance_id, aud, role, email, encrypted_password)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', crypt('password', gen_salt('bf')));
select is((select encrypted_password from auth.users where email = 'user-a@example.com'), null, 'a password sent at sign-up is never stored');

update auth.users set encrypted_password = crypt('password', gen_salt('bf')) where email = 'user-a@example.com';
select is((select encrypted_password from auth.users where email = 'user-a@example.com'), null, 'nor one added later');

select ok(not has_function_privilege('authenticated', 'public.discard_password()', 'execute'), 'clients cannot call the function');

select * from finish();
rollback;
