-- A new order whose answer was lost is sent again with the same id. By then it may have moved on, from its own page or from another device:
-- what was typed before doesn't take it back.
create or replace function public.save_order(
  p_id uuid, p_product uuid, p_units integer, p_amount bigint, p_placed_on date,
  p_note text default null, p_state text default null, p_state_day date default null,
  p_campaign uuid default null, p_ad smallint default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_order public.orders;
begin
  perform private.check_day(p_placed_on);
  if p_campaign is not null and not exists (select from public.campaigns c where c.user_id = v_user and c.id = p_campaign and c.product_id = p_product) then
    raise exception 'other_ad' using errcode = '23503';
  end if;

  -- Only a new one says its state. The same thing twice is never an error.
  if p_state is not null and exists (
    select from public.orders o
    where o.user_id = v_user and o.id = p_id and o.updated_at > o.created_at
      and (o.product_id, o.units, o.amount_minor, o.placed_on, o.note, o.campaign_id, o.ad_number, o.state, coalesce(o.cancelled_on, o.returned_on, o.delivered_on, o.shipped_on))
        is distinct from (p_product, p_units, p_amount, p_placed_on, p_note, p_campaign, p_ad, p_state, case when p_state <> 'placed' then p_state_day end)
  ) then
    raise exception 'already_saved' using errcode = 'P0001';
  end if;

  insert into public.orders as o (id, user_id, product_id, units, amount_minor, placed_on, note, campaign_id, ad_number)
  values (p_id, v_user, p_product, p_units, p_amount, p_placed_on, p_note, p_campaign, p_ad)
  on conflict (user_id, id) do update
  set product_id = excluded.product_id, units = excluded.units, amount_minor = excluded.amount_minor, placed_on = excluded.placed_on, note = excluded.note,
    campaign_id = excluded.campaign_id, ad_number = excluded.ad_number
  returning o.* into v_order;

  if p_state is null then
    perform private.sync_order(v_order);
  else
    perform private.move_order(v_user, p_id, p_state, p_state_day);
  end if;
end;
$$;
