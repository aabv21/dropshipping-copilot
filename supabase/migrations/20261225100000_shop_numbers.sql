-- The same sale can be told by a shop, by the file of a supplier and by hand. The number that the shop gave it is what they have in common.

alter table public.orders
  -- Without the "#" that Shopify writes before it.
  add column shop_number text check (char_length(shop_number) between 1 and 30),
  -- What a file or the shop said last. While the order still says it, nobody corrected it, so a newer figure can take its place.
  add column told_minor bigint check (told_minor between 1 and 1000000000000),
  -- What the shop says it is a sale of. The person may have moved it to another product since, and it is still the same sale.
  add column told_product uuid,
  -- The order of the shop that told it, by the id that Shopify gives it. None when only a file did, which knows less: it doesn't say which
  -- product was given back. Two shops of one person count the same way, because all of them begin at the same number.
  add column told_order text check (char_length(told_order) between 1 and 20);

create index orders_by_shop_number on public.orders (user_id, shop_number) where shop_number is not null;

-- Whether a file or a shop may take an order from one state to another. Never back: what the person corrected is better, and so is what is newer.
create function private.is_ahead(p_from text, p_to text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_from when 'placed' then p_to <> 'placed' when 'shipped' then p_to in ('delivered', 'returned', 'cancelled') when 'delivered' then p_to = 'returned' else false end;
$$;

-- Every way in for a sale that somebody else tells, one order at a time. `p_from` is who tells it:
--   'live'  the shop, as it happens. It says every product of the order, and what was taken out of it. `p_order` is the id it has there.
--   'shop'  the file of the shop. It says every product of the order.
--   'file'  the file of a supplier or a carrier. It says one parcel, which may have the whole order in it.
-- Answers for each part: `saved` is a new one, `moved` one that changed, `kept` one that was already like that, and `stays` one that says
-- something else in the app and is left as it was.
create function private.bring_sale(
  p_user uuid, p_from text, p_number text, p_day date, p_state text, p_state_day date, p_parts jsonb, p_shipping bigint default null, p_order text default null
)
returns table (id uuid, done text, shipping bigint)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  -- A file has only the number, and another shop of the same person may have it too, but hardly in the same month.
  c_near constant integer := 30;
  v_part record;
  v_order public.orders;
  v_lead public.orders;
  v_targets uuid[];
  v_used uuid[] := array[]::uuid[];
  v_total bigint;
  v_most bigint;
  v_parts jsonb;
begin
  -- Two notices of one order at the same moment would each see that it isn't there yet. Their turn is by person, so nobody waits for another.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('orders ' || p_user::text, 0));
  perform private.check_day(p_day);
  perform private.check_day(p_state_day);

  -- Two products of the shop, or two colors of one, can be one product here. They are one sale of it, and the answer is only for the first.
  select sum(m.amount)::bigint, max(m.amount), pg_catalog.jsonb_agg(pg_catalog.to_jsonb(m)) into v_total, v_most, v_parts
  from (
    select min(r.id::text) as id, r.product, sum(r.units)::integer as units, sum(r.amount)::bigint as amount
    from pg_catalog.jsonb_to_recordset(p_parts) as r (id uuid, product uuid, units integer, amount bigint) group by r.product
  ) m;

  -- The supplier told the whole order as one product: how it went is how all of it went.
  select o.* into v_lead from public.orders o
  where p_from <> 'file' and o.user_id = p_user and o.shop_number = p_number and abs(o.placed_on - p_day) <= c_near
    and o.told_product is null and abs(o.told_minor - v_total) < abs(o.told_minor - v_most) and private.is_ahead(p_state, o.state)
  limit 1;

  for v_part in
    -- First the ones that are known by their product, so the rest is shared among what nobody recognizes.
    select r.* from pg_catalog.jsonb_to_recordset(v_parts) as r (id uuid, product uuid, units integer, amount bigint)
    order by exists (
      select from public.orders o where o.user_id = p_user and o.shop_number = p_number and abs(o.placed_on - p_day) <= c_near and coalesce(o.told_product, o.product_id) = r.product
    ) desc, r.id
  loop
    id := v_part.id;
    done := null;
    shipping := null;

    -- Which orders of the app this part is about.
    v_targets := null;
    if p_from = 'file' then
      select array_agg(o.id) into v_targets from public.orders o where o.user_id = p_user and o.id = v_part.id;
    end if;
    if v_targets is null and p_from = 'file' then
      -- One that came back or was cancelled is over: another parcel of the same order is another sale.
      with known as (
        select o.* from public.orders o
        where o.user_id = p_user and o.shop_number = p_number and abs(o.placed_on - p_day) <= c_near and o.told_product is not null
          and (o.state not in ('returned', 'cancelled') or o.state = p_state)
      ), one as (
        select k.id, k.amount_minor from known k where v_part.product in (k.told_product, k.product_id) order by (k.state = p_state) desc, k.created_at, k.id limit 1
      )
      -- Its product alone, unless what it charges is closer to the whole order. With a product the shop doesn't have, the whole order too.
      select array_agg(k.id) into v_targets from known k left join one on true
      where one.id is null or k.id = one.id or abs(v_part.amount - (select sum(a.amount_minor) from known a)) < abs(v_part.amount - one.amount_minor);
    elsif v_targets is null then
      select array[o.id] into v_targets from public.orders o
      where o.user_id = p_user and o.shop_number = p_number and abs(o.placed_on - p_day) <= c_near and o.id <> all (v_used)
        and (p_from <> 'live' or o.told_order is null or o.told_order = p_order)
        and (coalesce(o.told_product, o.product_id) = v_part.product or case p_from when 'live' then o.told_order is null else o.told_product is null end)
      order by (coalesce(o.told_product, o.product_id) = v_part.product) desc, (o.state not in ('returned', 'cancelled')) desc, o.created_at, o.id
      limit 1;
      -- One whose day the person moved further than that.
      if v_targets is null then
        select array_agg(o.id) into v_targets from public.orders o where o.user_id = p_user and o.id = v_part.id;
      end if;
    end if;

    if v_targets is null then
      insert into public.orders as o (id, user_id, product_id, units, amount_minor, placed_on, shop_number, told_minor, told_product, told_order)
      values (
        v_part.id, p_user, v_part.product, v_part.units, v_part.amount, p_day, p_number,
        case when p_number is not null then v_part.amount end, case when p_from <> 'file' then v_part.product end, p_order
      )
      returning o.* into v_order;
      v_targets := array[v_order.id];
      done := 'saved';
      if p_state <> 'placed' then
        perform private.move_order(p_user, v_order.id, p_state, greatest(p_state_day, p_day));
      end if;
      if v_lead.id is not null then
        perform private.move_order(p_user, v_order.id, v_lead.state, greatest(p_day, v_lead.shipped_on, v_lead.delivered_on, v_lead.returned_on, v_lead.cancelled_on));
      end if;
    else
      for v_order in select o.* from public.orders o where o.user_id = p_user and o.id = any (v_targets) order by o.id for update loop
        if p_from = 'file' then
          -- One from before its file said the number.
          update public.orders o set shop_number = p_number, told_minor = v_part.amount
          where o.user_id = p_user and o.id = v_order.id and o.shop_number is null and p_number is not null and o.amount_minor = v_part.amount;
        elsif p_from = 'live' or v_order.told_order is null then
          if v_order.amount_minor = v_order.told_minor and (v_order.amount_minor, v_order.units) is distinct from (v_part.amount, v_part.units) then
            update public.orders o set amount_minor = v_part.amount, units = v_part.units where o.user_id = p_user and o.id = v_order.id returning o.* into v_order;
            perform private.sync_order(v_order);
            done := 'moved';
          end if;
          update public.orders o set told_minor = v_part.amount, told_product = v_part.product, told_order = p_order where o.user_id = p_user and o.id = v_order.id;
        end if;

        if private.is_ahead(v_order.state, p_state) then
          -- Never before a day it already has: the person may have corrected one.
          perform private.move_order(p_user, v_order.id, p_state, greatest(p_state_day, v_order.placed_on, v_order.shipped_on, v_order.delivered_on));
          done := 'moved';
        elsif done is distinct from 'moved' and v_order.state <> p_state then
          done := 'stays';
        end if;
      end loop;
      done := coalesce(done, 'kept');
    end if;
    v_used := v_used || v_targets;

    -- Once for the parcel, whatever is in it, and never for one that the app says didn't leave.
    if p_shipping is not null and p_state in ('shipped', 'delivered', 'returned')
      and not exists (select from public.ledger_entries e where e.user_id = p_user and e.order_id = any (v_targets) and e.type = 'shipping') then
      select o.* into v_order from public.orders o
      where o.user_id = p_user and o.id = any (v_targets) and o.state in ('shipped', 'delivered', 'returned') order by o.amount_minor desc, o.id limit 1;
      if found then
        perform private.write_entry(p_user, pg_catalog.gen_random_uuid(), 'shipping', v_order.placed_on, p_shipping, 'COP', null, v_order.product_id, v_order.id, null, null);
        shipping := p_shipping;
        done := case when done in ('kept', 'stays') then 'moved' else done end;
      end if;
    end if;
    return next;
  end loop;

  -- What this order had, told by the shop or by its file, and doesn't have any more was taken out of it, or given back.
  if p_from = 'live' then
    for v_order in
      select o.* from public.orders o
      where o.user_id = p_user and o.shop_number = p_number and abs(o.placed_on - p_day) <= c_near 
        and (o.told_order = p_order or (o.told_order is null and o.told_product is not null)) and o.id <> all (v_used) and o.state in ('placed', 'shipped', 'delivered')
      order by o.id for update
    loop
      perform private.move_order(p_user, v_order.id, case v_order.state when 'placed' then 'cancelled' else 'returned' end, greatest(p_state_day, v_order.placed_on, v_order.shipped_on, v_order.delivered_on));
    end loop;
  end if;
end;
$$;

revoke execute on function private.is_ahead(text, text) from public, anon, authenticated;
revoke execute on function private.bring_sale(uuid, text, text, date, text, date, jsonb, bigint, text) from public, anon, authenticated;

-- Replaced, because it answers more: also what was written of the shipping.
drop function public.import_orders(jsonb);

-- All or nothing, up to 200 at a time. With `p_look` it answers what it would do, and does nothing: what is shown before accepting can't be
-- something else than what happens after.
create function public.import_orders(p_orders jsonb, p_is_shop boolean default false, p_look boolean default false)
returns table (id uuid, done text, shipping bigint)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user uuid := private.require_user();
  v_sale record;
begin
  if pg_catalog.jsonb_typeof(p_orders) is distinct from 'array' or pg_catalog.jsonb_array_length(p_orders) > 200 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;

  begin
    if p_look then
      -- The products that would be created. They go away with the rest.
      insert into public.products (id, user_id, name)
      select distinct r.product, v_user, r.product::text from pg_catalog.jsonb_to_recordset(p_orders) as r (product uuid) where r.product is not null
      on conflict do nothing;
    end if;

    for v_sale in
      select r.number, r.day, r.state, r.state_day, r.shipping,
        pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', r.id, 'product', r.product, 'units', r.units, 'amount', r.amount)) as parts
      from pg_catalog.jsonb_to_recordset(p_orders)
        as r (id uuid, number text, product uuid, units integer, amount bigint, day date, state text, state_day date, shipping bigint)
      -- The file of a shop has a row for each product of an order.
      group by r.number, r.day, r.state, r.state_day, r.shipping, case when not p_is_shop then r.id end
      -- A supplier that cancels a parcel and makes another says both: first the one that is over, so the other one is seen as new.
      order by (r.state in ('returned', 'cancelled')) desc, min(r.id::text)
    loop
      if p_is_shop and v_sale.number is null then
        raise exception 'no_number' using errcode = '23502';
      end if;
      return query select b.* from private.bring_sale(
        v_user, case when p_is_shop then 'shop' else 'file' end, v_sale.number, v_sale.day, v_sale.state, v_sale.state_day, v_sale.parts, v_sale.shipping
      ) b;
    end loop;

    -- An order that the shop told and that waited for an answer may be one of these (20261225110000_shops.sql).
    perform private.settle_waiting(v_user);

    if p_look then
      raise exception 'only_looking' using errcode = 'ZL000';
    end if;
  exception when sqlstate 'ZL000' then
    null;
  end;
end;
$$;

revoke execute on function public.import_orders(jsonb, boolean, boolean) from public, anon;
grant execute on function public.import_orders(jsonb, boolean, boolean) to authenticated;
