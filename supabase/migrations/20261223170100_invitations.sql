-- Accounts are by invitation. The sign-in service calls the hook before it creates a user, and a trigger covers the
-- other way to bring in a new address: changing the email of an account. Opening sign-ups to everyone removes both.

create table public.invitations (
  email text primary key check (
    email = lower(btrim(email)) and position('@' in email) > 1 and char_length(email) <= 320
  ),
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);

-- No policy on purpose: only the server reads or writes this list.
alter table public.invitations enable row level security;
revoke all on public.invitations from anon, authenticated;
grant select, insert, update, delete on public.invitations to service_role;

-- Functions no client may reach: this schema is not exposed by the API.
create schema private;
revoke all on schema private from public, anon, authenticated;

create function private.is_invited(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.invitations i where i.email = pg_catalog.lower(pg_catalog.btrim(p_email)));
$$;

revoke execute on function private.is_invited(text) from public, anon, authenticated;

create function public.hook_invited_only(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.is_invited(event -> 'user' ->> 'email') then
    return '{}'::jsonb;
  end if;
  return '{"error": {"http_code": 403, "message": "not_invited"}}'::jsonb;
end;
$$;

revoke execute on function public.hook_invited_only(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_invited_only(jsonb) to supabase_auth_admin;

create function public.refuse_uninvited_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_invited(new.email) then
    raise exception 'not_invited' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function public.refuse_uninvited_email() from public, anon, authenticated;

create trigger refuse_uninvited_email
  before update of email on auth.users
  for each row when (new.email is distinct from old.email)
  execute function public.refuse_uninvited_email();
