
-- JR FASHION POS
-- Migration 016: Online Order Management
-- Existing orders and statuses are preserved.

begin;

-- 1. Extend online orders
alter table public.online_orders
  add column if not exists payment_method text not null default 'cod',
  add column if not exists payment_status text not null default 'unpaid',
  add column if not exists delivery_method text not null default 'courier',
  add column if not exists courier_name text,
  add column if not exists tracking_number text,
  add column if not exists admin_note text,
  add column if not exists shipping_note text,
  add column if not exists confirmed_at timestamptz,
  add column if not exists shipped_at timestamptz,
  add column if not exists delivered_at timestamptz,
  add column if not exists cancelled_at timestamptz;

-- 2. Validate order payment and delivery values
alter table public.online_orders
  add constraint online_orders_payment_method_check
  check (payment_method in ('cod','cash','bkash','nagad','rocket','bank','other'));

alter table public.online_orders
  add constraint online_orders_payment_status_check
  check (payment_status in ('unpaid','paid','partial','refunded'));

alter table public.online_orders
  add constraint online_orders_delivery_method_check
  check (delivery_method in ('courier','own_delivery','customer_pickup'));

-- 3. Courier management
create table if not exists public.online_couriers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  phone text,
  website text,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Order activity history
create table if not exists public.online_order_activity (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null
    references public.online_orders(id) on delete cascade,
  old_status text,
  new_status text,
  activity_type text not null,
  description text,
  created_at timestamptz not null default now()
);

create index if not exists online_order_activity_order
  on public.online_order_activity(order_id, created_at desc);

-- 5. Automatic activity log
create or replace function public.log_online_order_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    insert into public.online_order_activity
      (order_id, new_status, activity_type, description)
    values
      (new.id, new.status, 'created', 'Online order created');

    return new;
  end if;

  if old.status is distinct from new.status then
    insert into public.online_order_activity
      (order_id, old_status, new_status, activity_type, description)
    values
      (new.id, old.status, new.status, 'status_changed',
       'Order status changed');
  end if;

  return new;
end;
$$;

drop trigger if exists trg_online_order_activity
  on public.online_orders;

create trigger trg_online_order_activity
after insert or update on public.online_orders
for each row
execute function public.log_online_order_changes();

-- 6. Updated timestamp
drop trigger if exists trg_online_couriers_updated
  on public.online_couriers;

create trigger trg_online_couriers_updated
before update on public.online_couriers
for each row
execute function public.set_updated_at();

-- 7. Row Level Security
alter table public.online_couriers enable row level security;
alter table public.online_order_activity enable row level security;

drop policy if exists owner_all on public.online_couriers;
create policy owner_all on public.online_couriers
for all to authenticated
using (public.is_owner())
with check (public.is_owner());

drop policy if exists owner_all on public.online_order_activity;
create policy owner_all on public.online_order_activity
for all to authenticated
using (public.is_owner())
with check (public.is_owner());

-- 8. Permissions
revoke all on public.online_couriers from anon;
revoke all on public.online_order_activity from anon;

grant select, insert, update, delete
on public.online_couriers to authenticated;

grant select, insert, update, delete
on public.online_order_activity to authenticated;

-- 9. Default courier options
insert into public.online_couriers (name, sort_order)
values
  ('Pathao', 1),
  ('Steadfast', 2),
  ('RedX', 3),
  ('Sundarban', 4),
  ('Other Courier', 5)
on conflict (name) do nothing;

commit;
