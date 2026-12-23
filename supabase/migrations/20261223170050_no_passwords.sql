-- People sign in with an emailed code or with Google, never with a password, and the sign-in service can't switch
-- passwords off by itself. Dropping them here also closes an account takeover: see tests/no_passwords.test.sql.

create function public.discard_password()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.encrypted_password = null;
  return new;
end;
$$;

revoke execute on function public.discard_password() from public, anon, authenticated;

create trigger discard_password
  before insert or update of encrypted_password on auth.users
  for each row execute function public.discard_password();
