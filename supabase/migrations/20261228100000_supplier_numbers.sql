-- Orders brought from the file of a supplier look the same: same product, same price, same day. Its number is what the person finds them by there.
alter table public.orders add column supplier_number text check (char_length(supplier_number) between 1 and 30);

-- The same as before, and it also keeps that number.
create or replace function public.import_orders(p_orders jsonb, p_is_shop boolean default false, p_look boolean default false)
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

    -- One that the shop had told keeps only the number of the shop: its row has another id.
    update public.orders o set supplier_number = r.supplier_number
    from pg_catalog.jsonb_to_recordset(p_orders) as r (id uuid, supplier_number text)
    where o.user_id = v_user and o.id = r.id and r.supplier_number is not null and o.supplier_number is distinct from r.supplier_number;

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
