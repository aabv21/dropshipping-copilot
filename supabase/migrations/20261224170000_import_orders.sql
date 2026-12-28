-- Orders that come from a file. The app gives the same order the same id each time, so bringing the file again adds nothing.

-- All or nothing, up to 200 at a time. `saved` is a new one, `moved` one that went ahead since the last time, and `kept` one left as it was:
-- what the person corrected by hand is better than the file.
create function public.import_orders(p_orders jsonb)
returns table (id uuid, done text)
language plpgsql
security definer
set search_path = ''
as $$
-- `id` is a column in every query here. The one of the answer is only written to.
#variable_conflict use_column
declare
  v_user uuid := private.require_user();
  v_row record;
  v_order public.orders;
begin
  if pg_catalog.jsonb_typeof(p_orders) is distinct from 'array' or pg_catalog.jsonb_array_length(p_orders) > 200 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;

  for v_row in
    -- In the order of the ids, so two devices bringing the same file wait for each other instead of getting stuck.
    select r.* from pg_catalog.jsonb_to_recordset(p_orders)
      as r (id uuid, product uuid, units integer, amount bigint, day date, state text, state_day date, shipping bigint)
    order by r.id
  loop
    perform private.check_day(v_row.day);
    perform private.check_day(v_row.state_day);

    insert into public.orders as o (id, user_id, product_id, units, amount_minor, placed_on)
    values (v_row.id, v_user, v_row.product, v_row.units, v_row.amount, v_row.day)
    on conflict (user_id, id) do nothing
    returning o.* into v_order;

    id := v_row.id;
    if found then
      done := 'saved';
    else
      select o.* into v_order from public.orders o where o.user_id = v_user and o.id = v_row.id for update;
      done := case when case v_order.state
        when 'placed' then v_row.state <> 'placed'
        when 'shipped' then v_row.state in ('delivered', 'returned', 'cancelled')
        when 'delivered' then v_row.state = 'returned'
        else false
      end then 'moved' else 'kept' end;
    end if;

    if done <> 'kept' then
      if v_row.state <> 'placed' then
        -- Never before a day it already has: the person may have corrected one.
        perform private.move_order(v_user, v_row.id, v_row.state, greatest(v_row.state_day, v_order.placed_on, v_order.shipped_on, v_order.delivered_on));
      end if;
      if v_row.shipping is not null and v_row.state in ('shipped', 'delivered', 'returned') and not exists (
        select from public.ledger_entries e where e.user_id = v_user and e.order_id = v_row.id and e.type = 'shipping'
      ) then
        perform private.write_entry(v_user, pg_catalog.gen_random_uuid(), 'shipping', v_order.placed_on, v_row.shipping, 'COP', null, v_order.product_id, v_row.id, null, null);
      end if;
    end if;
    return next;
  end loop;
end;
$$;

revoke execute on function public.import_orders(jsonb) from public, anon;
grant execute on function public.import_orders(jsonb) to authenticated;
