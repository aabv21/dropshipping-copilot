-- An order is moved from where the person saw it. From an old list on another device, one that already came back could be marked as delivered.

drop function public.set_order_state(uuid, text, date);

-- An order of a shop with several products is one order here for each, and most times one parcel. What happened to one happened to those that
-- have been in the same place on the same days. One that left on its own, or that was given back alone, goes on alone.
create function public.set_order_state(p_order_id uuid, p_state text, p_day date, p_from text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_id uuid;
  v_rest uuid[];
begin
  -- A notice of the shop about the same parcel waits, or each could hold what the other needs.
  perform private.take_turn(v_user);
  -- Already where it was asked to go, on that same day, is the same request again, after losing the answer.
  if exists (
    select from public.orders o
    where o.user_id = v_user and o.id = p_order_id and o.state <> p_from
      and (o.state, case o.state when 'shipped' then o.shipped_on when 'delivered' then o.delivered_on when 'returned' then o.returned_on when 'cancelled' then o.cancelled_on else p_day end)
        is distinct from (p_state, p_day)
  ) then
    raise exception 'moved_elsewhere' using errcode = 'P0001';
  end if;
  select pg_catalog.array_agg(r.id order by r.id) into v_rest
  from public.orders o join public.orders r on r.user_id = o.user_id and r.shop_number = o.shop_number and r.id <> o.id
    and (r.state, r.placed_on, r.shipped_on, r.delivered_on, r.returned_on, r.cancelled_on) is not distinct from (o.state, o.placed_on, o.shipped_on, o.delivered_on, o.returned_on, o.cancelled_on)
  where o.user_id = v_user and o.id = p_order_id;
  perform private.move_order(v_user, p_order_id, p_state, p_day);
  foreach v_id in array coalesce(v_rest, '{}') loop
    perform private.move_order(v_user, v_id, p_state, p_day);
  end loop;
end;
$$;

revoke execute on function public.set_order_state(uuid, text, date, text) from public, anon;
grant execute on function public.set_order_state(uuid, text, date, text) to authenticated;
