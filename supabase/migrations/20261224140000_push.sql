-- The same notices, on the phone of whoever wants them there. Off until the owner makes the keys (docs/owner-runbook.md).

alter table public.profiles
  -- Showing names and amounts on a locked phone.
  add column notify_details boolean not null default false,
  -- In the time of the person. The same hour twice is no quiet time at all.
  add column quiet_from time not null default '21:00',
  add column quiet_to time not null default '07:00';
grant update (notify_details, quiet_from, quiet_to) on public.profiles to authenticated;

-- When it was sent to their devices, whatever happened after.
alter table public.notices add column pushed_at timestamptz;

create table public.push_devices (
  -- The address the browser gave. Only those of the four that make browsers: the server writes to it, and must not be sent anywhere else.
  endpoint text primary key check (
    char_length(endpoint) <= 1000
    and endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*(push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))/[!-~]+$'
  ),
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null check (p256dh ~ '^B[A-Za-z0-9_-]{86}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  created_at timestamptz not null default now()
);

create index push_devices_by_user on public.push_devices (user_id, created_at);

alter table public.push_devices enable row level security;

create policy "push_devices_select_own" on public.push_devices
  for select to authenticated using (user_id = (select auth.uid()));
create policy "push_devices_delete_own" on public.push_devices
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.push_devices from anon, authenticated;
grant select, delete on public.push_devices to authenticated;
grant select, insert, update, delete on public.push_devices to service_role;

