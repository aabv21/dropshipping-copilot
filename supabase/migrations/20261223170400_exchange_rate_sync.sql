-- The official dollar rate (TRM), read by the database itself from Colombia's open data: no key and no extra server.

create extension if not exists http with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- Stores the days found in the source's answer and says how many. One row covers a range: weekends and holidays share a
-- rate. Whatever is malformed is dropped, so a change in the source can never become a false rate.
create function private.store_trm(p_body jsonb)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_stored integer;
begin
  if pg_catalog.jsonb_typeof(p_body) is distinct from 'array' then
    return 0;
  end if;

  with read as (
    select
      case when item ->> 'valor' ~ '^\d{1,6}(\.\d{1,6})?$' then (item ->> 'valor')::numeric end as rate,
      case when pg_catalog.pg_input_is_valid(pg_catalog.left(item ->> 'vigenciadesde', 10), 'date')
        then pg_catalog.left(item ->> 'vigenciadesde', 10)::date end as first_day,
      case when pg_catalog.pg_input_is_valid(pg_catalog.left(item ->> 'vigenciahasta', 10), 'date')
        then pg_catalog.left(item ->> 'vigenciahasta', 10)::date end as last_day
    from pg_catalog.jsonb_array_elements(p_body) item
    where item ->> 'unidad' = 'COP'
  ),
  days as (
    -- The latest row wins if two cover the same day.
    select distinct on (d) d::date as day, r.rate
    from read r
    cross join lateral pg_catalog.generate_series(r.first_day, r.last_day, interval '1 day') d
    where r.rate > 0 and r.last_day - r.first_day <= 15
    order by d, r.first_day desc
  )
  insert into public.exchange_rates (day, base, quote, rate, source)
  select day, 'USD', 'COP', rate, 'TRM datos.gov.co' from days
  on conflict (day, base, quote) do update
    set rate = excluded.rate, source = excluded.source, fetched_at = pg_catalog.now();

  get diagnostics v_stored = row_count;
  return v_stored;
end;
$$;

-- The last ten rows, so a few failed runs leave no gap. Any problem raises: the run shows as failed in
-- cron.job_run_details, and the rates already stored stay as they are.
create function private.sync_exchange_rates()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_response extensions.http_response;
  v_stored integer;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '8000');
  v_response := extensions.http_get(
    'https://www.datos.gov.co/resource/32sa-8pi3.json?$limit=10&$order=vigenciadesde%20DESC'
  );
  if v_response.status <> 200 then
    raise exception 'the rate source answered %', v_response.status;
  end if;
  v_stored := private.store_trm(v_response.content::jsonb);
  if v_stored = 0 then
    raise exception 'the rate source sent no usable rate';
  end if;
  return v_stored;
end;
$$;

revoke execute on function private.store_trm(jsonb) from public, anon, authenticated;
revoke execute on function private.sync_exchange_rates() from public, anon, authenticated;

select cron.schedule('exchange-rates', '17 */6 * * *', 'select private.sync_exchange_rates()');
