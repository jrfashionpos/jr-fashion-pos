
-- FILE: supabase/updates/017_courier_settlement.sql
-- Courier COD settlement and online order profit tracking

begin;

-- 1. Preserve product cost at order-item creation time.
alter table public.online_order_items
  add column if not exists unit_cost numeric(14,2),
  add column if not exists line_cost numeric(14,2);

create or replace function public.set_online_order_item_cost()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cost numeric(14,2);
begin
  if new.unit_cost is null then
    select purchase_cost
      into v_cost
      from public.products
     where id = new.product_id;

    if not found then
      raise exception 'Product cost could not be found for this order item';
    end if;

    new.unit_cost := v_cost;
  end if;

  new.line_cost := new.unit_cost * new.qty;
  return new;
end;
$$;

drop trigger if exists trg_online_order_item_cost
  on public.online_order_items;

create trigger trg_online_order_item_cost
before insert or update of qty, unit_cost
on public.online_order_items
for each row
execute function public.set_online_order_item_cost();


-- 2. Courier payment settlement table.
create table if not exists public.courier_settlements (
  id uuid primary key default gen_random_uuid(),

  order_id uuid not null unique
    references public.online_orders(id) on delete restrict,

  gross_cod numeric(14,2) not null check (gross_cod >= 0),
  courier_fee numeric(14,2) not null check (courier_fee >= 0),
  net_received numeric(14,2) not null check (net_received >= 0),

  received_at timestamptz not null,
  reference text,
  note text,

  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),

  constraint courier_settlement_amount_check
    check (net_received = gross_cod - courier_fee)
);

create index if not exists courier_settlements_received
  on public.courier_settlements(received_at desc);


-- 3. Owner-only access.
alter table public.courier_settlements enable row level security;

drop policy if exists owner_all on public.courier_settlements;

create policy owner_all
on public.courier_settlements
for all
to authenticated
using (public.is_owner())
with check (public.is_owner());

revoke all on public.courier_settlements from anon;
grant select, insert, update, delete
  on public.courier_settlements to authenticated;


-- 4. Record one COD settlement per order.
create or replace function public.record_courier_settlement(
  p_order_id uuid,
  p_courier_fee numeric,
  p_received_at timestamptz,
  p_reference text default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.online_orders;
  v_id uuid;
  v_net numeric(14,2);
begin
  if not public.is_owner() then
    raise exception 'Not allowed';
  end if;

  if p_order_id is null
     or p_courier_fee is null
     or p_courier_fee < 0
     or p_received_at is null then
    raise exception 'Invalid settlement information';
  end if;

  select *
    into v_order
    from public.online_orders
   where id = p_order_id
   for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_order.status not in ('delivered', 'returned') then
    raise exception 'Only delivered orders can be settled';
  end if;

  if p_courier_fee > v_order.total then
    raise exception 'Courier fee cannot exceed COD amount';
  end if;

  v_net := v_order.total - p_courier_fee;

  insert into public.courier_settlements (
    order_id,
    gross_cod,
    courier_fee,
    net_received,
    received_at,
    reference,
    note
  )
  values (
    p_order_id,
    v_order.total,
    p_courier_fee,
    v_net,
    p_received_at,
    nullif(btrim(p_reference), ''),
    nullif(btrim(p_note), '')
  )
  returning id into v_id;

  return jsonb_build_object(
    'success', true,
    'settlement_id', v_id,
    'gross_cod', v_order.total,
    'courier_fee', p_courier_fee,
    'net_received', v_net,
    'received_at', p_received_at
  );
end;
$$;

revoke all on function public.record_courier_settlement(
  uuid, numeric, timestamptz, text, text
) from public, anon;

grant execute on function public.record_courier_settlement(
  uuid, numeric, timestamptz, text, text
) to authenticated;


-- 5. Daily report based on actual money received date.
create or replace view public.online_daily_financials as
select
  (cs.received_at at time zone 'Asia/Dhaka')::date as received_date,

  count(*) as settled_orders,

  coalesce(sum(cs.gross_cod), 0)::numeric(14,2)
    as gross_cod,

  coalesce(sum(cs.courier_fee), 0)::numeric(14,2)
    as courier_fees,

  coalesce(sum(cs.net_received), 0)::numeric(14,2)
    as actual_collection,

  coalesce(sum(oi.line_total), 0)::numeric(14,2)
    as product_sales,

  coalesce(sum(oi.line_cost), 0)::numeric(14,2)
    as product_cost,

  (
    coalesce(sum(oi.line_total), 0)
    + coalesce(sum(o.delivery_charge), 0)
    - coalesce(sum(oi.line_cost), 0)
    - coalesce(sum(cs.courier_fee), 0)
  )::numeric(14,2) as estimated_profit

from public.courier_settlements cs
join public.online_orders o on o.id = cs.order_id
left join public.online_order_items oi on oi.order_id = o.id

where public.is_owner()

group by (cs.received_at at time zone 'Asia/Dhaka')::date;

commit;