-- A device belongs to the last person who turned the notices on in it: never to two.
create function public.save_push(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  insert into public.push_devices (endpoint, user_id, p256dh, auth) values (p_endpoint, v_user, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = pg_catalog.clock_timestamp();
  -- Every device is one more message to send each time. The oldest ones go.
  delete from public.push_devices d
  where d.user_id = v_user and d.endpoint in (
    select old.endpoint from public.push_devices old where old.user_id = v_user order by old.created_at desc, old.endpoint offset 10
  );
end;
$$;

-- What has to be sent now, already marked as sent: two calls never send the same. Only the server that sends may call it.
-- The answer never has more than the 1,000 rows of `max_rows` in config.toml: what doesn't fit isn't marked, and goes the next time.
-- NOTE: it goes through everyone with a device in one call, which has 8 seconds. A person with 30,000 orders takes 0.01. With tens of thousands of
-- people, or if one ever takes too long, the way out is one call per person.
create function public.take_pushes(p_now timestamptz default now())
returns table (
  endpoint text, p256dh text, auth text, language text, details boolean, kind text, product_id uuid, test_id uuid,
  day date, n integer, guessed boolean, name text, spent bigint, loss_limit bigint
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_profile public.profiles;
  v_time timestamp;
  v_left integer;
  v_rows integer := 0;
  v_many integer;
  v_keys text[];
begin
  -- Two at the same time could each send the two of the day.
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('take_pushes', 0)) then
    return;
  end if;

  for v_profile in select p.* from public.profiles p where exists (select 1 from public.push_devices d where d.user_id = p.user_id) loop
    -- One person takes 70 at most: five limits and two more, in ten devices.
    exit when v_rows > 1000 - 70;
    v_time := private.local_time(v_profile.timezone, p_now);
    -- Quiet from 21:00 to 07:00 goes through midnight; from 13:00 to 15:00 doesn't.
    continue when case when v_profile.quiet_from <= v_profile.quiet_to
      then v_time::time >= v_profile.quiet_from and v_time::time < v_profile.quiet_to
      else v_time::time >= v_profile.quiet_from or v_time::time < v_profile.quiet_to end;

    -- Each person apart: what fails for one, whatever it is, doesn't leave the others without theirs.
    begin
      perform private.make_notices(v_profile.user_id, p_now);

      select 2 - pg_catalog.count(*) into v_left from public.notices s
      where s.user_id = v_profile.user_id and s.kind <> 'limit' and private.local_time(v_profile.timezone, s.pushed_at)::date = v_time::date;

      with waiting as (
        select w.* from public.notices w
        where w.user_id = v_profile.user_id and w.pushed_at is null and w.seen_at is null and w.created_at > p_now - interval '1 day' and w.created_at <= p_now
      ), chosen as (
        -- Of each test, only the most serious, and only while its ads are on. These don't count for the two of the day.
        (select l.key from (
         select distinct on (w.test_id) w.key, w.n, w.created_at
         from waiting w join public.product_tests t on t.user_id = w.user_id and t.id = w.test_id and t.stopped_on is null
         where w.kind = 'limit' order by w.test_id, w.n desc, w.guessed
        ) l order by l.n desc, l.created_at limit 5)
        union all
        (select w.key from waiting w
         where w.kind in ('done', 'week')
           or (w.kind = 'late' and exists (select 1 from public.orders o where o.user_id = w.user_id and o.state = 'shipped' and o.shipped_on <= w.day))
         order by pg_catalog.array_position(array['done', 'late', 'week'], w.kind), w.created_at limit greatest(0, v_left))
      )
      select pg_catalog.array_agg(c.key) into v_keys from chosen c;

      -- The other limits of the same tests are said by the one that goes.
      update public.notices s set pushed_at = p_now
      where s.user_id = v_profile.user_id and s.pushed_at is null
        and (s.key = any (v_keys) or (s.kind = 'limit' and s.seen_at is null and s.created_at <= p_now
          and s.test_id in (select o.test_id from public.notices o where o.user_id = s.user_id and o.key = any (v_keys))));

      return query
        select d.endpoint, d.p256dh, d.auth, v_profile.language, v_profile.notify_details, s.kind, t.product_id, s.test_id, s.day, s.n, s.guessed,
          case when v_profile.notify_details then p.name end,
          case when v_profile.notify_details and s.kind = 'limit' then (
            select coalesce(sum(e.main_minor), 0)::bigint from public.ledger_entries e
            where e.user_id = s.user_id and e.product_id = t.product_id and e.type = 'ad_spend' and e.day >= t.started_on
          ) end,
          case when v_profile.notify_details and s.kind = 'limit' then t.loss_limit end
        from public.notices s
        cross join public.push_devices d
        left join public.product_tests t on t.user_id = s.user_id and t.id = s.test_id
        left join public.products p on p.user_id = t.user_id and p.id = t.product_id
        where s.user_id = v_profile.user_id and s.key = any (v_keys) and d.user_id = v_profile.user_id;
      get diagnostics v_many = row_count;
      v_rows := v_rows + v_many;
    exception when others then
      raise warning 'take_pushes: % for %', sqlstate, v_profile.user_id;
    end;
  end loop;
end;
$$;

-- Wakes up the server that sends. Without its address and its secret in the vault, or with no device, it does nothing.
create function private.send_pushes()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_status integer;
begin
  select max(s.decrypted_secret) filter (where s.name = 'push_url'), max(s.decrypted_secret) filter (where s.name = 'push_secret')
  into v_url, v_secret from vault.decrypted_secrets s where s.name in ('push_url', 'push_secret');
  if v_url is null or v_secret is null or not exists (select 1 from public.push_devices) then
    return;
  end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '30000');
  select r.status into v_status from extensions.http((
    'POST', v_url, array[extensions.http_header('x-push-secret', v_secret)], 'application/json', '{}'
  )::extensions.http_request) r;
  -- Shows as failed in cron.job_run_details, with no secret in it.
  if v_status <> 200 then
    raise exception 'the server that sends answered %', v_status;
  end if;
end;
$$;

revoke execute on function public.save_push(text, text, text), public.take_pushes(timestamptz), private.send_pushes() from public, anon, authenticated;
grant execute on function public.save_push(text, text, text) to authenticated;
grant execute on function public.take_pushes(timestamptz) to service_role;

select cron.schedule('push', '*/15 * * * *', 'select private.send_pushes()');
