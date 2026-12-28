-- What a person can do with everything of theirs: take a copy, or erase it.

-- Runs with the caller's own permissions, so it can't show more than the app already could. It walks through every
-- table with a user_id: a new table is in the download from its first day.
create function public.export_my_data()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_table text;
  v_rows jsonb;
  v_data jsonb := '{}'::jsonb;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  for v_table in
    select c.relname
    from pg_catalog.pg_class c
    join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id' and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
    order by c.relname
  loop
    execute pg_catalog.format('select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t)), ''[]'') from public.%I t where t.user_id = $1', v_table)
      into v_rows using v_user;
    v_data := v_data || pg_catalog.jsonb_build_object(v_table, v_rows);
  end loop;

  return pg_catalog.jsonb_build_object('exported_at', pg_catalog.now(), 'email', (select auth.jwt()) ->> 'email', 'data', v_data);
end;
$$;

revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- An open session is not enough to erase everything: a borrowed or forgotten device has one. The person must have
-- proved who they are in the last ten minutes. The token says when each proof was; renewing it doesn't change that.
create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_age numeric;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select pg_catalog.date_part('epoch', pg_catalog.now()) - max((proof ->> 'timestamp')::numeric)
  into v_age
  from pg_catalog.jsonb_array_elements(coalesce((select auth.jwt()) -> 'amr', '[]')) proof;

  -- Five minutes of margin for clocks that don't agree; further ahead than that, the time can't be trusted.
  if v_age is null or v_age > 600 or v_age < -300 then
    raise exception 'reauth_required' using errcode = 'P0001';
  end if;

  -- The invitation holds the email, so it goes too: coming back takes a new one.
  delete from public.invitations i using auth.users u where u.id = v_user and i.email = pg_catalog.lower(u.email);
  -- Sessions and every row of theirs go with the account, by foreign key.
  delete from auth.users where id = v_user;
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
