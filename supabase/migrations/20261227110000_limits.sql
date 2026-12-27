-- What one person can use, so that nobody takes what is for everyone: the money of the assistant, and the room of the database.

-- How many of each kind there are in a month, with and without premium, and how many tries in a day.
create function private.assistant_limits(p_kind text, out most integer, out most_premium integer, out tries integer)
language sql
immutable
set search_path = ''
as $$ select l.most, l.most_premium, l.tries from (values ('message', 100, 500, 60), ('draft', 2, 20, 10)) as l (kind, most, most_premium, tries) where l.kind = p_kind $$;
revoke execute on function private.assistant_limits(text) from public, anon, authenticated, service_role;

-- What a person has used, and when there will be more if there aren't now.
create or replace function private.assistant_use(p_user uuid, p_kind text, out used integer, out most integer, out again_on date)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.assistant_day();
  v_month date := pg_catalog.date_trunc('month', v_today::timestamp)::date;
  v_next date := (v_month + interval '1 month')::date;
  v_premium boolean := public.has_premium(p_user);
  v_limits record := private.assistant_limits(p_kind);
  -- A fifth of the money of the month for each person, or two with premium. What is being answered counts as the most it could cost.
  v_is_spent boolean := (
    select coalesce(pg_catalog.sum(d.cost_micros), 0) >= s.monthly_cap_micros * case when v_premium then 2 else 1 end / 5
    from private.assistant_settings s left join public.assistant_days d on d.user_id = p_user and d.day >= v_month and d.day < v_next
    where s.monthly_cap_micros > 0 group by s.monthly_cap_micros
  );
begin
  most := case when v_premium then v_limits.most_premium else v_limits.most end;
  select coalesce(pg_catalog.sum(d.messages), 0),
    case when v_is_spent or coalesce(pg_catalog.sum(d.messages), 0) >= most then v_next
      -- Also the ones given back: someone trying to get past the rules doesn't get to try all day.
      when coalesce(pg_catalog.sum(d.messages + d.refused) filter (where d.day = v_today), 0) >= v_limits.tries then v_today + 1
    end
  into used, again_on
  from public.assistant_days d
  where d.user_id = p_user and d.kind = p_kind and d.day >= v_month and d.day < v_next;
end;
$$;

-- `ok`, `off`, `cap` (the money of the month, everyone's or the part of this person), `month` or `today` (how many times the person may use it).
create or replace function private.assistant_take(p_user uuid, p_kind text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := private.assistant_day();
  v_month date := pg_catalog.date_trunc('month', v_today::timestamp)::date;
  v_reserve bigint := private.assistant_reserve(p_kind);
  v_settings private.assistant_settings;
  v_use record;
begin
  -- One at a time, for everyone: two at once with one left would both see it.
  select s.* into v_settings from private.assistant_settings s for update;
  if not v_settings.enabled then return 'off'; end if;
  if v_settings.month <> v_month then v_settings.spent_micros := 0; end if;
  if v_settings.spent_micros + v_reserve > v_settings.monthly_cap_micros then return 'cap'; end if;

  select u.* into v_use from private.assistant_use(p_user, p_kind) u;
  if v_use.again_on is not null then
    return case when v_use.used >= v_use.most then 'month' when v_use.again_on = v_today + 1 then 'today' else 'cap' end;
  end if;

  update private.assistant_settings set month = v_month, spent_micros = v_settings.spent_micros + v_reserve where id;
  insert into public.assistant_days as d (user_id, day, kind, messages, cost_micros) values (p_user, v_today, p_kind, 1, v_reserve)
  on conflict (user_id, day, kind) do update set messages = d.messages + 1, cost_micros = d.cost_micros + v_reserve;
  return 'ok';
end;
$$;

-- Once for each one taken: what became of it and what it cost. Only an answer counts for the person.
create or replace function private.assistant_close(p_user uuid, p_kind text, p_outcome text, p_cost_micros bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date;
  v_reserve bigint := private.assistant_reserve(p_kind);
begin
  if p_outcome is null or p_outcome not in ('answered', 'refused', 'failed') or p_cost_micros is null or p_cost_micros < 0 then
    raise exception 'not an outcome' using errcode = '23514';
  end if;
  perform 1 from private.assistant_settings for update;

  -- The last day with one: one taken a second before midnight is closed on the next day.
  update public.assistant_days d
  set messages = d.messages - case when p_outcome = 'answered' then 0 else 1 end,
    refused = d.refused + case when p_outcome = 'answered' then 0 else 1 end,
    cost_micros = greatest(d.cost_micros - v_reserve, 0) + p_cost_micros
  where d.user_id = p_user and d.kind = p_kind and d.messages > 0
    and d.day = (select pg_catalog.max(l.day) from public.assistant_days l where l.user_id = p_user and l.kind = p_kind and l.messages > 0)
  returning d.day into v_day;

  if v_day is not null then
    update private.assistant_settings s
    set spent_micros = greatest(s.spent_micros - v_reserve + p_cost_micros, 0)
    where s.month = pg_catalog.date_trunc('month', v_day::timestamp)::date;
  end if;
end;
$$;

-- Everyone who signs in shares one database, and a photo can take 120 KB. Many times more than what a person needs.
create function private.limit_rows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_over boolean;
begin
  -- One at a time for each person: several lists sent at once would each count only their own. What comes after the wait sees what the others saved.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(tg_table_name || ' ' || u.user_id::text, 0))
  from (select distinct a.user_id from added a order by a.user_id) u;
  execute pg_catalog.format(
    'select exists (select from public.%I t where t.user_id in (select a.user_id from added a) group by t.user_id having pg_catalog.count(*) > %s)', tg_table_name, tg_argv[0]::integer
  ) into v_is_over;
  if v_is_over then
    raise exception '%', tg_argv[1] using errcode = 'P0001';
  end if;
  return null;
end;
$$;
revoke execute on function private.limit_rows() from public, anon, authenticated;

create trigger products_limit after insert on public.products
  referencing new table as added for each statement execute function private.limit_rows(500, 'too_many_products');
create trigger product_photos_limit after insert on public.product_photos
  referencing new table as added for each statement execute function private.limit_rows(200, 'too_many_photos');
