-- Which ad brought each order: Meta knows what an ad cost, and only the person knows what it sold. The orders from before, and those
-- brought from a file, don't say it, and that isn't the same as having come from none.

alter table public.orders
  add column campaign_id uuid,
  add column ad_number smallint,
  add constraint orders_ad_is_whole check ((campaign_id is null) = (ad_number is null)),
  add constraint orders_ad_fkey foreign key (user_id, campaign_id, ad_number) references public.ads (user_id, campaign_id, number)
    on delete set null (campaign_id, ad_number);

create index orders_by_ad on public.orders (user_id, campaign_id, ad_number);

-- Replaced, not added to: with two of them, a call that says no ad could be for either.
drop function public.save_order(uuid, uuid, integer, bigint, date, text, text, date);

-- Adds an order or changes what it says. Without a state, a new one is placed and an old one stays where it was.
create function public.save_order(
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

revoke execute on function public.save_order(uuid, uuid, integer, bigint, date, text, text, date, uuid, smallint) from public, anon;
grant execute on function public.save_order(uuid, uuid, integer, bigint, date, text, text, date, uuid, smallint) to authenticated;
