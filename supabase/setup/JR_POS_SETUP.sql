-- =====================================================================
-- JR FASHION POS - SETUP SQL  (schema version 1.20.0)
--
-- HOW TO USE (once per shop, in that shop's own Supabase project):
--   Supabase Dashboard -> SQL Editor -> New query -> paste this whole
--   file -> Run.  Safe to run again: it never deletes or duplicates data.
--
-- WHAT IT CREATES:
--   * All tables, indexes, constraints (money = numeric, never float)
--   * Row-Level Security: only the shop owner can read/write anything
--   * Default settings (label name SHAFIQ, legacy cost-code mapping)
--   * Helper functions: ownership claim, cost-code decode, create_product
--   * Append-only protection for stock / ledger / audit history
--   * NO demo or fake business data
--
-- NEW PROJECT: run ONLY this file. It already contains updates 002-023.
-- Do not run the files in supabase/updates/ on a new project.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. META
-- ---------------------------------------------------------------------
create table if not exists public.app_meta (
  key   text primary key,
  value text not null
);
insert into public.app_meta (key, value) values ('schema_version', '1.20.0')
  on conflict (key) do update set value = excluded.value;

-- ---------------------------------------------------------------------
-- 1. OWNER (single owner per shop project)
-- ---------------------------------------------------------------------
create table if not exists public.shop_owner (
  user_id    uuid primary key references auth.users (id) on delete restrict,
  created_at timestamptz not null default now()
);
-- At most one row, ever.
create unique index if not exists shop_owner_single on public.shop_owner ((true));

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.shop_owner where user_id = auth.uid());
$$;

-- First signed-in user claims the shop; nobody else can after that.
create or replace function public.claim_ownership()
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if exists (select 1 from public.shop_owner) then
    return exists (select 1 from public.shop_owner where user_id = auth.uid());
  end if;
  insert into public.shop_owner (user_id) values (auth.uid());
  return true;
end;
$$;

-- The app calls this on the Setup screen (before login) to verify the
-- project was prepared. It reveals nothing but version + "has owner".
create or replace function public.get_setup_status()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'schema_version', (select value from public.app_meta where key = 'schema_version'),
    'has_owner',      exists (select 1 from public.shop_owner)
  );
$$;

-- ---------------------------------------------------------------------
-- 2. GENERIC TRIGGER FUNCTIONS
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- History tables cannot be edited or deleted. Corrections are made with
-- new reversal rows. A controlled restore may lift this for one
-- transaction with:  set local jr.allow_restore = 'on';
create or replace function public.forbid_mutation()
returns trigger language plpgsql as $$
begin
  if current_setting('jr.allow_restore', true) = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  raise exception '% is append-only: use a reversal/adjustment entry instead', tg_table_name;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. COST CODE MAPPING (secret purchase-cost letters)
-- ---------------------------------------------------------------------
-- Mapping format: {"R":2,"r":1,...}  letter -> digit.
-- Valid only if exactly 10 distinct single characters map to the 10
-- distinct digits 0-9 (otherwise decoding would be ambiguous).
create or replace function public.validate_cost_map(m jsonb)
returns boolean language plpgsql immutable as $$
declare
  k text; v text; seen int[] := '{}'; n int := 0;
begin
  if m is null or jsonb_typeof(m) <> 'object' then return false; end if;
  for k, v in select key, value from jsonb_each_text(m) loop
    if char_length(k) <> 1 or v !~ '^[0-9]$' then return false; end if;
    if (v::int) = any (seen) then return false; end if;
    seen := seen || v::int;
    n := n + 1;
  end loop;
  return n = 10;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. SETTINGS (exactly one row)
-- ---------------------------------------------------------------------
create table if not exists public.settings (
  id                  smallint primary key default 1 check (id = 1),
  shop_name           text    not null default 'My Shop',
  label_shop_name     text    not null default 'SHAFIQ',
  phone               text,
  address             text,
  currency            text    not null default 'BDT',
  timezone            text    not null default 'Asia/Dhaka',
  product_code_prefix text    not null default '',
  product_code_next   bigint  not null default 1001 check (product_code_next > 0),
  default_low_stock   numeric(12,3) not null default 0 check (default_low_stock >= 0),
  invoice_prefix      text    not null default 'INV-',
  invoice_next        bigint  not null default 1 check (invoice_next > 0),
  invoice_pad         smallint not null default 4 check (invoice_pad between 1 and 10),
  invoice_footer      text    not null default 'Thank you for shopping with us.',
  label_width_mm      numeric(6,2) not null default 38,
  label_height_mm     numeric(6,2) not null default 25,
  cost_code_map       jsonb   not null
    default '{"R":2,"r":1,"A":4,"a":3,"S":6,"s":5,"E":8,"e":7,"L":0,"l":9}'::jsonb
    check (public.validate_cost_map(cost_code_map)),
  updated_at          timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- v1.1.0: payment-reminder message (safe to re-run; adds columns only if missing).
-- Placeholders: {customer} {invoice} {due} {shop}
alter table public.settings add column if not exists reminder_template text not null
  default 'আসসালামু আলাইকুম {customer}, {shop}-এ আপনার ইনভয়েস {invoice} এর ৳{due} বাকি আছে। অনুগ্রহ করে পরিশোধ করুন। ধন্যবাদ।';
alter table public.settings add column if not exists reminder_channel text not null default 'whatsapp';
alter table public.settings drop constraint if exists settings_reminder_channel_chk;
alter table public.settings add constraint settings_reminder_channel_chk
  check (reminder_channel in ('whatsapp','sms'));

drop trigger if exists trg_settings_updated on public.settings;
create trigger trg_settings_updated before update on public.settings
  for each row execute function public.set_updated_at();

-- Decode a cost code (e.g. 'sLL') to a number (500) using the mapping
-- stored in settings. Returns NULL for an invalid code. Owner only.
create or replace function public.decode_cost_code(p_code text)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare
  m jsonb; ch text; out_digits text := ''; d text; code text;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  code := btrim(coalesce(p_code, ''));
  if code = '' then return null; end if;
  select cost_code_map into m from public.settings where id = 1;
  foreach ch in array regexp_split_to_array(code, '') loop
    d := m ->> ch;
    if d is null then return null; end if;
    out_digits := out_digits || d;
  end loop;
  return out_digits::numeric;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. CATEGORIES & PRODUCTS  (text only - no image columns, by design)
-- ---------------------------------------------------------------------
create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (btrim(name) <> ''),
  status     text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- v1.2.0: optional description (safe to re-run)
alter table public.categories add column if not exists description text;
create unique index if not exists categories_name_uq on public.categories (lower(name));
drop trigger if exists trg_categories_updated on public.categories;
create trigger trg_categories_updated before update on public.categories
  for each row execute function public.set_updated_at();

create table if not exists public.products (
  id              uuid primary key default gen_random_uuid(),
  product_code    text not null,
  name            text not null check (btrim(name) <> ''),
  category_id     uuid references public.categories (id) on delete set null,
  barcode         text not null check (barcode ~ '^[ -~]{1,40}$'),
  cost_code       text not null,
  purchase_cost   numeric(14,2) not null check (purchase_cost >= 0),
  selling_price   numeric(14,2) not null check (selling_price >= 0),
  low_stock_alert numeric(12,3) not null default 0 check (low_stock_alert >= 0),
  description     text,
  status          text not null default 'active' check (status in ('active','inactive')),
  legacy_id       text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index if not exists products_code_uq    on public.products (lower(product_code));
create unique index if not exists products_barcode_uq on public.products (lower(barcode));
create unique index if not exists products_legacy_uq  on public.products (legacy_id) where legacy_id is not null;
create index if not exists products_name_idx     on public.products (lower(name));
create index if not exists products_category_idx on public.products (category_id);
create index if not exists products_status_idx   on public.products (status);

drop trigger if exists trg_products_updated on public.products;
create trigger trg_products_updated before update on public.products
  for each row execute function public.set_updated_at();

-- Product Code never changes after creation.
create or replace function public.lock_product_code()
returns trigger language plpgsql as $$
begin
  if new.product_code is distinct from old.product_code
     and coalesce(current_setting('jr.allow_restore', true), '') <> 'on' then
    raise exception 'Product Code cannot be changed';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_products_lock_code on public.products;
create trigger trg_products_lock_code before update on public.products
  for each row execute function public.lock_product_code();

-- Remember every barcode a product ever had (old printed labels still scan).
create table if not exists public.product_barcode_history (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products (id) on delete cascade,
  old_barcode text not null,
  changed_at  timestamptz not null default now()
);
create index if not exists pbh_product_idx on public.product_barcode_history (product_id);
create index if not exists pbh_barcode_idx on public.product_barcode_history (lower(old_barcode));

create or replace function public.log_barcode_change()
returns trigger language plpgsql as $$
begin
  if new.barcode is distinct from old.barcode then
    insert into public.product_barcode_history (product_id, old_barcode)
    values (old.id, old.barcode);
  end if;
  return new;
end;
$$;
drop trigger if exists trg_products_barcode_hist on public.products;
create trigger trg_products_barcode_hist after update on public.products
  for each row execute function public.log_barcode_change();

-- ---------------------------------------------------------------------
-- 6. STOCK  (never stored as a number; always the sum of movements)
-- ---------------------------------------------------------------------
create table if not exists public.stock_movements (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products (id) on delete restrict,
  movement_type text not null check (movement_type in (
    'opening','stock_in','purchase','purchase_reversal','sale','sale_reversal',
    'return_in','supplier_return','damage','adjustment_in','adjustment_out','legacy_import')),
  qty_change  numeric(12,3) not null check (qty_change <> 0),
  unit_cost   numeric(14,2),
  ref_type    text,
  ref_id      uuid,
  note        text,
  created_at  timestamptz not null default now()
);
create index if not exists sm_product_idx on public.stock_movements (product_id, created_at);
create index if not exists sm_ref_idx     on public.stock_movements (ref_type, ref_id);

drop trigger if exists trg_sm_immutable on public.stock_movements;
create trigger trg_sm_immutable before update or delete on public.stock_movements
  for each row execute function public.forbid_mutation();

create or replace view public.product_stock
  with (security_invoker = true) as
select p.id as product_id,
       coalesce(sum(m.qty_change), 0)::numeric(12,3) as stock
from public.products p
left join public.stock_movements m on m.product_id = p.id
group by p.id;

-- v1.4.0: one row per product for the Products list / POS search.
-- Deliberately has NO cost columns. is_low / is_out are ready-made filters.
create or replace view public.product_list
  with (security_invoker = true) as
select p.id, p.product_code,
       nullif(regexp_replace(p.product_code, '\D', '', 'g'), '')::bigint as code_no,
       p.name, p.barcode, p.category_id, c.name as category_name,
       p.selling_price, p.low_stock_alert, p.status, p.description,
       coalesce(s.stock, 0)::numeric(12,3) as stock,
       (coalesce(s.stock, 0) <= 0) as is_out,
       (coalesce(s.stock, 0) > 0 and coalesce(s.stock, 0) <= p.low_stock_alert) as is_low,
       p.created_at, p.updated_at
from public.products p
left join public.categories c on c.id = p.category_id
left join (select product_id, sum(qty_change) as stock
           from public.stock_movements group by product_id) s on s.product_id = p.id;

-- ---------------------------------------------------------------------
-- 7. CUSTOMERS & SUPPLIERS  (+ append-only ledgers)
--    Ledger amount: positive = balance increases (they owe more),
--                   negative = balance decreases (payment/return).
-- ---------------------------------------------------------------------
create table if not exists public.customers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (btrim(name) <> ''),
  mobile     text,
  address    text,
  note       text,
  status     text not null default 'active' check (status in ('active','inactive')),
  legacy_id  text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists customers_name_idx   on public.customers (lower(name));
create index if not exists customers_mobile_idx on public.customers (mobile);
create unique index if not exists customers_legacy_uq on public.customers (legacy_id) where legacy_id is not null;
drop trigger if exists trg_customers_updated on public.customers;
create trigger trg_customers_updated before update on public.customers
  for each row execute function public.set_updated_at();

create table if not exists public.customer_ledger (
  id          uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete restrict,
  entry_type  text not null check (entry_type in ('opening','sale','collection','return','adjustment')),
  amount      numeric(14,2) not null check (amount <> 0),
  entry_date  date not null default current_date,
  ref_type    text,
  ref_id      uuid,
  note        text,
  created_at  timestamptz not null default now()
);
create index if not exists cl_customer_idx on public.customer_ledger (customer_id, entry_date);
drop trigger if exists trg_cl_immutable on public.customer_ledger;
create trigger trg_cl_immutable before update or delete on public.customer_ledger
  for each row execute function public.forbid_mutation();

create table if not exists public.suppliers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (btrim(name) <> ''),
  mobile     text,
  address    text,
  note       text,
  status     text not null default 'active' check (status in ('active','inactive')),
  legacy_id  text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists suppliers_name_idx on public.suppliers (lower(name));
create unique index if not exists suppliers_legacy_uq on public.suppliers (legacy_id) where legacy_id is not null;
drop trigger if exists trg_suppliers_updated on public.suppliers;
create trigger trg_suppliers_updated before update on public.suppliers
  for each row execute function public.set_updated_at();

create table if not exists public.supplier_ledger (
  id          uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete restrict,
  entry_type  text not null check (entry_type in ('opening','purchase','payment','return','adjustment')),
  amount      numeric(14,2) not null check (amount <> 0),
  entry_date  date not null default current_date,
  ref_type    text,
  ref_id      uuid,
  note        text,
  created_at  timestamptz not null default now()
);
create index if not exists sl_supplier_idx on public.supplier_ledger (supplier_id, entry_date);
drop trigger if exists trg_sl_immutable on public.supplier_ledger;
create trigger trg_sl_immutable before update or delete on public.supplier_ledger
  for each row execute function public.forbid_mutation();

create or replace view public.customer_balances with (security_invoker = true) as
select c.id as customer_id, coalesce(sum(l.amount), 0)::numeric(14,2) as due
from public.customers c left join public.customer_ledger l on l.customer_id = c.id
group by c.id;

create or replace view public.supplier_balances with (security_invoker = true) as
select s.id as supplier_id, coalesce(sum(l.amount), 0)::numeric(14,2) as payable
from public.suppliers s left join public.supplier_ledger l on l.supplier_id = s.id
group by s.id;

-- ---------------------------------------------------------------------
-- 8. SALES
-- ---------------------------------------------------------------------
create table if not exists public.sales (
  id              uuid primary key default gen_random_uuid(),
  invoice_no      text not null,
  sale_date       date not null default current_date,
  customer_id     uuid references public.customers (id) on delete set null,
  customer_name   text not null default 'Walk-in Customer',
  subtotal        numeric(14,2) not null check (subtotal >= 0),
  discount        numeric(14,2) not null default 0 check (discount >= 0),
  total           numeric(14,2) not null check (total >= 0),
  paid            numeric(14,2) not null default 0 check (paid >= 0),
  due             numeric(14,2) not null default 0 check (due >= 0),
  cost_total      numeric(14,2) not null default 0 check (cost_total >= 0),
  profit          numeric(14,2) not null default 0,
  status          text not null default 'completed' check (status in ('completed','voided')),
  void_reason     text,
  voided_at       timestamptz,
  idempotency_key text,
  legacy_id       text,
  note            text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index if not exists sales_invoice_uq on public.sales (invoice_no);
create unique index if not exists sales_idem_uq    on public.sales (idempotency_key) where idempotency_key is not null;
create unique index if not exists sales_legacy_uq  on public.sales (legacy_id) where legacy_id is not null;
create index if not exists sales_date_idx     on public.sales (sale_date);
create index if not exists sales_customer_idx on public.sales (customer_id);
drop trigger if exists trg_sales_updated on public.sales;
create trigger trg_sales_updated before update on public.sales
  for each row execute function public.set_updated_at();

create table if not exists public.sale_items (
  id           uuid primary key default gen_random_uuid(),
  sale_id      uuid not null references public.sales (id) on delete cascade,
  product_id   uuid references public.products (id) on delete set null,
  product_name text not null,
  qty          numeric(12,3) not null check (qty > 0),
  unit_price   numeric(14,2) not null check (unit_price >= 0),
  unit_cost    numeric(14,2) not null default 0 check (unit_cost >= 0),
  line_total   numeric(14,2) not null check (line_total >= 0)
);
create index if not exists si_sale_idx    on public.sale_items (sale_id);
create index if not exists si_product_idx on public.sale_items (product_id);

create table if not exists public.sale_payments (
  id         uuid primary key default gen_random_uuid(),
  sale_id    uuid not null references public.sales (id) on delete cascade,
  amount     numeric(14,2) not null check (amount > 0),
  method     text not null default 'cash' check (method in ('cash','bkash','nagad','card','bank','other')),
  paid_at    timestamptz not null default now(),
  note       text
);
create index if not exists sp_sale_idx on public.sale_payments (sale_id);

-- ---------------------------------------------------------------------
-- 9. PURCHASES
-- ---------------------------------------------------------------------
create table if not exists public.purchases (
  id            uuid primary key default gen_random_uuid(),
  supplier_id   uuid references public.suppliers (id) on delete set null,
  supplier_name text not null default '',
  purchase_date date not null default current_date,
  total         numeric(14,2) not null check (total >= 0),
  paid          numeric(14,2) not null default 0 check (paid >= 0),
  due           numeric(14,2) not null default 0 check (due >= 0),
  status        text not null default 'received' check (status in ('received','voided')),
  note          text,
  legacy_id     text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists purchases_date_idx     on public.purchases (purchase_date);
create index if not exists purchases_supplier_idx on public.purchases (supplier_id);
create unique index if not exists purchases_legacy_uq on public.purchases (legacy_id) where legacy_id is not null;
drop trigger if exists trg_purchases_updated on public.purchases;
create trigger trg_purchases_updated before update on public.purchases
  for each row execute function public.set_updated_at();

create table if not exists public.purchase_items (
  id          uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases (id) on delete cascade,
  product_id  uuid references public.products (id) on delete set null,
  item_name   text not null,
  qty         numeric(12,3) not null default 1 check (qty > 0),
  unit_cost   numeric(14,2) not null default 0 check (unit_cost >= 0),
  line_total  numeric(14,2) not null check (line_total >= 0)
);
create index if not exists pi_purchase_idx on public.purchase_items (purchase_id);

create table if not exists public.purchase_payments (
  id          uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases (id) on delete cascade,
  amount      numeric(14,2) not null check (amount > 0),
  method      text not null default 'cash' check (method in ('cash','bkash','nagad','card','bank','other')),
  paid_at     timestamptz not null default now(),
  note        text
);
create index if not exists pp_purchase_idx on public.purchase_payments (purchase_id);

-- ---------------------------------------------------------------------
-- 10. RETURNS
-- ---------------------------------------------------------------------
create table if not exists public.returns (
  id            uuid primary key default gen_random_uuid(),
  sale_id       uuid references public.sales (id) on delete set null,
  customer_id   uuid references public.customers (id) on delete set null,
  return_date   date not null default current_date,
  refund_amount numeric(14,2) not null default 0 check (refund_amount >= 0),
  due_adjustment numeric(14,2) not null default 0 check (due_adjustment >= 0),
  reason        text,
  status        text not null default 'completed' check (status in ('completed','voided')),
  legacy_id     text,
  created_at    timestamptz not null default now()
);
create index if not exists returns_sale_idx on public.returns (sale_id);
create unique index if not exists returns_legacy_uq on public.returns (legacy_id) where legacy_id is not null;

create table if not exists public.return_items (
  id           uuid primary key default gen_random_uuid(),
  return_id    uuid not null references public.returns (id) on delete cascade,
  sale_item_id uuid references public.sale_items (id) on delete set null,
  product_id   uuid references public.products (id) on delete set null,
  product_name text not null,
  qty          numeric(12,3) not null check (qty > 0),
  unit_price   numeric(14,2) not null check (unit_price >= 0),
  unit_cost    numeric(14,2) not null default 0 check (unit_cost >= 0),
  condition    text not null default 'sellable' check (condition in ('sellable','damaged'))
);
create index if not exists ri_return_idx on public.return_items (return_id);

-- ---------------------------------------------------------------------
-- 11. EXPENSES
-- ---------------------------------------------------------------------
create table if not exists public.expense_categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now()
);
create unique index if not exists expcat_name_uq on public.expense_categories (lower(name));
-- Starter list so the Expenses form is usable on day one (editable).
insert into public.expense_categories (name)
  select v from (values ('Rent'),('Salary'),('Utilities'),('Transport'),('Other')) t(v)
  where not exists (select 1 from public.expense_categories);

create table if not exists public.expenses (
  id          uuid primary key default gen_random_uuid(),
  category_id uuid references public.expense_categories (id) on delete set null,
  title       text not null check (btrim(title) <> ''),
  amount      numeric(14,2) not null check (amount > 0),
  expense_date date not null default current_date,
  note        text,
  payment_method text not null default 'cash' check (payment_method in ('cash','bkash','nagad','bank','card','other')),
  reference   text,
  void_reason text,
  voided_at  timestamptz,
  status      text not null default 'active' check (status in ('active','voided')),
  legacy_id   text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
-- Older databases: add the Task 23 columns before building the view (safe to repeat).
alter table public.expenses add column if not exists payment_method text not null default 'cash' check (payment_method in ('cash','bkash','nagad','bank','card','other'));
alter table public.expenses add column if not exists reference text;
alter table public.expenses add column if not exists void_reason text;
alter table public.expenses add column if not exists voided_at timestamptz;

create index if not exists expenses_date_idx on public.expenses (expense_date);
create unique index if not exists expenses_legacy_uq on public.expenses (legacy_id) where legacy_id is not null;
drop trigger if exists trg_expenses_updated on public.expenses;
create trigger trg_expenses_updated before update on public.expenses
  for each row execute function public.set_updated_at();

create or replace function public.void_expense(p_expense_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare e public.expenses%rowtype; reason text;
begin
 if not public.is_owner() then raise exception 'Owner access required'; end if;
 reason:=btrim(coalesce(p_reason,'')); if length(reason)<3 or length(reason)>200 then raise exception 'Cancellation reason must be 3-200 characters'; end if;
 select * into e from public.expenses where id=p_expense_id for update;
 if not found then raise exception 'Expense not found'; end if;
 if e.status='voided' then raise exception 'Expense already cancelled'; end if;
 update public.expenses set status='voided',void_reason=reason,voided_at=now() where id=e.id;
 insert into public.audit_logs(actor,action,entity,entity_id,details) values(auth.uid(),'void_expense','expenses',e.id::text,jsonb_build_object('amount',e.amount,'title',e.title,'reason',reason));
 return jsonb_build_object('id',e.id,'status','voided','amount',e.amount);
end $$;
revoke all on function public.void_expense(uuid,text) from public,anon;
grant execute on function public.void_expense(uuid,text) to authenticated;

-- Rebuild the view (it holds no data) so a changed column order cannot cause an error.
drop view if exists public.expenses_view;
create or replace view public.expenses_view with (security_invoker=true) as
select e.*,c.name as category_name from public.expenses e left join public.expense_categories c on c.id=e.category_id;
grant select on public.expenses_view to authenticated;

-- ---------------------------------------------------------------------
-- 12. AUDIT, BACKUP & IMPORT TRACKING
-- ---------------------------------------------------------------------
create table if not exists public.audit_logs (
  id         uuid primary key default gen_random_uuid(),
  actor      uuid,
  action     text not null,
  entity     text,
  entity_id  text,
  details    jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_created_idx on public.audit_logs (created_at);
drop trigger if exists trg_audit_immutable on public.audit_logs;
create trigger trg_audit_immutable before update or delete on public.audit_logs
  for each row execute function public.forbid_mutation();

create table if not exists public.backup_jobs (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('export','import','restore')),
  status     text not null default 'done' check (status in ('running','done','failed')),
  summary    jsonb,
  created_at timestamptz not null default now()
);

-- Makes importing the same old backup twice harmless.
create table if not exists public.import_records (
  id         uuid primary key default gen_random_uuid(),
  source     text not null,
  source_key text not null,
  target     text,
  target_id  uuid,
  created_at timestamptz not null default now(),
  unique (source, source_key)
);

-- ---------------------------------------------------------------------
-- 13. create_product(): atomic code generation + validation
--     Barcode = ProductCode-CostCode (e.g. 1085-sLL) unless a barcode
--     is supplied (used when importing legacy products unchanged).
-- ---------------------------------------------------------------------
create or replace function public.create_product(
  p_name          text,
  p_cost_code     text,
  p_selling_price numeric,
  p_category_id   uuid    default null,
  p_opening_stock numeric default 0,
  p_low_stock     numeric default null,
  p_description   text    default null,
  p_status        text    default 'active',
  p_barcode       text    default null
) returns public.products
language plpgsql security definer set search_path = public as $$
declare
  s public.settings%rowtype;
  cost numeric;
  code text;
  bc   text;
  rec  public.products;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;

  p_name := btrim(coalesce(p_name, ''));
  if p_name = '' then raise exception 'Product name is required'; end if;

  p_cost_code := btrim(coalesce(p_cost_code, ''));
  cost := public.decode_cost_code(p_cost_code);
  if cost is null then raise exception 'Invalid purchase cost code'; end if;

  if p_selling_price is null or p_selling_price < 0 then
    raise exception 'Invalid selling price';
  end if;
  if coalesce(p_opening_stock, 0) < 0 then
    raise exception 'Opening stock cannot be negative';
  end if;
  if p_status not in ('active','inactive') then
    raise exception 'Invalid status';
  end if;

  -- Atomic counter: concurrent calls can never get the same code.
  update public.settings set product_code_next = product_code_next + 1
    where id = 1 returning * into s;
  code := s.product_code_prefix || (s.product_code_next - 1)::text;

  bc := coalesce(nullif(btrim(p_barcode), ''), code || '-' || p_cost_code);
  if bc !~ '^[ -~]{1,40}$' then
    raise exception 'Barcode may use English letters, numbers and common symbols only (max 40)';
  end if;
  if exists (select 1 from public.products where lower(barcode) = lower(bc)) then
    raise exception 'This barcode already exists on another product';
  end if;

  insert into public.products (
    product_code, name, category_id, barcode, cost_code, purchase_cost,
    selling_price, low_stock_alert, description, status
  ) values (
    code, p_name, p_category_id, bc, p_cost_code, cost,
    p_selling_price, coalesce(p_low_stock, s.default_low_stock),
    nullif(btrim(coalesce(p_description, '')), ''), p_status
  ) returning * into rec;

  if coalesce(p_opening_stock, 0) > 0 then
    insert into public.stock_movements
      (product_id, movement_type, qty_change, unit_cost, ref_type, ref_id, note)
    values
      (rec.id, 'opening', p_opening_stock, cost, 'product', rec.id, 'Opening stock');
  end if;

  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'product.create', 'products', rec.id::text,
          jsonb_build_object('product_code', code, 'barcode', bc));

  return rec;
end;
$$;

-- ---------------------------------------------------------------------
-- 13a. update_product(): validated edit. Product Code never changes.
--      The cost is decoded in the database. Stock is NOT touched here
--      (use stock adjustments). Old barcode is kept by the history trigger.
--      p_barcode null/empty = keep the current barcode.
-- ---------------------------------------------------------------------
create or replace function public.update_product(
  p_id            uuid,
  p_name          text,
  p_cost_code     text,
  p_selling_price numeric,
  p_category_id   uuid    default null,
  p_low_stock     numeric default null,
  p_description   text    default null,
  p_status        text    default 'active',
  p_barcode       text    default null
) returns public.products
language plpgsql security definer set search_path = public as $$
declare
  prev public.products;
  cost numeric;
  bc   text;
  rec  public.products;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  select * into prev from public.products where id = p_id for update;
  if not found then raise exception 'Product not found'; end if;

  p_name := btrim(coalesce(p_name, ''));
  if p_name = '' then raise exception 'Product name is required'; end if;

  p_cost_code := btrim(coalesce(p_cost_code, ''));
  cost := public.decode_cost_code(p_cost_code);
  if cost is null then raise exception 'Invalid purchase cost code'; end if;

  if p_selling_price is null or p_selling_price < 0 then raise exception 'Invalid selling price'; end if;
  if p_status not in ('active','inactive') then raise exception 'Invalid status'; end if;

  bc := coalesce(nullif(btrim(p_barcode), ''), prev.barcode);
  if bc !~ '^[ -~]{1,40}$' then
    raise exception 'Barcode may use English letters, numbers and common symbols only (max 40)';
  end if;
  if lower(bc) <> lower(prev.barcode)
     and exists (select 1 from public.products where lower(barcode) = lower(bc) and id <> p_id) then
    raise exception 'This barcode already exists on another product';
  end if;

  update public.products set
    name = p_name, category_id = p_category_id, cost_code = p_cost_code, purchase_cost = cost,
    selling_price = p_selling_price, low_stock_alert = coalesce(p_low_stock, prev.low_stock_alert),
    description = nullif(btrim(coalesce(p_description, '')), ''), status = p_status, barcode = bc
  where id = p_id returning * into rec;

  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'product.update', 'products', p_id::text,
          jsonb_build_object('barcode_changed', bc <> prev.barcode,
                             'price_changed', prev.selling_price <> p_selling_price,
                             'cost_code_changed', prev.cost_code <> p_cost_code));
  return rec;
end;
$$;

-- ---------------------------------------------------------------------
-- 13b. delete_category(): never deletes products. Moves them to another
--      category (or Uncategorized when p_reassign_to is null), then removes
--      the category - all in one transaction. Returns how many products moved.
-- ---------------------------------------------------------------------
create or replace function public.delete_category(p_id uuid, p_reassign_to uuid default null)
returns integer
language plpgsql security definer set search_path = public as $$
declare moved integer := 0;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  if not exists (select 1 from public.categories where id = p_id) then
    raise exception 'Category not found';
  end if;
  if p_reassign_to is not null then
    if p_reassign_to = p_id then raise exception 'Choose a different category'; end if;
    if not exists (select 1 from public.categories where id = p_reassign_to) then
      raise exception 'Target category not found';
    end if;
  end if;
  update public.products set category_id = p_reassign_to where category_id = p_id;
  get diagnostics moved = row_count;
  delete from public.categories where id = p_id;
  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'category.delete', 'categories', p_id::text,
          jsonb_build_object('products_moved', moved, 'reassigned_to', p_reassign_to));
  return moved;
end;
$$;

-- ---------------------------------------------------------------------
-- 13c. STOCK MOVEMENTS: stock in, count adjustment, damage (v1.5.0)
--      Stock is never edited: every change is a new movement row.
--      Each function locks the product row first, so two devices cannot
--      race each other, and refuses to take stock below zero.
-- ---------------------------------------------------------------------
alter table public.stock_movements add column if not exists reference  text;
alter table public.stock_movements add column if not exists created_by uuid;

-- allow the 'stock_in' type on projects created by an earlier version
alter table public.stock_movements drop constraint if exists stock_movements_movement_type_check;
alter table public.stock_movements add constraint stock_movements_movement_type_check check (movement_type in (
  'opening','stock_in','purchase','purchase_reversal','sale','sale_reversal',
  'return_in','supplier_return','damage','adjustment_in','adjustment_out','legacy_import'));

-- Date picked by the user + current Dhaka time of day (NULL = right now)
create or replace function public.dhaka_stamp(p_date date)
returns timestamptz language sql stable as $$
  select case when p_date is null then now()
    else ((p_date::text || ' ' || to_char(now() at time zone 'Asia/Dhaka', 'HH24:MI:SS'))::timestamp at time zone 'Asia/Dhaka') end;
$$;

create or replace function public._post_stock(
  p_product uuid, p_type text, p_qty numeric, p_reference text, p_note text, p_date date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  cur numeric; prod public.products; mid uuid;
  today date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  select * into prod from public.products where id = p_product for update;
  if not found then raise exception 'Product not found'; end if;
  if p_date is not null and p_date > today then raise exception 'Date cannot be in the future'; end if;
  select coalesce(sum(qty_change), 0) into cur from public.stock_movements where product_id = p_product;
  if cur + p_qty < 0 then raise exception 'Not enough stock: only % in stock', cur; end if;
  insert into public.stock_movements
    (product_id, movement_type, qty_change, unit_cost, ref_type, reference, note, created_at, created_by)
  values
    (p_product, p_type, p_qty, prod.purchase_cost, 'manual',
     nullif(btrim(coalesce(p_reference, '')), ''), nullif(btrim(coalesce(p_note, '')), ''),
     public.dhaka_stamp(p_date), auth.uid())
  returning id into mid;
  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'stock.' || p_type, 'products', p_product::text,
          jsonb_build_object('qty', p_qty, 'before', cur, 'after', cur + p_qty));
  return jsonb_build_object('movement_id', mid, 'stock_before', cur, 'stock_after', cur + p_qty);
end;
$$;

create or replace function public.stock_in(
  p_product_id uuid, p_qty numeric, p_reference text default null, p_note text default null, p_date date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if p_qty is null or p_qty <= 0 then raise exception 'Quantity must be more than zero'; end if;
  return public._post_stock(p_product_id, 'stock_in', p_qty, p_reference, p_note, p_date);
end;
$$;

-- Counted (actual) quantity -> the difference is recorded; reason is required.
create or replace function public.adjust_stock(
  p_product_id uuid, p_counted numeric, p_note text, p_reference text default null, p_date date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cur numeric; diff numeric;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  perform 1 from public.products where id = p_product_id for update;
  if not found then raise exception 'Product not found'; end if;
  if p_counted is null or p_counted < 0 then raise exception 'Counted quantity must be zero or more'; end if;
  if nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'A reason is required'; end if;
  select coalesce(sum(qty_change), 0) into cur from public.stock_movements where product_id = p_product_id;
  diff := p_counted - cur;
  if diff = 0 then raise exception 'Counted quantity equals the current stock: nothing to adjust'; end if;
  return public._post_stock(p_product_id, case when diff > 0 then 'adjustment_in' else 'adjustment_out' end,
                            diff, p_reference, p_note, p_date);
end;
$$;

create or replace function public.damage_stock(
  p_product_id uuid, p_qty numeric, p_note text, p_reference text default null, p_date date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if p_qty is null or p_qty <= 0 then raise exception 'Quantity must be more than zero'; end if;
  if nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'A reason is required'; end if;
  return public._post_stock(p_product_id, 'damage', -p_qty, p_reference, p_note, p_date);
end;
$$;

-- Stock ledger with the running balance after each movement
create or replace view public.stock_history
  with (security_invoker = true) as
select m.id, m.product_id, p.name as product_name, p.product_code, m.movement_type, m.qty_change,
       m.reference, m.note, m.created_at,
       sum(m.qty_change) over (partition by m.product_id order by m.created_at, m.id)::numeric(12,3) as balance
from public.stock_movements m
join public.products p on p.id = m.product_id;

-- ---------------------------------------------------------------------
-- 13d. SALES (v1.6.0): post_sale() = the ONLY way a sale is saved.
--      One transaction: invoice number, sale, items, payments, stock
--      movements, customer due, cost/profit, audit. A retry with the same
--      idempotency_key returns the sale already saved (never a second one).
-- ---------------------------------------------------------------------
alter table public.settings     add column if not exists allow_negative_stock boolean not null default false;
alter table public.sale_items   add column if not exists discount numeric(14,2) not null default 0 check (discount >= 0);
alter table public.sales        add column if not exists change_given numeric(14,2) not null default 0 check (change_given >= 0);
alter table public.sale_payments add column if not exists reference text;
-- v1.7.0: invoice needs lines in the order they were sold, and an optional return policy text
alter table public.sale_items   add column if not exists line_no integer not null default 0;
alter table public.settings     add column if not exists return_policy text not null default '';

-- Payload: { idempotency_key, customer_id|null, sale_date|null, discount, note,
--            items:[{product_id, qty, unit_price, discount}], payments:[{method, amount, reference}] }
create or replace function public.post_sale(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s          public.settings%rowtype;
  today      date := (now() at time zone 'Asia/Dhaka')::date;
  v_key      text := nullif(btrim(coalesce(p->>'idempotency_key', '')), '');
  v_old      public.sales;
  v_cust_id  uuid := nullif(p->>'customer_id', '')::uuid;
  v_customer public.customers;
  v_date     date := coalesce(nullif(p->>'sale_date', '')::date, (now() at time zone 'Asia/Dhaka')::date);
  it         record;
  pr         record;
  pay        record;
  prod       public.products;
  v_sale_id  uuid := gen_random_uuid();
  v_subtotal numeric := 0;
  v_line_disc numeric := 0;
  v_net      numeric;
  v_inv_disc numeric := coalesce(nullif(p->>'discount', '')::numeric, 0);
  v_total    numeric;
  v_paid_in  numeric := 0;
  v_cash     numeric := 0;
  v_change   numeric;
  v_left     numeric;
  v_amt      numeric;
  v_take     numeric;
  v_paid     numeric;
  v_due      numeric;
  v_cost     numeric;
  v_stock    numeric;
  v_n        text;
  v_invoice  text;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') = 0 then
    raise exception 'Add at least one product';
  end if;
  if jsonb_array_length(p->'items') > 200 then raise exception 'Too many lines (200 at most)'; end if;
  if v_date > today then raise exception 'The sale date cannot be in the future'; end if;

  -- double-click / retry protection
  if v_key is not null then
    perform pg_advisory_xact_lock(hashtext('post_sale:' || v_key));
    select * into v_old from public.sales where idempotency_key = v_key;
    if found then
      return jsonb_build_object('sale_id', v_old.id, 'invoice_no', v_old.invoice_no, 'total', v_old.total,
                                'paid', v_old.paid, 'due', v_old.due, 'change', v_old.change_given, 'duplicate', true);
    end if;
  end if;

  select * into s from public.settings where id = 1;

  -- lock the products in a fixed order (no deadlocks), then check each one
  perform 1 from public.products
   where id = any (array(select x.product_id from jsonb_to_recordset(p->'items') as x(product_id uuid)))
   order by id for update;

  for pr in
    select x.product_id, sum(x.qty) as qty
    from jsonb_to_recordset(p->'items') as x(product_id uuid, qty numeric)
    group by x.product_id
  loop
    select * into prod from public.products where id = pr.product_id;
    if not found then raise exception 'Product not found'; end if;
    if prod.status <> 'active' then raise exception '% is inactive and cannot be sold', prod.name; end if;
    select coalesce(sum(qty_change), 0) into v_stock from public.stock_movements where product_id = pr.product_id;
    if v_stock < pr.qty and not s.allow_negative_stock then
      raise exception 'Not enough stock for %: only % in stock', prod.name, v_stock;
    end if;
  end loop;

  -- lines and totals
  for it in
    select x.qty, x.unit_price, coalesce(x.discount, 0) as discount
    from jsonb_to_recordset(p->'items') as x(product_id uuid, qty numeric, unit_price numeric, discount numeric)
  loop
    if it.qty is null or it.qty <= 0 then raise exception 'Quantity must be more than zero'; end if;
    if it.unit_price is null or it.unit_price < 0 then raise exception 'Invalid price'; end if;
    if it.discount < 0 or it.discount > it.qty * it.unit_price then raise exception 'Invalid item discount'; end if;
    v_subtotal  := v_subtotal  + it.qty * it.unit_price;
    v_line_disc := v_line_disc + it.discount;
  end loop;
  v_net := v_subtotal - v_line_disc;
  if v_inv_disc < 0 or v_inv_disc > v_net then raise exception 'Invalid discount'; end if;
  v_total := v_net - v_inv_disc;
  if v_total <= 0 then raise exception 'The total must be more than zero'; end if;

  -- payments (cash overpayment becomes change)
  for pay in
    select x.method, x.amount
    from jsonb_to_recordset(coalesce(p->'payments', '[]'::jsonb)) as x(method text, amount numeric, reference text)
  loop
    if pay.method is null or pay.method not in ('cash','bkash','nagad','card','bank','other') then raise exception 'Invalid payment method'; end if;
    if pay.amount is null or pay.amount <= 0 then raise exception 'Payment amount must be more than zero'; end if;
    v_paid_in := v_paid_in + pay.amount;
    if pay.method = 'cash' then v_cash := v_cash + pay.amount; end if;
  end loop;
  v_change := greatest(v_paid_in - v_total, 0);
  if v_change > v_cash then raise exception 'Extra money can be given back only from cash'; end if;
  v_paid := v_paid_in - v_change;
  v_due  := v_total - v_paid;

  if v_cust_id is not null then
    select * into v_customer from public.customers where id = v_cust_id;
    if not found then raise exception 'Customer not found'; end if;
    if v_customer.status <> 'active' then raise exception 'This customer is inactive'; end if;
  elsif v_due > 0 then
    raise exception 'Choose a customer for a sale with due';
  end if;

  select coalesce(sum(x.qty * pp.purchase_cost), 0) into v_cost
  from jsonb_to_recordset(p->'items') as x(product_id uuid, qty numeric)
  join public.products pp on pp.id = x.product_id;

  -- unique invoice number (the settings row lock serialises concurrent sales)
  update public.settings set invoice_next = invoice_next + 1 where id = 1 returning * into s;
  v_n := (s.invoice_next - 1)::text;
  v_invoice := s.invoice_prefix || case when length(v_n) >= s.invoice_pad then v_n else lpad(v_n, s.invoice_pad, '0') end;

  insert into public.sales (id, invoice_no, sale_date, customer_id, customer_name, subtotal, discount, total, paid, due,
                            cost_total, profit, status, idempotency_key, change_given, note)
  values (v_sale_id, v_invoice, v_date, v_cust_id, coalesce(v_customer.name, 'Walk-in Customer'), v_subtotal,
          v_line_disc + v_inv_disc, v_total, v_paid, v_due, v_cost, v_total - v_cost, 'completed', v_key, v_change,
          nullif(btrim(coalesce(p->>'note', '')), ''));

  insert into public.sale_items (sale_id, line_no, product_id, product_name, qty, unit_price, unit_cost, discount, line_total)
  select v_sale_id, e.n::integer, (e.item->>'product_id')::uuid, pp.name,
         (e.item->>'qty')::numeric, (e.item->>'unit_price')::numeric, pp.purchase_cost,
         coalesce((e.item->>'discount')::numeric, 0),
         (e.item->>'qty')::numeric * (e.item->>'unit_price')::numeric - coalesce((e.item->>'discount')::numeric, 0)
  from jsonb_array_elements(p->'items') with ordinality as e(item, n)
  join public.products pp on pp.id = (e.item->>'product_id')::uuid;

  insert into public.stock_movements (product_id, movement_type, qty_change, unit_cost, ref_type, ref_id, created_by)
  select product_id, 'sale', -qty, unit_cost, 'sale', v_sale_id, auth.uid()
  from public.sale_items where sale_id = v_sale_id;

  v_left := v_change;
  for pay in
    select x.method, x.amount, x.reference
    from jsonb_to_recordset(coalesce(p->'payments', '[]'::jsonb)) as x(method text, amount numeric, reference text)
  loop
    v_amt := pay.amount;
    if pay.method = 'cash' and v_left > 0 then
      v_take := least(v_left, v_amt);
      v_amt := v_amt - v_take;
      v_left := v_left - v_take;
    end if;
    if v_amt > 0 then
      insert into public.sale_payments (sale_id, amount, method, reference)
      values (v_sale_id, v_amt, pay.method, nullif(btrim(coalesce(pay.reference, '')), ''));
    end if;
  end loop;

  if v_cust_id is not null and v_due > 0 then
    insert into public.customer_ledger (customer_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (v_cust_id, 'sale', v_due, v_date, 'sale', v_sale_id, v_invoice);
  end if;

  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'sale.create', 'sales', v_sale_id::text,
          jsonb_build_object('invoice_no', v_invoice, 'total', v_total, 'paid', v_paid, 'due', v_due));

  return jsonb_build_object('sale_id', v_sale_id, 'invoice_no', v_invoice, 'total', v_total,
                            'paid', v_paid, 'due', v_due, 'change', v_change, 'duplicate', false);
end;
$$;

-- ---------------------------------------------------------------------
-- 13e. SALE CANCELLATION (v1.8.0)
--      A saved sale is never edited or deleted. It is CANCELLED by void_sale():
--      stock goes back (sale_reversal), the customer's due from that sale is
--      cancelled (ledger adjustment), the sale is marked cancelled with the
--      reason, and everything is audited. Money already received is NOT
--      refunded by the system: the owner hands it back (shown in the app).
-- ---------------------------------------------------------------------
create or replace function public.guard_sale_rows()
returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('jr.sale_internal', true), '') = 'on'
     or coalesce(current_setting('jr.allow_restore', true), '') = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  raise exception 'Sales cannot be changed or deleted directly. Use Cancel sale.';
end;
$$;
drop trigger if exists trg_sales_guard on public.sales;
create trigger trg_sales_guard before update or delete on public.sales
  for each row execute function public.guard_sale_rows();
drop trigger if exists trg_sale_items_guard on public.sale_items;
create trigger trg_sale_items_guard before update or delete on public.sale_items
  for each row execute function public.guard_sale_rows();
drop trigger if exists trg_sale_payments_guard on public.sale_payments;
create trigger trg_sale_payments_guard before update or delete on public.sale_payments
  for each row execute function public.guard_sale_rows();

create or replace function public.void_sale(p_sale_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  sale     public.sales;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_lines  integer := 0;
  today    date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  if char_length(v_reason) < 3 then raise exception 'A reason is required (at least 3 letters)'; end if;
  if char_length(v_reason) > 200 then raise exception 'The reason is too long (200 letters at most)'; end if;

  select * into sale from public.sales where id = p_sale_id for update;
  if not found then raise exception 'Sale not found'; end if;
  if sale.status = 'voided' then raise exception 'This sale is already cancelled'; end if;
  if exists (select 1 from public.returns where sale_id = p_sale_id and status = 'completed') then
    raise exception 'This sale has returns, so it cannot be cancelled';
  end if;

  perform set_config('jr.sale_internal', 'on', true);

  insert into public.stock_movements (product_id, movement_type, qty_change, unit_cost, ref_type, ref_id, note, created_by)
  select product_id, 'sale_reversal', qty, unit_cost, 'sale', p_sale_id, 'Cancelled ' || sale.invoice_no, auth.uid()
  from public.sale_items where sale_id = p_sale_id and product_id is not null;
  get diagnostics v_lines = row_count;

  if sale.customer_id is not null and sale.due > 0 then
    insert into public.customer_ledger (customer_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (sale.customer_id, 'adjustment', -sale.due, today, 'sale', p_sale_id, 'Cancelled ' || sale.invoice_no);
  end if;

  update public.sales set status = 'voided', void_reason = v_reason, voided_at = now() where id = p_sale_id;

  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'sale.void', 'sales', p_sale_id::text,
          jsonb_build_object('invoice_no', sale.invoice_no, 'reason', v_reason, 'total', sale.total,
                             'paid', sale.paid, 'due_cancelled', sale.due, 'stock_lines_restored', v_lines));

  perform set_config('jr.sale_internal', 'off', true);
  return jsonb_build_object('sale_id', p_sale_id, 'invoice_no', sale.invoice_no, 'stock_lines_restored', v_lines,
                            'due_cancelled', sale.due, 'paid_to_refund', sale.paid);
end;
$$;

-- ---------------------------------------------------------------------
-- 13f. CUSTOMERS (v1.9.0): create with opening due, list/ledger views,
--      reminder log. Opening due is a LEDGER entry, never a sale.
-- ---------------------------------------------------------------------
-- mobile numbers are stored as 01XXXXXXXXX (NOT VALID = old rows are not re-checked)
alter table public.customers drop constraint if exists customers_mobile_fmt;
alter table public.customers add constraint customers_mobile_fmt
  check (mobile is null or mobile ~ '^01[3-9][0-9]{8}$') not valid;

create table if not exists public.reminder_log (
  id          uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete restrict,
  channel     text not null check (channel in ('whatsapp','sms')),
  message     text not null,
  due_amount  numeric(14,2) not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists reminder_log_customer_idx on public.reminder_log (customer_id, created_at desc);

create or replace function public.create_customer(
  p_name text, p_mobile text default null, p_address text default null,
  p_note text default null, p_opening_due numeric default 0)
returns public.customers language plpgsql security definer set search_path = public as $$
declare rec public.customers;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  p_name := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  if p_name = '' then raise exception 'Customer name is required'; end if;
  if char_length(p_name) > 80 then raise exception 'Customer name is too long'; end if;
  p_mobile := nullif(btrim(coalesce(p_mobile, '')), '');
  if p_mobile is not null and p_mobile !~ '^01[3-9][0-9]{8}$' then raise exception 'Enter a valid Bangladesh mobile number'; end if;
  if coalesce(p_opening_due, 0) < 0 then raise exception 'Opening due cannot be negative'; end if;

  insert into public.customers (name, mobile, address, note)
  values (p_name, p_mobile, nullif(btrim(coalesce(p_address, '')), ''), nullif(btrim(coalesce(p_note, '')), ''))
  returning * into rec;

  if coalesce(p_opening_due, 0) > 0 then
    insert into public.customer_ledger (customer_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (rec.id, 'opening', p_opening_due, (now() at time zone 'Asia/Dhaka')::date, 'customer', rec.id, 'Opening due');
  end if;
  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'customer.create', 'customers', rec.id::text, jsonb_build_object('opening_due', coalesce(p_opening_due, 0)));
  return rec;
end;
$$;

-- one row per customer with the numbers the list needs
create or replace view public.customer_list with (security_invoker = true) as
select c.id, c.name, c.mobile, c.address, c.note, c.status, c.created_at,
       coalesce(l.due, 0)::numeric(14,2)            as due,
       coalesce(s.total, 0)::numeric(14,2)          as total_purchase,
       s.last_purchase,
       r.last_reminder
from public.customers c
left join (select customer_id, sum(amount) as due from public.customer_ledger group by customer_id) l on l.customer_id = c.id
left join (select customer_id, sum(total) as total, max(created_at) as last_purchase
           from public.sales where status = 'completed' and customer_id is not null group by customer_id) s on s.customer_id = c.id
left join (select customer_id, max(created_at) as last_reminder from public.reminder_log group by customer_id) r on r.customer_id = c.id;

-- ledger with the running balance after each entry
create or replace view public.customer_ledger_history with (security_invoker = true) as
select l.id, l.customer_id, l.entry_type, l.amount, l.entry_date, l.note, l.ref_type, l.ref_id, l.created_at,
       sum(l.amount) over (partition by l.customer_id order by l.entry_date, l.created_at, l.id)::numeric(14,2) as balance
from public.customer_ledger l;

-- ---------------------------------------------------------------------
-- 13g. SUPPLIERS (v1.10.0): create with opening payable, list/ledger views.
--      Opening payable is a LEDGER entry, never a purchase or an expense.
--      purchases.paid = paid at the time of purchase; later payments are
--      ledger entries (entry_type 'payment').
-- ---------------------------------------------------------------------
alter table public.suppliers drop constraint if exists suppliers_phone_fmt;
alter table public.suppliers add constraint suppliers_phone_fmt
  check (mobile is null or mobile ~ '^[0-9+][0-9+ -]{3,19}$') not valid;

create or replace function public.create_supplier(
  p_name text, p_phone text default null, p_address text default null,
  p_note text default null, p_opening_payable numeric default 0)
returns public.suppliers language plpgsql security definer set search_path = public as $$
declare rec public.suppliers;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  p_name := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  if p_name = '' then raise exception 'Supplier name is required'; end if;
  if char_length(p_name) > 80 then raise exception 'Supplier name is too long'; end if;
  p_phone := nullif(btrim(coalesce(p_phone, '')), '');
  if p_phone is not null and p_phone !~ '^[0-9+][0-9+ -]{3,19}$' then raise exception 'Enter a valid phone number'; end if;
  if coalesce(p_opening_payable, 0) < 0 then raise exception 'Opening payable cannot be negative'; end if;

  insert into public.suppliers (name, mobile, address, note)
  values (p_name, p_phone, nullif(btrim(coalesce(p_address, '')), ''), nullif(btrim(coalesce(p_note, '')), ''))
  returning * into rec;

  if coalesce(p_opening_payable, 0) > 0 then
    insert into public.supplier_ledger (supplier_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (rec.id, 'opening', p_opening_payable, (now() at time zone 'Asia/Dhaka')::date, 'supplier', rec.id, 'Opening payable');
  end if;
  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'supplier.create', 'suppliers', rec.id::text, jsonb_build_object('opening_payable', coalesce(p_opening_payable, 0)));
  return rec;
end;
$$;

create or replace view public.supplier_list with (security_invoker = true) as
select s.id, s.name, s.mobile, s.address, s.note, s.status, s.created_at,
       coalesce(l.due, 0)::numeric(14,2)                        as due,
       coalesce(p.total, 0)::numeric(14,2)                      as total_purchase,
       (coalesce(p.paid, 0) + coalesce(l.paid_later, 0))::numeric(14,2) as paid,
       p.last_purchase
from public.suppliers s
left join (select supplier_id, sum(amount) as due,
                  sum(case when entry_type = 'payment' then -amount else 0 end) as paid_later
           from public.supplier_ledger group by supplier_id) l on l.supplier_id = s.id
left join (select supplier_id, sum(total) as total, sum(paid) as paid, max(purchase_date) as last_purchase
           from public.purchases where status = 'received' and supplier_id is not null group by supplier_id) p on p.supplier_id = s.id;

create or replace view public.supplier_ledger_history with (security_invoker = true) as
select l.id, l.supplier_id, l.entry_type, l.amount, l.entry_date, l.note, l.ref_type, l.ref_id, l.created_at,
       sum(l.amount) over (partition by l.supplier_id order by l.entry_date, l.created_at, l.id)::numeric(14,2) as balance
from public.supplier_ledger l;

-- ---------------------------------------------------------------------
-- 13h. PURCHASES (v1.11.0): post_purchase() is the ONLY way a purchase is
--      saved. One transaction: purchase number, purchase, lines, payments,
--      stock IN (movement ledger), supplier due (ledger), audit. A retry with
--      the same idempotency_key returns the purchase already saved.
--      Costing method: the product's current cost is NOT changed by a purchase
--      unless the line is ticked "set as product cost" (then cost_code and
--      purchase_cost follow it; the barcode is NOT changed, printed labels stay valid).
--      A saved purchase is never edited or deleted: void_purchase() reverses it.
-- ---------------------------------------------------------------------
alter table public.settings add column if not exists purchase_prefix text not null default 'PUR-';
alter table public.settings add column if not exists purchase_next  bigint not null default 1 check (purchase_next > 0);
alter table public.settings add column if not exists purchase_pad   smallint not null default 4 check (purchase_pad between 1 and 10);

alter table public.purchases add column if not exists purchase_no      text;
alter table public.purchases add column if not exists reference        text;
alter table public.purchases add column if not exists subtotal         numeric(14,2) not null default 0;
alter table public.purchases add column if not exists discount         numeric(14,2) not null default 0 check (discount >= 0);
alter table public.purchases add column if not exists idempotency_key  text;
alter table public.purchases add column if not exists void_reason      text;
alter table public.purchases add column if not exists voided_at        timestamptz;
create unique index if not exists purchases_no_uq   on public.purchases (purchase_no) where purchase_no is not null;
create unique index if not exists purchases_idem_uq on public.purchases (idempotency_key) where idempotency_key is not null;
alter table public.purchase_items    add column if not exists line_no   integer not null default 0;
alter table public.purchase_payments add column if not exists reference text;

-- 450 -> 'AsL' using the Cost Code Mapping. NULL when the cost is not a whole number or a digit has no letter.
create or replace function public.encode_cost_code(p_cost numeric)
returns text language plpgsql stable security definer set search_path = public as $$
declare m jsonb; ch text; letter text; out_text text := '';
begin
  if p_cost is null or p_cost < 0 or p_cost <> trunc(p_cost) then return null; end if;
  select cost_code_map into m from public.settings where id = 1;
  foreach ch in array regexp_split_to_array(trunc(p_cost)::bigint::text, '') loop
    select key into letter from jsonb_each_text(m) where value = ch limit 1;
    if letter is null then return null; end if;
    out_text := out_text || letter;
  end loop;
  return out_text;
end;
$$;

create or replace function public.guard_purchase_rows()
returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('jr.purchase_internal', true), '') = 'on'
     or coalesce(current_setting('jr.allow_restore', true), '') = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  raise exception 'Purchases cannot be changed or deleted directly. Use Cancel purchase.';
end;
$$;
drop trigger if exists trg_purchases_guard on public.purchases;
create trigger trg_purchases_guard before update or delete on public.purchases
  for each row execute function public.guard_purchase_rows();
drop trigger if exists trg_purchase_items_guard on public.purchase_items;
create trigger trg_purchase_items_guard before update or delete on public.purchase_items
  for each row execute function public.guard_purchase_rows();
drop trigger if exists trg_purchase_payments_guard on public.purchase_payments;
create trigger trg_purchase_payments_guard before update or delete on public.purchase_payments
  for each row execute function public.guard_purchase_rows();

-- Payload: { idempotency_key, supplier_id, purchase_date|null, reference, discount, note,
--            items:[{product_id, qty, unit_cost, update_cost}], payments:[{method, amount, reference}] }
create or replace function public.post_purchase(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s          public.settings%rowtype;
  today      date := (now() at time zone 'Asia/Dhaka')::date;
  v_key      text := nullif(btrim(coalesce(p->>'idempotency_key', '')), '');
  v_old      public.purchases;
  v_sup_id   uuid := nullif(p->>'supplier_id', '')::uuid;
  v_sup      public.suppliers;
  v_date     date := coalesce(nullif(p->>'purchase_date', '')::date, (now() at time zone 'Asia/Dhaka')::date);
  it         record;
  pay        record;
  prod       public.products;
  v_id       uuid := gen_random_uuid();
  v_subtotal numeric := 0;
  v_disc     numeric := coalesce(nullif(p->>'discount', '')::numeric, 0);
  v_total    numeric;
  v_paid     numeric := 0;
  v_due      numeric;
  v_n        text;
  v_no       text;
  v_code     text;
  v_updated  integer := 0;
  v_skipped  integer := 0;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') = 0 then raise exception 'Add at least one product'; end if;
  if jsonb_array_length(p->'items') > 200 then raise exception 'Too many lines (200 at most)'; end if;
  if v_sup_id is null then raise exception 'Choose a supplier'; end if;
  if v_date > today then raise exception 'The purchase date cannot be in the future'; end if;

  if v_key is not null then
    perform pg_advisory_xact_lock(hashtext('post_purchase:' || v_key));
    select * into v_old from public.purchases where idempotency_key = v_key;
    if found then
      return jsonb_build_object('purchase_id', v_old.id, 'purchase_no', v_old.purchase_no, 'total', v_old.total,
                                'paid', v_old.paid, 'due', v_old.due, 'duplicate', true);
    end if;
  end if;

  select * into v_sup from public.suppliers where id = v_sup_id;
  if not found then raise exception 'Supplier not found'; end if;
  if v_sup.status <> 'active' then raise exception 'This supplier is inactive'; end if;

  perform 1 from public.products
   where id = any (array(select x.product_id from jsonb_to_recordset(p->'items') as x(product_id uuid)))
   order by id for update;

  for it in select x.product_id, x.qty, x.unit_cost
            from jsonb_to_recordset(p->'items') as x(product_id uuid, qty numeric, unit_cost numeric)
  loop
    select * into prod from public.products where id = it.product_id;
    if not found then raise exception 'Product not found'; end if;
    if prod.status <> 'active' then raise exception '% is inactive and cannot be bought', prod.name; end if;
    if it.qty is null or it.qty <= 0 then raise exception 'Quantity must be more than zero'; end if;
    if it.unit_cost is null or it.unit_cost < 0 then raise exception 'Invalid cost'; end if;
    v_subtotal := v_subtotal + it.qty * it.unit_cost;
  end loop;
  if v_disc < 0 or v_disc > v_subtotal then raise exception 'Invalid discount'; end if;
  v_total := v_subtotal - v_disc;
  if v_total <= 0 then raise exception 'The total must be more than zero'; end if;

  for pay in select x.method, x.amount
             from jsonb_to_recordset(coalesce(p->'payments', '[]'::jsonb)) as x(method text, amount numeric, reference text)
  loop
    if pay.method is null or pay.method not in ('cash','bkash','nagad','card','bank','other') then raise exception 'Invalid payment method'; end if;
    if pay.amount is null or pay.amount <= 0 then raise exception 'Payment amount must be more than zero'; end if;
    v_paid := v_paid + pay.amount;
  end loop;
  if v_paid > v_total then raise exception 'The paid amount cannot be more than the total'; end if;
  v_due := v_total - v_paid;

  update public.settings set purchase_next = purchase_next + 1 where id = 1 returning * into s;
  v_n := (s.purchase_next - 1)::text;
  v_no := s.purchase_prefix || case when length(v_n) >= s.purchase_pad then v_n else lpad(v_n, s.purchase_pad, '0') end;

  insert into public.purchases (id, purchase_no, supplier_id, supplier_name, purchase_date, reference, subtotal, discount,
                                total, paid, due, status, note, idempotency_key)
  values (v_id, v_no, v_sup_id, v_sup.name, v_date, nullif(btrim(coalesce(p->>'reference', '')), ''), v_subtotal, v_disc,
          v_total, v_paid, v_due, 'received', nullif(btrim(coalesce(p->>'note', '')), ''), v_key);

  insert into public.purchase_items (purchase_id, line_no, product_id, item_name, qty, unit_cost, line_total)
  select v_id, e.n::integer, (e.item->>'product_id')::uuid, pp.name, (e.item->>'qty')::numeric, (e.item->>'unit_cost')::numeric,
         (e.item->>'qty')::numeric * (e.item->>'unit_cost')::numeric
  from jsonb_array_elements(p->'items') with ordinality as e(item, n)
  join public.products pp on pp.id = (e.item->>'product_id')::uuid;

  insert into public.stock_movements (product_id, movement_type, qty_change, unit_cost, ref_type, ref_id, created_by)
  select product_id, 'purchase', qty, unit_cost, 'purchase', v_id, auth.uid()
  from public.purchase_items where purchase_id = v_id and product_id is not null;

  for pay in select x.method, x.amount, x.reference
             from jsonb_to_recordset(coalesce(p->'payments', '[]'::jsonb)) as x(method text, amount numeric, reference text)
  loop
    insert into public.purchase_payments (purchase_id, amount, method, reference)
    values (v_id, pay.amount, pay.method, nullif(btrim(coalesce(pay.reference, '')), ''));
  end loop;

  if v_due > 0 then
    insert into public.supplier_ledger (supplier_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (v_sup_id, 'purchase', v_due, v_date, 'purchase', v_id, v_no);
  end if;

  -- lines ticked "set as product cost": cost_code + purchase_cost follow; the barcode is left alone
  for it in select (e.item->>'product_id')::uuid as product_id, (e.item->>'unit_cost')::numeric as unit_cost
            from jsonb_array_elements(p->'items') as e(item)
            where coalesce((e.item->>'update_cost')::boolean, false)
  loop
    v_code := public.encode_cost_code(it.unit_cost);
    if v_code is null then v_skipped := v_skipped + 1;
    else
      update public.products set cost_code = v_code, purchase_cost = it.unit_cost where id = it.product_id;
      insert into public.audit_logs (actor, action, entity, entity_id, details)
      values (auth.uid(), 'product.cost_from_purchase', 'products', it.product_id::text, jsonb_build_object('purchase_no', v_no));
      v_updated := v_updated + 1;
    end if;
  end loop;

  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'purchase.create', 'purchases', v_id::text,
          jsonb_build_object('purchase_no', v_no, 'total', v_total, 'paid', v_paid, 'due', v_due));

  return jsonb_build_object('purchase_id', v_id, 'purchase_no', v_no, 'total', v_total, 'paid', v_paid, 'due', v_due,
                            'cost_updated', v_updated, 'cost_skipped', v_skipped, 'duplicate', false);
end;
$$;

create or replace function public.void_purchase(p_purchase_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  pur      public.purchases;
  v_reason text := btrim(coalesce(p_reason, ''));
  r        record;
  v_stock  numeric;
  v_name   text;
  v_lines  integer := 0;
  today    date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  if char_length(v_reason) < 3 then raise exception 'A reason is required (at least 3 letters)'; end if;
  if char_length(v_reason) > 200 then raise exception 'The reason is too long (200 letters at most)'; end if;

  select * into pur from public.purchases where id = p_purchase_id for update;
  if not found then raise exception 'Purchase not found'; end if;
  if pur.status = 'voided' then raise exception 'This purchase is already cancelled'; end if;

  perform 1 from public.products
   where id in (select product_id from public.purchase_items where purchase_id = p_purchase_id and product_id is not null)
   order by id for update;

  for r in select product_id, sum(qty) as q from public.purchase_items
           where purchase_id = p_purchase_id and product_id is not null group by product_id
  loop
    select coalesce(sum(qty_change), 0) into v_stock from public.stock_movements where product_id = r.product_id;
    if v_stock < r.q then
      select name into v_name from public.products where id = r.product_id;
      raise exception 'Cannot cancel: % has only % in stock but this purchase added % (some were sold). Use a supplier return instead.', v_name, v_stock, r.q;
    end if;
  end loop;

  perform set_config('jr.purchase_internal', 'on', true);

  insert into public.stock_movements (product_id, movement_type, qty_change, unit_cost, ref_type, ref_id, note, created_by)
  select product_id, 'purchase_reversal', -qty, unit_cost, 'purchase', p_purchase_id, 'Cancelled ' || pur.purchase_no, auth.uid()
  from public.purchase_items where purchase_id = p_purchase_id and product_id is not null;
  get diagnostics v_lines = row_count;

  if pur.supplier_id is not null and pur.due > 0 then
    insert into public.supplier_ledger (supplier_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (pur.supplier_id, 'adjustment', -pur.due, today, 'purchase', p_purchase_id, 'Cancelled ' || pur.purchase_no);
  end if;

  update public.purchases set status = 'voided', void_reason = v_reason, voided_at = now() where id = p_purchase_id;

  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'purchase.void', 'purchases', p_purchase_id::text,
          jsonb_build_object('purchase_no', pur.purchase_no, 'reason', v_reason, 'total', pur.total, 'paid', pur.paid, 'due_cancelled', pur.due));

  perform set_config('jr.purchase_internal', 'off', true);
  return jsonb_build_object('purchase_id', p_purchase_id, 'purchase_no', pur.purchase_no, 'stock_lines_reversed', v_lines,
                            'due_cancelled', pur.due, 'paid_to_get_back', pur.paid);
end;
$$;

-- ---------------------------------------------------------------------
-- 13i. DUE MANAGEMENT (v1.12.0): receive customer payment, pay supplier.
--      Every payment is ONE row in due_payments (the receipt / voucher) plus
--      ONE ledger entry (customer 'collection' / supplier 'payment', negative
--      amount). Paying more than the current due is refused. A saved payment
--      is never edited or deleted: void_due_payment() cancels it with a reason
--      (a reversing ledger entry is added; the original stays visible).
-- ---------------------------------------------------------------------
alter table public.settings add column if not exists receipt_next bigint   not null default 1 check (receipt_next > 0);
alter table public.settings add column if not exists receipt_pad  smallint not null default 4 check (receipt_pad between 1 and 10);

create table if not exists public.due_payments (
  id              uuid primary key default gen_random_uuid(),
  receipt_no      text not null,
  party_type      text not null check (party_type in ('customer','supplier')),
  customer_id     uuid references public.customers (id) on delete restrict,
  supplier_id     uuid references public.suppliers (id) on delete restrict,
  party_name      text not null,
  amount          numeric(14,2) not null check (amount > 0),
  method          text not null default 'cash' check (method in ('cash','bkash','nagad','card','bank','other')),
  reference       text,
  note            text,
  pay_date        date not null default current_date,
  due_before      numeric(14,2) not null,
  due_after       numeric(14,2) not null,
  status          text not null default 'completed' check (status in ('completed','voided')),
  void_reason     text,
  voided_at       timestamptz,
  idempotency_key text,
  created_at      timestamptz not null default now(),
  check ((party_type = 'customer' and customer_id is not null and supplier_id is null)
      or (party_type = 'supplier' and supplier_id is not null and customer_id is null))
);
create unique index if not exists due_payments_no_uq   on public.due_payments (receipt_no);
create unique index if not exists due_payments_idem_uq on public.due_payments (idempotency_key) where idempotency_key is not null;
create index if not exists due_payments_customer_idx on public.due_payments (customer_id, pay_date);
create index if not exists due_payments_supplier_idx on public.due_payments (supplier_id, pay_date);
create index if not exists due_payments_date_idx     on public.due_payments (pay_date);

create or replace function public.guard_due_payments()
returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('jr.due_internal', true), '') = 'on'
     or coalesce(current_setting('jr.allow_restore', true), '') = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  raise exception 'Payments cannot be changed or deleted directly. Use Cancel payment.';
end;
$$;
drop trigger if exists trg_due_payments_guard on public.due_payments;
create trigger trg_due_payments_guard before update or delete on public.due_payments
  for each row execute function public.guard_due_payments();

alter table public.due_payments enable row level security;
drop policy if exists owner_all on public.due_payments;
create policy owner_all on public.due_payments for all to authenticated
  using (public.is_owner()) with check (public.is_owner());
grant select, insert, update, delete on public.due_payments to authenticated;
revoke all on public.due_payments from anon;

-- Payload: { idempotency_key, party_type 'customer'|'supplier', party_id, amount, method, reference, note, pay_date|null }
create or replace function public.post_due_payment(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  today   date := (now() at time zone 'Asia/Dhaka')::date;
  v_key   text := nullif(btrim(coalesce(p->>'idempotency_key', '')), '');
  v_type  text := p->>'party_type';
  v_id    uuid := nullif(p->>'party_id', '')::uuid;
  v_amt   numeric;
  v_method text := coalesce(nullif(btrim(coalesce(p->>'method', '')), ''), 'cash');
  v_date  date := coalesce(nullif(p->>'pay_date', '')::date, today);
  v_ref   text := nullif(btrim(coalesce(p->>'reference', '')), '');
  v_note  text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_old   public.due_payments;
  v_name  text; v_before numeric; v_after numeric; v_no text; v_n text; s public.settings%rowtype;
  v_row   uuid := gen_random_uuid();
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  if v_type not in ('customer', 'supplier') then raise exception 'Unknown payment type'; end if;
  if v_id is null then raise exception 'Choose who the payment is for'; end if;
  if v_method not in ('cash','bkash','nagad','card','bank','other') then raise exception 'Unknown payment method'; end if;
  begin v_amt := (p->>'amount')::numeric; exception when others then v_amt := null; end;
  if v_amt is null or v_amt <= 0 then raise exception 'Amount must be more than zero'; end if;
  if v_amt <> round(v_amt, 2) then raise exception 'Amount can have at most 2 decimal places'; end if;
  if v_amt > 99999999 then raise exception 'Amount is too large'; end if;
  if v_date > today then raise exception 'Date cannot be in the future'; end if;
  if v_ref is not null and char_length(v_ref) > 60 then raise exception 'Reference is too long'; end if;
  if v_note is not null and char_length(v_note) > 200 then raise exception 'Note is too long (200 letters at most)'; end if;

  if v_key is not null then
    select * into v_old from public.due_payments where idempotency_key = v_key;
    if found then
      return jsonb_build_object('payment_id', v_old.id, 'receipt_no', v_old.receipt_no, 'amount', v_old.amount,
                                'due_before', v_old.due_before, 'due_after', v_old.due_after, 'duplicate', true);
    end if;
  end if;

  if v_type = 'customer' then
    select name into v_name from public.customers where id = v_id for update;
    if not found then raise exception 'Customer not found'; end if;
    select coalesce(sum(amount), 0) into v_before from public.customer_ledger where customer_id = v_id;
  else
    select name into v_name from public.suppliers where id = v_id for update;
    if not found then raise exception 'Supplier not found'; end if;
    select coalesce(sum(amount), 0) into v_before from public.supplier_ledger where supplier_id = v_id;
  end if;
  if v_before <= 0 then raise exception '% has no due', v_name; end if;
  if v_amt > v_before then raise exception 'Amount is more than the current due (%)', to_char(v_before, 'FM999,999,990.00'); end if;
  v_after := v_before - v_amt;

  update public.settings set receipt_next = receipt_next + 1 where id = 1 returning * into s;
  v_n  := (s.receipt_next - 1)::text;
  v_no := case when v_type = 'customer' then 'RCV-' else 'PAY-' end
          || case when length(v_n) >= s.receipt_pad then v_n else lpad(v_n, s.receipt_pad, '0') end;

  perform set_config('jr.due_internal', 'on', true);
  insert into public.due_payments (id, receipt_no, party_type, customer_id, supplier_id, party_name, amount, method,
                                   reference, note, pay_date, due_before, due_after, idempotency_key)
  values (v_row, v_no, v_type, case when v_type = 'customer' then v_id end, case when v_type = 'supplier' then v_id end,
          v_name, v_amt, v_method, v_ref, v_note, v_date, v_before, v_after, v_key);

  if v_type = 'customer' then
    insert into public.customer_ledger (customer_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (v_id, 'collection', -v_amt, v_date, 'due_payment', v_row, v_no || ' · ' || v_method);
  else
    insert into public.supplier_ledger (supplier_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (v_id, 'payment', -v_amt, v_date, 'due_payment', v_row, v_no || ' · ' || v_method);
  end if;
  perform set_config('jr.due_internal', 'off', true);

  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'due_payment.' || v_type, 'due_payments', v_row::text,
          jsonb_build_object('receipt_no', v_no, 'amount', v_amt, 'method', v_method, 'due_before', v_before, 'due_after', v_after));

  return jsonb_build_object('payment_id', v_row, 'receipt_no', v_no, 'amount', v_amt,
                            'due_before', v_before, 'due_after', v_after, 'duplicate', false);
end;
$$;

create or replace function public.void_due_payment(p_payment_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  pay      public.due_payments;
  v_reason text := btrim(coalesce(p_reason, ''));
  today    date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  if char_length(v_reason) < 3 then raise exception 'A reason is required (at least 3 letters)'; end if;
  if char_length(v_reason) > 200 then raise exception 'The reason is too long (200 letters at most)'; end if;
  select * into pay from public.due_payments where id = p_payment_id for update;
  if not found then raise exception 'Payment not found'; end if;
  if pay.status = 'voided' then raise exception 'This payment is already cancelled'; end if;

  perform set_config('jr.due_internal', 'on', true);
  if pay.party_type = 'customer' then
    perform 1 from public.customers where id = pay.customer_id for update;
    insert into public.customer_ledger (customer_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (pay.customer_id, 'adjustment', pay.amount, today, 'due_payment', pay.id, 'Cancelled ' || pay.receipt_no);
  else
    perform 1 from public.suppliers where id = pay.supplier_id for update;
    -- entry_type stays 'payment' (positive) so supplier_list.paid nets the cancelled payment out
    insert into public.supplier_ledger (supplier_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (pay.supplier_id, 'payment', pay.amount, today, 'due_payment', pay.id, 'Cancelled ' || pay.receipt_no);
  end if;
  update public.due_payments set status = 'voided', void_reason = v_reason, voided_at = now() where id = p_payment_id;
  perform set_config('jr.due_internal', 'off', true);

  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'due_payment.void', 'due_payments', p_payment_id::text,
          jsonb_build_object('receipt_no', pay.receipt_no, 'amount', pay.amount, 'reason', v_reason));
  return jsonb_build_object('payment_id', p_payment_id, 'receipt_no', pay.receipt_no, 'amount', pay.amount);
end;
$$;

revoke all on function public.post_due_payment(jsonb) from public, anon;
revoke all on function public.void_due_payment(uuid, text) from public, anon;
grant execute on function public.post_due_payment(jsonb) to authenticated;
grant execute on function public.void_due_payment(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 13j. CUSTOMER RETURNS (v1.13.0): post_return() is the ONLY way a return is
--      saved. One transaction: return number, return + lines, stock (sellable
--      goes back to sellable stock; damaged is recorded but NOT sellable),
--      customer due reduced and/or money refunded, audit. Duplicate-proof by
--      idempotency_key. You can never return more than sold minus already
--      returned. A saved return is never edited or deleted: void_return()
--      cancels it. Refund money itself is handled by the owner (shown in the app).
--      Value of a returned unit = what the customer really paid for it:
--      line_total * (sale.total / sum of line totals) * qty / sold_qty (so the
--      invoice discount is shared fairly), rounded to 0.01.
-- ---------------------------------------------------------------------
alter table public.settings add column if not exists return_next bigint not null default 1 check (return_next > 0);

alter table public.returns add column if not exists return_no       text;
alter table public.returns add column if not exists idempotency_key text;
alter table public.returns add column if not exists total           numeric(14,2) not null default 0 check (total >= 0);
alter table public.returns add column if not exists refund_method   text;
alter table public.returns add column if not exists note            text;
alter table public.returns add column if not exists void_reason     text;
alter table public.returns add column if not exists voided_at       timestamptz;
alter table public.returns drop constraint if exists returns_refund_method_chk;
alter table public.returns add constraint returns_refund_method_chk
  check (refund_method is null or refund_method in ('cash','bkash','nagad','card','bank','other'));
create unique index if not exists returns_no_uq   on public.returns (return_no) where return_no is not null;
create unique index if not exists returns_idem_uq on public.returns (idempotency_key) where idempotency_key is not null;
alter table public.return_items add column if not exists line_no    integer not null default 0;
alter table public.return_items add column if not exists line_value numeric(14,2) not null default 0 check (line_value >= 0);

create or replace function public.guard_return_rows()
returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('jr.return_internal', true), '') = 'on'
     or coalesce(current_setting('jr.allow_restore', true), '') = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  raise exception 'Returns cannot be changed or deleted directly. Use Cancel return.';
end;
$$;
drop trigger if exists trg_returns_guard on public.returns;
create trigger trg_returns_guard before update or delete on public.returns
  for each row execute function public.guard_return_rows();
drop trigger if exists trg_return_items_guard on public.return_items;
create trigger trg_return_items_guard before update or delete on public.return_items
  for each row execute function public.guard_return_rows();

-- every sold line with how much was already returned / can still be returned
create or replace view public.sale_item_returns with (security_invoker = true) as
select si.id, si.sale_id, si.line_no, si.product_id, si.product_name, si.qty, si.unit_price, si.discount, si.line_total,
       coalesce(r.returned, 0)::numeric(12,3)             as returned,
       (si.qty - coalesce(r.returned, 0))::numeric(12,3) as returnable
from public.sale_items si
left join (select ri.sale_item_id, sum(ri.qty) as returned
           from public.return_items ri join public.returns rt on rt.id = ri.return_id
           where rt.status = 'completed' group by ri.sale_item_id) r on r.sale_item_id = si.id;

-- Payload: { idempotency_key, sale_id, return_date|null, reason, note, due_adjustment, refund_method,
--            items:[{sale_item_id, qty, condition}] }
create or replace function public.post_return(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s          public.settings%rowtype;
  today      date := (now() at time zone 'Asia/Dhaka')::date;
  v_key      text := nullif(btrim(coalesce(p->>'idempotency_key', '')), '');
  v_old      public.returns;
  v_sale_id  uuid := nullif(p->>'sale_id', '')::uuid;
  sale       public.sales;
  v_date     date := coalesce(nullif(p->>'return_date', '')::date, (now() at time zone 'Asia/Dhaka')::date);
  v_reason   text := btrim(coalesce(p->>'reason', ''));
  it         record;
  si         public.sale_items;
  v_prior    numeric;
  v_items_net numeric;
  v_ratio    numeric;
  v_total    numeric;
  v_adj      numeric := coalesce(nullif(p->>'due_adjustment', '')::numeric, 0);
  v_refund   numeric;
  v_method   text := nullif(p->>'refund_method', '');
  v_cust_due numeric;
  v_n        text;
  v_no       text;
  v_id       uuid := gen_random_uuid();
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  if v_sale_id is null then raise exception 'Choose the invoice to return from'; end if;
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') = 0 then raise exception 'Choose at least one item to return'; end if;
  if jsonb_array_length(p->'items') > 100 then raise exception 'Too many lines (100 at most)'; end if;
  if char_length(v_reason) < 3 then raise exception 'A reason is required (at least 3 letters)'; end if;
  if char_length(v_reason) > 200 then raise exception 'The reason is too long (200 letters at most)'; end if;
  if v_date > today then raise exception 'The return date cannot be in the future'; end if;

  if v_key is not null then
    perform pg_advisory_xact_lock(hashtext('post_return:' || v_key));
    select * into v_old from public.returns where idempotency_key = v_key;
    if found then
      return jsonb_build_object('return_id', v_old.id, 'return_no', v_old.return_no, 'total', v_old.total,
                                'due_adjustment', v_old.due_adjustment, 'refund', v_old.refund_amount, 'duplicate', true);
    end if;
  end if;

  select * into sale from public.sales where id = v_sale_id for update;
  if not found then raise exception 'Invoice not found'; end if;
  if sale.status <> 'completed' then raise exception 'This sale is cancelled, nothing can be returned from it'; end if;

  -- never more than sold minus already returned (same line twice in one request is added up)
  for it in select x.sale_item_id, sum(x.qty) as qty
            from jsonb_to_recordset(p->'items') as x(sale_item_id uuid, qty numeric, condition text)
            group by x.sale_item_id
  loop
    select * into si from public.sale_items where id = it.sale_item_id and sale_id = sale.id;
    if not found then raise exception 'An item does not belong to this invoice'; end if;
    if it.qty is null or it.qty <= 0 or it.qty <> trunc(it.qty) then raise exception 'Quantity must be a whole number above zero'; end if;
    select coalesce(sum(ri.qty), 0) into v_prior
      from public.return_items ri join public.returns rt on rt.id = ri.return_id
     where ri.sale_item_id = si.id and rt.status = 'completed';
    if it.qty > si.qty - v_prior then
      raise exception 'Cannot return % of %: only % can still be returned', it.qty, si.product_name, si.qty - v_prior;
    end if;
  end loop;
  if exists (select 1 from jsonb_to_recordset(p->'items') as x(sale_item_id uuid, qty numeric, condition text)
             where coalesce(x.condition, 'sellable') not in ('sellable','damaged')) then
    raise exception 'The condition must be sellable or damaged';
  end if;

  select coalesce(sum(line_total), 0) into v_items_net from public.sale_items where sale_id = sale.id;
  if v_items_net <= 0 then raise exception 'This invoice has no returnable value'; end if;
  v_ratio := sale.total / v_items_net;

  select coalesce(sum(round(si2.line_total * v_ratio * x.qty / si2.qty, 2)), 0) into v_total
  from jsonb_to_recordset(p->'items') as x(sale_item_id uuid, qty numeric, condition text)
  join public.sale_items si2 on si2.id = x.sale_item_id;
  if v_total <= 0 then raise exception 'The return value is zero'; end if;

  -- settlement: part reduces the customer's due, the rest is refunded
  if v_adj < 0 or v_adj > v_total then raise exception 'The due reduction must be between 0 and the return value (%)', v_total; end if;
  if v_adj > 0 then
    if sale.customer_id is null then raise exception 'Only a sale to a customer can reduce a due'; end if;
    perform 1 from public.customers where id = sale.customer_id for update;
    select coalesce(sum(amount), 0) into v_cust_due from public.customer_ledger where customer_id = sale.customer_id;
    if v_adj > v_cust_due then raise exception 'The due reduction is more than the customer''s current due (%)', v_cust_due; end if;
  end if;
  v_refund := v_total - v_adj;
  if v_refund > 0 then
    if v_method is null then v_method := 'cash'; end if;
    if v_method not in ('cash','bkash','nagad','card','bank','other') then raise exception 'Invalid refund method'; end if;
  else
    v_method := null;
  end if;

  update public.settings set return_next = return_next + 1 where id = 1 returning * into s;
  v_n := (s.return_next - 1)::text;
  v_no := 'RET-' || case when length(v_n) >= 4 then v_n else lpad(v_n, 4, '0') end;

  insert into public.returns (id, sale_id, customer_id, return_date, refund_amount, due_adjustment, reason, status,
                              return_no, idempotency_key, total, refund_method, note)
  values (v_id, sale.id, sale.customer_id, v_date, v_refund, v_adj, v_reason, 'completed',
          v_no, v_key, v_total, v_method, nullif(btrim(coalesce(p->>'note', '')), ''));

  insert into public.return_items (return_id, sale_item_id, product_id, product_name, qty, unit_price, unit_cost, condition, line_no, line_value)
  select v_id, si2.id, si2.product_id, si2.product_name, x.qty, si2.unit_price, si2.unit_cost, coalesce(x.condition, 'sellable'), e.n::integer,
         round(si2.line_total * v_ratio * x.qty / si2.qty, 2)
  from jsonb_array_elements(p->'items') with ordinality as e(item, n)
  cross join lateral jsonb_to_record(e.item) as x(sale_item_id uuid, qty numeric, condition text)
  join public.sale_items si2 on si2.id = x.sale_item_id;

  -- every returned unit comes back in; a damaged one is taken out again at once, so it never becomes sellable
  insert into public.stock_movements (product_id, movement_type, qty_change, unit_cost, ref_type, ref_id, note, created_by)
  select product_id, 'return_in', qty, unit_cost, 'return', v_id, 'Return ' || v_no, auth.uid()
  from public.return_items where return_id = v_id and product_id is not null;
  insert into public.stock_movements (product_id, movement_type, qty_change, unit_cost, ref_type, ref_id, note, created_by)
  select product_id, 'damage', -qty, unit_cost, 'return', v_id, 'Damaged return ' || v_no, auth.uid()
  from public.return_items where return_id = v_id and product_id is not null and condition = 'damaged';

  if v_adj > 0 then
    insert into public.customer_ledger (customer_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (sale.customer_id, 'return', -v_adj, v_date, 'return', v_id, v_no);
  end if;

  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'return.create', 'returns', v_id::text,
          jsonb_build_object('return_no', v_no, 'invoice_no', sale.invoice_no, 'total', v_total, 'due_adjustment', v_adj, 'refund', v_refund));

  return jsonb_build_object('return_id', v_id, 'return_no', v_no, 'total', v_total, 'due_adjustment', v_adj,
                            'refund', v_refund, 'refund_method', v_method, 'duplicate', false);
end;
$$;

create or replace function public.void_return(p_return_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  rt       public.returns;
  v_reason text := btrim(coalesce(p_reason, ''));
  r        record;
  v_stock  numeric;
  v_name   text;
  v_lines  integer := 0;
  today    date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  if char_length(v_reason) < 3 then raise exception 'A reason is required (at least 3 letters)'; end if;
  if char_length(v_reason) > 200 then raise exception 'The reason is too long (200 letters at most)'; end if;
  select * into rt from public.returns where id = p_return_id for update;
  if not found then raise exception 'Return not found'; end if;
  if rt.status = 'voided' then raise exception 'This return is already cancelled'; end if;

  perform 1 from public.products
   where id in (select product_id from public.return_items where return_id = p_return_id and product_id is not null)
   order by id for update;

  -- sellable goods that came back must still be in stock to be taken out again
  for r in select product_id, sum(qty) as q from public.return_items
           where return_id = p_return_id and product_id is not null and condition = 'sellable' group by product_id
  loop
    select coalesce(sum(qty_change), 0) into v_stock from public.stock_movements where product_id = r.product_id;
    if v_stock < r.q then
      select name into v_name from public.products where id = r.product_id;
      raise exception 'Cannot cancel: % has only % in stock but this return added % (some were sold again)', v_name, v_stock, r.q;
    end if;
  end loop;

  perform set_config('jr.return_internal', 'on', true);

  insert into public.stock_movements (product_id, movement_type, qty_change, unit_cost, ref_type, ref_id, note, created_by)
  select product_id, 'adjustment_out', -qty, unit_cost, 'return', p_return_id, 'Cancelled ' || rt.return_no, auth.uid()
  from public.return_items where return_id = p_return_id and product_id is not null and condition = 'sellable';
  get diagnostics v_lines = row_count;

  if rt.customer_id is not null and rt.due_adjustment > 0 then
    insert into public.customer_ledger (customer_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (rt.customer_id, 'adjustment', rt.due_adjustment, today, 'return', p_return_id, 'Cancelled ' || rt.return_no);
  end if;

  update public.returns set status = 'voided', void_reason = v_reason, voided_at = now() where id = p_return_id;

  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'return.void', 'returns', p_return_id::text,
          jsonb_build_object('return_no', rt.return_no, 'reason', v_reason, 'due_restored', rt.due_adjustment, 'refund_to_take_back', rt.refund_amount));

  perform set_config('jr.return_internal', 'off', true);
  return jsonb_build_object('return_id', p_return_id, 'return_no', rt.return_no, 'stock_lines_removed', v_lines,
                            'due_restored', rt.due_adjustment, 'refund_to_take_back', rt.refund_amount);
end;
$$;

-- one row per return for the Returns list
create or replace view public.return_list with (security_invoker = true) as
select r.id, r.return_no, r.sale_id, s.invoice_no, r.customer_id,
       coalesce(c.name, s.customer_name, 'Walk-in Customer') as customer_name,
       r.return_date, r.created_at, r.total, r.due_adjustment, r.refund_amount, r.refund_method,
       r.reason, r.note, r.status, r.void_reason,
       (select string_agg(ri.product_name || ' × ' || trim_scale(ri.qty)::text, ', ' order by ri.line_no)
          from public.return_items ri where ri.return_id = r.id) as items_text,
       coalesce((select bool_or(ri.condition = 'damaged') from public.return_items ri where ri.return_id = r.id), false) as has_damaged
from public.returns r
left join public.sales s on s.id = r.sale_id
left join public.customers c on c.id = r.customer_id;

-- ---------------------------------------------------------------------
-- 13z. ONLINE SHOP (v1.18.0): which products are shown online, photos, sizes
-- ---------------------------------------------------------------------
create table if not exists public.online_products (
  id              uuid primary key default gen_random_uuid(),
  product_id      uuid not null unique references public.products (id) on delete cascade,
  is_online       boolean not null default false,
  online_category text check (online_category is null or char_length(btrim(online_category)) between 1 and 60),
  size_type       text not null default 'none' check (size_type in ('none','shirt','pant')),
  sizes           text[] not null default '{}',
  photos          text[] not null default '{}',   -- file paths in the "product-photos" bucket; the first one is the main photo
  description     text check (description is null or char_length(description) <= 2000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint online_sizes_match check (
       (size_type = 'none'  and cardinality(sizes) = 0)
    or (size_type = 'shirt' and sizes <@ array['M','L','XL'])
    or (size_type = 'pant'  and sizes <@ array['28','30','32','34','36','38','40'])),
  constraint online_photo_limit check (cardinality(photos) <= 8),
  constraint online_ready check (not is_online or (cardinality(photos) > 0 and (size_type = 'none' or cardinality(sizes) > 0)))
);
drop trigger if exists trg_online_products_updated on public.online_products;
create trigger trg_online_products_updated before update on public.online_products
  for each row execute function public.set_updated_at();

-- Product photos: anyone may VIEW a photo by its address (the shop needs that); only the owner may add or delete.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'No Supabase storage here: photo bucket skipped';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('product-photos', 'product-photos', true, 2097152, array['image/jpeg'])
  on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
  drop policy if exists product_photos_owner on storage.objects;
  create policy product_photos_owner on storage.objects for all to authenticated
    using (bucket_id = 'product-photos' and public.is_owner())
    with check (bucket_id = 'product-photos' and public.is_owner());
end $$;

-- ---------------------------------------------------------------------
-- 13zz. ONLINE SHOP (v1.19.0): shop settings + the safe public functions
-- ---------------------------------------------------------------------
create table if not exists public.online_shop (
  id            smallint primary key default 1 check (id = 1),
  is_open       boolean not null default false,
  shop_name     text check (shop_name is null or char_length(shop_name) <= 60),
  logo          text,          -- file paths in the "product-photos" bucket
  banner        text,
  phone         text check (phone is null or phone ~ '^\+?[0-9 -]{6,20}$'),
  whatsapp      text check (whatsapp is null or whatsapp ~ '^\+?[0-9 -]{6,20}$'),
  address       text check (address is null or char_length(address) <= 300),
  facebook      text check (facebook is null or (facebook ~ '^https://[^ ]+$' and char_length(facebook) <= 200)),
  return_policy text check (return_policy is null or char_length(return_policy) <= 1500),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
drop trigger if exists trg_online_shop_updated on public.online_shop;
create trigger trg_online_shop_updated before update on public.online_shop
  for each row execute function public.set_updated_at();

-- The ONLY way a customer (not signed in) reads anything. These functions return a fixed list of safe fields:
-- never cost code, purchase cost, stock quantity, sales or customers.
create or replace function public._shop_visible()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_open from public.online_shop where id = 1), false) or public.is_owner();
$$;

create or replace function public._shop_items()
returns table (id uuid, name text, price numeric, category text, photos text[], size_type text, sizes text[],
               description text, in_stock boolean, added timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.selling_price, coalesce(o.online_category, c.name), o.photos, o.size_type, o.sizes,
         o.description,
         coalesce((select sum(m.qty_change) from public.stock_movements m where m.product_id = p.id), 0) > 0,
         o.created_at
  from public.online_products o
  join public.products p on p.id = o.product_id and p.status = 'active'
  left join public.categories c on c.id = p.category_id
  where o.is_online and public._shop_visible();
$$;

create or replace function public.shop_info()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.online_shop; v_name text; v_phone text; v_address text;
begin
  select * into s from public.online_shop where id = 1;
  select shop_name, phone, address into v_name, v_phone, v_address from public.settings where id = 1;
  v_name := coalesce(nullif(btrim(s.shop_name), ''), v_name);
  if not public._shop_visible() then
    return jsonb_build_object('open', false, 'visible', false, 'name', v_name, 'logo', s.logo);
  end if;
  return jsonb_build_object(
    'open', coalesce(s.is_open, false), 'visible', true,
    'name', v_name, 'logo', s.logo, 'banner', s.banner,
    'phone', coalesce(nullif(btrim(s.phone), ''), v_phone),
    'whatsapp', s.whatsapp,
    'address', coalesce(nullif(btrim(s.address), ''), v_address),
    'facebook', s.facebook, 'return_policy', s.return_policy,
    'categories', coalesce((select jsonb_agg(x.category order by x.category)
        from (select distinct i.category from public._shop_items() i where i.category is not null) x), '[]'::jsonb));
end;
$$;

create or replace function public.shop_products(
  p_search text default null, p_category text default null, p_offset int default 0, p_limit int default 24)
returns jsonb language sql stable security definer set search_path = public as $$
  with f as (
    select * from public._shop_items() i
    where (p_category is null or i.category = p_category)
      and (nullif(btrim(p_search), '') is null
           or strpos(lower(i.name), lower(btrim(left(p_search, 60)))) > 0
           or strpos(lower(coalesce(i.category, '')), lower(btrim(left(p_search, 60)))) > 0)
  ), page as (
    select * from f order by in_stock desc, added desc, id
    offset greatest(coalesce(p_offset, 0), 0) limit least(greatest(coalesce(p_limit, 24), 1), 48)
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'price', price,
               'category', category, 'photo', photos[1], 'in_stock', in_stock)
               order by in_stock desc, added desc, id) from page), '[]'::jsonb));
$$;

create or replace function public.shop_product(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'name', name, 'price', price, 'category', category, 'photos', to_jsonb(photos),
           'size_type', size_type, 'sizes', to_jsonb(sizes), 'description', description, 'in_stock', in_stock)
  from public._shop_items() where id = p_id;
$$;

revoke all on function public._shop_visible()                    from public, anon, authenticated;
revoke all on function public._shop_items()                      from public, anon, authenticated;
revoke all on function public.shop_info()                        from public;
revoke all on function public.shop_products(text, text, int, int) from public;
revoke all on function public.shop_product(uuid)                 from public;
grant execute on function public.shop_info()                        to anon, authenticated;
grant execute on function public.shop_products(text, text, int, int) to anon, authenticated;
grant execute on function public.shop_product(uuid)                 to anon, authenticated;

-- ---------------------------------------------------------------------
-- 13zzz. ONLINE ORDERS (v1.20.0): delivery charge, orders, place_order()
-- ---------------------------------------------------------------------
alter table public.online_shop add column if not exists delivery_inside  numeric(10,2) check (delivery_inside  between 0 and 10000);  -- Dhaka district
alter table public.online_shop add column if not exists delivery_outside numeric(10,2) check (delivery_outside between 0 and 10000);

create table if not exists public.online_orders (
  id              uuid primary key default gen_random_uuid(),
  order_no        bigint not null,        -- given by place_order() under a lock
  request_id      uuid not null unique,   -- the same "Order" tap sent twice makes one order
  status          text not null default 'pending'
                  check (status in ('pending','confirmed','processing','shipping','delivered','cancelled','returned')),
  customer_name   text not null,
  mobile          text not null,
  district        text not null,
  address         text not null,
  note            text,
  subtotal        numeric(14,2) not null check (subtotal >= 0),
  delivery_charge numeric(14,2) not null check (delivery_charge >= 0),
  total           numeric(14,2) not null check (total >= 0),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists online_orders_new on public.online_orders (created_at desc);
create index if not exists online_orders_no on public.online_orders (order_no);
create index if not exists online_orders_mobile on public.online_orders (mobile, created_at);
drop trigger if exists trg_online_orders_updated on public.online_orders;
create trigger trg_online_orders_updated before update on public.online_orders
  for each row execute function public.set_updated_at();

-- Name, photo and price are copied at order time, so later product changes do not change old orders.
create table if not exists public.online_order_items (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.online_orders (id) on delete cascade,
  product_id   uuid references public.products (id) on delete set null,
  product_name text not null,
  product_code text not null,
  size         text,
  photo        text not null,
  qty          integer not null check (qty between 1 and 10),
  price        numeric(14,2) not null check (price >= 0),
  line_total   numeric(14,2) not null check (line_total >= 0),
  created_at   timestamptz not null default now()
);
create index if not exists online_order_items_order on public.online_order_items (order_id);
create index if not exists online_order_items_photo on public.online_order_items (photo);

create or replace function public.shop_info()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.online_shop; v_name text; v_phone text; v_address text;
begin
  select * into s from public.online_shop where id = 1;
  select shop_name, phone, address into v_name, v_phone, v_address from public.settings where id = 1;
  v_name := coalesce(nullif(btrim(s.shop_name), ''), v_name);
  if not public._shop_visible() then
    return jsonb_build_object('open', false, 'visible', false, 'name', v_name, 'logo', s.logo);
  end if;
  return jsonb_build_object(
    'open', coalesce(s.is_open, false), 'visible', true,
    'name', v_name, 'logo', s.logo, 'banner', s.banner,
    'phone', coalesce(nullif(btrim(s.phone), ''), v_phone),
    'whatsapp', s.whatsapp,
    'address', coalesce(nullif(btrim(s.address), ''), v_address),
    'facebook', s.facebook, 'return_policy', s.return_policy,
    'delivery_inside', s.delivery_inside, 'delivery_outside', s.delivery_outside,
    'categories', coalesce((select jsonb_agg(x.category order by x.category)
        from (select distinct i.category from public._shop_items() i where i.category is not null) x), '[]'::jsonb));
end;
$$;

-- A customer places an order. Everything is checked here again; price and delivery charge come from the database.
create or replace function public.place_order(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_req uuid; v_name text; v_mobile text; v_district text; v_address text; v_note text;
  v_item jsonb; v_pid uuid; v_qty int; v_size text; v_photo text; r record; o public.online_orders;
  v_sub numeric(14,2) := 0; v_charge numeric(14,2); v_id uuid := gen_random_uuid(); v_no bigint;
  v_lines jsonb := '[]'::jsonb;
begin
  if not public._shop_visible() then raise exception 'দোকান এখন বন্ধ আছে।'; end if;
  if p is null or jsonb_typeof(p) <> 'object' or coalesce(p->>'request_id', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    raise exception 'অর্ডারটি পাঠানো যায়নি। পেজটি আবার খুলুন।';
  end if;
  v_req := (p->>'request_id')::uuid;
  v_name := btrim(regexp_replace(coalesce(p->>'name', ''), '\s+', ' ', 'g'));
  v_mobile := coalesce(p->>'mobile', '');
  v_district := coalesce(p->>'district', '');
  v_address := btrim(coalesce(p->>'address', ''));
  v_note := nullif(btrim(coalesce(p->>'note', '')), '');
  if char_length(v_name) not between 2 and 80 then raise exception 'আপনার নাম লিখুন।'; end if;
  if v_mobile !~ '^01[3-9][0-9]{8}$' then raise exception 'সঠিক মোবাইল নম্বর লিখুন (১১ সংখ্যা)।'; end if;
  if not v_district = any (array['ঢাকা','ফরিদপুর','গাজীপুর','গোপালগঞ্জ','কিশোরগঞ্জ','মাদারীপুর','মানিকগঞ্জ','মুন্সিগঞ্জ','নারায়ণগঞ্জ','নরসিংদী','রাজবাড়ী','শরীয়তপুর','টাঙ্গাইল','বান্দরবান','ব্রাহ্মণবাড়িয়া','চাঁদপুর','চট্টগ্রাম','কুমিল্লা','কক্সবাজার','ফেনী','খাগড়াছড়ি','লক্ষ্মীপুর','নোয়াখালী','রাঙ্গামাটি','বগুড়া','জয়পুরহাট','নওগাঁ','নাটোর','চাঁপাইনবাবগঞ্জ','পাবনা','রাজশাহী','সিরাজগঞ্জ','বাগেরহাট','চুয়াডাঙ্গা','যশোর','ঝিনাইদহ','খুলনা','কুষ্টিয়া','মাগুরা','মেহেরপুর','নড়াইল','সাতক্ষীরা','বরগুনা','বরিশাল','ভোলা','ঝালকাঠি','পটুয়াখালী','পিরোজপুর','হবিগঞ্জ','মৌলভীবাজার','সুনামগঞ্জ','সিলেট','দিনাজপুর','গাইবান্ধা','কুড়িগ্রাম','লালমনিরহাট','নীলফামারী','পঞ্চগড়','রংপুর','ঠাকুরগাঁও','জামালপুর','ময়মনসিংহ','নেত্রকোণা','শেরপুর']) then raise exception 'জেলা বেছে নিন।'; end if;
  if char_length(v_address) not between 8 and 300 then raise exception 'পুরো ঠিকানা লিখুন।'; end if;
  if char_length(coalesce(v_note, '')) > 300 then raise exception 'মন্তব্য ছোট করে লিখুন।'; end if;
  if coalesce(jsonb_typeof(p->'items'), '') <> 'array' or jsonb_array_length(p->'items') not between 1 and 20 then
    raise exception 'কার্টে ১ থেকে ২০টি পণ্য রাখা যাবে।';
  end if;

  perform pg_advisory_xact_lock(hashtext('jr.online_order'));   -- one order at a time: safe numbers and limits

  select * into o from public.online_orders where request_id = v_req;
  if found then
    if o.mobile <> v_mobile then raise exception 'অর্ডারটি পাঠানো যায়নি। পেজটি আবার খুলুন।'; end if;
    return jsonb_build_object('order_no', o.order_no, 'total', o.total);
  end if;
  -- against flooding with fake orders
  if (select count(*) from public.online_orders where mobile = v_mobile and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'এই নম্বর থেকে আজ অনেকগুলো অর্ডার হয়েছে। দোকানে ফোন করুন।';
  end if;
  if (select count(*) from public.online_orders where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'এখন অর্ডার নেওয়া যাচ্ছে না। কিছুক্ষণ পরে চেষ্টা করুন বা দোকানে ফোন করুন।';
  end if;

  select case when v_district = 'ঢাকা' then delivery_inside else delivery_outside end into v_charge
    from public.online_shop where id = 1;
  if v_charge is null then raise exception 'অনলাইন অর্ডার এখনো চালু হয়নি। দোকানে ফোন করুন।'; end if;

  for v_item in select * from jsonb_array_elements(p->'items') loop
    if coalesce(v_item->>'product_id', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
       or coalesce(v_item->>'qty', '') !~ '^([1-9]|10)$' then
      raise exception 'কার্টের তথ্য ঠিক নেই। পণ্যটি বাদ দিয়ে আবার যোগ করুন।';
    end if;
    v_pid := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'qty')::int;
    v_size := nullif(v_item->>'size', '');
    v_photo := v_item->>'photo';
    select i.name, i.price, i.size_type, i.sizes, i.photos, i.in_stock, pr.product_code into r
      from public._shop_items() i join public.products pr on pr.id = i.id where i.id = v_pid;
    if not found then raise exception 'কার্টের একটি পণ্য এখন আর পাওয়া যাচ্ছে না।'; end if;
    if not r.in_stock then raise exception '"%" এর স্টক শেষ।', r.name; end if;
    if (r.size_type = 'none' and v_size is not null) or (r.size_type <> 'none' and (v_size is null or not v_size = any (r.sizes))) then
      raise exception '"%" এর সাইজ আবার বেছে নিন।', r.name;
    end if;
    if v_photo is null or not v_photo = any (r.photos) then v_photo := r.photos[1]; end if;
    v_sub := v_sub + r.price * v_qty;
    v_lines := v_lines || jsonb_build_object('product_id', v_pid, 'product_name', r.name, 'product_code', r.product_code,
      'size', v_size, 'photo', v_photo, 'qty', v_qty, 'price', r.price, 'line_total', r.price * v_qty);
  end loop;

  -- the customer must have seen the same total
  if coalesce(p->>'expected_total', '') !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' or (p->>'expected_total')::numeric <> v_sub + v_charge then
    raise exception 'দাম বা ডেলিভারি চার্জ বদলেছে। নতুন হিসাব দেখে আবার অর্ডার করুন।';
  end if;

  select coalesce(max(order_no), 1000) + 1 into v_no from public.online_orders;
  insert into public.online_orders (id, order_no, request_id, customer_name, mobile, district, address, note, subtotal, delivery_charge, total)
  values (v_id, v_no, v_req, v_name, v_mobile, v_district, v_address, v_note, v_sub, v_charge, v_sub + v_charge);
  insert into public.online_order_items (order_id, product_id, product_name, product_code, size, photo, qty, price, line_total)
  select v_id, x.product_id, x.product_name, x.product_code, x.size, x.photo, x.qty, x.price, x.line_total
  from jsonb_to_recordset(v_lines) as x(product_id uuid, product_name text, product_code text, size text, photo text,
                                        qty int, price numeric, line_total numeric);
  return jsonb_build_object('order_no', v_no, 'total', v_sub + v_charge);
end;
$$;
revoke all on function public.place_order(jsonb) from public;
grant execute on function public.place_order(jsonb) to anon, authenticated;

-- A photo that is part of an order cannot be deleted (the order list must keep showing it).
do $$
begin
  if to_regclass('storage.objects') is null then return; end if;
  drop policy if exists product_photos_keep_ordered on storage.objects;
  create policy product_photos_keep_ordered on storage.objects as restrictive for delete to authenticated
    using (bucket_id <> 'product-photos'
           or not exists (select 1 from public.online_order_items i where i.photo = storage.objects.name));
end $$;

-- ---------------------------------------------------------------------
-- 14. ROW-LEVEL SECURITY: only the owner can touch anything
-- ---------------------------------------------------------------------
alter table public.shop_owner enable row level security;
drop policy if exists own_row on public.shop_owner;
create policy own_row on public.shop_owner for select to authenticated
  using (user_id = auth.uid());

alter table public.app_meta enable row level security;
drop policy if exists owner_read on public.app_meta;
create policy owner_read on public.app_meta for select to authenticated
  using (public.is_owner());

do $$
declare t text;
begin
  foreach t in array array[
    'settings','categories','products','product_barcode_history',
    'stock_movements','customers','customer_ledger','suppliers',
    'supplier_ledger','sales','sale_items','sale_payments','purchases',
    'purchase_items','purchase_payments','returns','return_items',
    'expense_categories','expenses','audit_logs','backup_jobs','import_records','reminder_log','due_payments','online_products','online_shop','online_orders','online_order_items'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format(
      'create policy owner_all on public.%I for all to authenticated
         using (public.is_owner()) with check (public.is_owner())', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 15. PERMISSIONS: the public (anon) key can do almost nothing
-- ---------------------------------------------------------------------
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

revoke all on function public.is_owner()                 from public, anon;
revoke all on function public.claim_ownership()          from public, anon;
revoke all on function public.decode_cost_code(text)     from public, anon;
revoke all on function public.get_setup_status()         from public, anon;
revoke all on function public.create_product(
  text, text, numeric, uuid, numeric, numeric, text, text, text) from public, anon;

grant execute on function public.is_owner()              to authenticated;
grant execute on function public.claim_ownership()       to authenticated;
grant execute on function public.decode_cost_code(text)  to authenticated;
grant execute on function public.create_product(
  text, text, numeric, uuid, numeric, numeric, text, text, text) to authenticated;
revoke all on function public.update_product(
  uuid, text, text, numeric, uuid, numeric, text, text, text) from public, anon;
grant execute on function public.update_product(
  uuid, text, text, numeric, uuid, numeric, text, text, text) to authenticated;
revoke all on function public.delete_category(uuid, uuid) from public, anon;
grant execute on function public.delete_category(uuid, uuid) to authenticated;
revoke all on function public.dhaka_stamp(date) from public, anon;
revoke all on function public._post_stock(uuid, text, numeric, text, text, date) from public, anon, authenticated;
revoke all on function public.stock_in(uuid, numeric, text, text, date) from public, anon;
revoke all on function public.adjust_stock(uuid, numeric, text, text, date) from public, anon;
revoke all on function public.damage_stock(uuid, numeric, text, text, date) from public, anon;
grant execute on function public.stock_in(uuid, numeric, text, text, date) to authenticated;
grant execute on function public.adjust_stock(uuid, numeric, text, text, date) to authenticated;
grant execute on function public.damage_stock(uuid, numeric, text, text, date) to authenticated;
revoke all on function public.post_sale(jsonb) from public, anon;
grant execute on function public.post_sale(jsonb) to authenticated;
revoke all on function public.void_sale(uuid, text) from public, anon;
grant execute on function public.void_sale(uuid, text) to authenticated;
revoke all on function public.create_customer(text, text, text, text, numeric) from public, anon;
grant execute on function public.create_customer(text, text, text, text, numeric) to authenticated;
revoke all on function public.create_supplier(text, text, text, text, numeric) from public, anon;
grant execute on function public.create_supplier(text, text, text, text, numeric) to authenticated;
revoke all on function public.encode_cost_code(numeric) from public, anon, authenticated;
revoke all on function public.post_purchase(jsonb) from public, anon;
revoke all on function public.void_purchase(uuid, text) from public, anon;
grant execute on function public.post_purchase(jsonb) to authenticated;
grant execute on function public.void_purchase(uuid, text) to authenticated;
revoke all on function public.post_return(jsonb) from public, anon;
revoke all on function public.void_return(uuid, text) from public, anon;
grant execute on function public.post_return(jsonb) to authenticated;
grant execute on function public.void_return(uuid, text) to authenticated;
-- The Setup screen needs this one before anyone is logged in:
grant execute on function public.get_setup_status()      to anon, authenticated;

-- =====================================================================
-- DONE. Next: open the app, enter this project's URL + Publishable key,
-- sign up, and the first account becomes the shop owner.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 17. LEGACY IMPORT (v1.15.0): import_legacy(p jsonb)
--     One transaction: products (+ opening stock + stock moves), customers
--     (+ opening due as a LEDGER entry, never a sale). Importing the same
--     old backup twice does not duplicate (import_records).
--     Input p: { next_code, products:[{legacy_id,product_code,name,category,
--       barcode,cost_code,purchase_cost,selling_price,low_stock,opening_stock,
--       moves:[{qty,note}]}], customers:[{legacy_id,name,mobile,address,note,due}] }
-- ---------------------------------------------------------------------
create or replace function public.import_legacy(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r jsonb; mv jsonb; v_id uuid; v_cat uuid; v_key text; v_q numeric; v_cost numeric;
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
  n_prod int := 0; n_prod_skip int := 0; n_cust int := 0; n_cust_skip int := 0;
  n_move int := 0; n_due int := 0; due_total numeric := 0; stock_total numeric := 0;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Nothing to import'; end if;

  for r in select * from jsonb_array_elements(coalesce(p->'products', '[]'::jsonb)) loop
    v_key := 'product:' || (r->>'legacy_id');
    if exists (select 1 from public.import_records where source = 'legacy-v3.2' and source_key = v_key) then
      n_prod_skip := n_prod_skip + 1; continue;
    end if;
    v_cat := null;
    if nullif(btrim(coalesce(r->>'category', '')), '') is not null then
      select id into v_cat from public.categories where lower(name) = lower(btrim(r->>'category'));
      if v_cat is null then
        insert into public.categories (name) values (btrim(r->>'category')) returning id into v_cat;
      end if;
    end if;
    v_cost := coalesce((r->>'purchase_cost')::numeric, 0);
    v_id := null;
    insert into public.products (product_code, name, category_id, barcode, cost_code, purchase_cost,
                                 selling_price, low_stock_alert, legacy_id)
    values (btrim(r->>'product_code'), btrim(r->>'name'), v_cat, btrim(r->>'barcode'),
            coalesce(r->>'cost_code', ''), v_cost, coalesce((r->>'selling_price')::numeric, 0),
            coalesce((r->>'low_stock')::numeric, 0), r->>'legacy_id')
    on conflict do nothing
    returning id into v_id;
    if v_id is null then n_prod_skip := n_prod_skip + 1; continue; end if;

    insert into public.import_records (source, source_key, target, target_id)
    values ('legacy-v3.2', v_key, 'products', v_id);
    n_prod := n_prod + 1;

    v_q := coalesce((r->>'opening_stock')::numeric, 0);
    if v_q <> 0 then
      insert into public.stock_movements (product_id, movement_type, qty_change, unit_cost, ref_type, ref_id, note)
      values (v_id, 'opening', v_q, v_cost, 'product', v_id, 'Imported from old app');
      stock_total := stock_total + v_q; n_move := n_move + 1;
    end if;
    for mv in select * from jsonb_array_elements(coalesce(r->'moves', '[]'::jsonb)) loop
      v_q := coalesce((mv->>'qty')::numeric, 0);
      if v_q <> 0 then
        insert into public.stock_movements (product_id, movement_type, qty_change, unit_cost, ref_type, ref_id, note)
        values (v_id, case when v_q > 0 then 'adjustment_in' else 'adjustment_out' end, v_q, v_cost,
                'product', v_id, coalesce(nullif(mv->>'note', ''), 'Imported stock move from old app'));
        stock_total := stock_total + v_q; n_move := n_move + 1;
      end if;
    end loop;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p->'customers', '[]'::jsonb)) loop
    v_key := 'customer:' || (r->>'legacy_id');
    if exists (select 1 from public.import_records where source = 'legacy-v3.2' and source_key = v_key) then
      n_cust_skip := n_cust_skip + 1; continue;
    end if;
    v_id := null;
    insert into public.customers (name, mobile, address, note, legacy_id)
    values (btrim(r->>'name'), nullif(r->>'mobile', ''), nullif(r->>'address', ''),
            nullif(r->>'note', ''), r->>'legacy_id')
    on conflict do nothing
    returning id into v_id;
    if v_id is null then n_cust_skip := n_cust_skip + 1; continue; end if;

    insert into public.import_records (source, source_key, target, target_id)
    values ('legacy-v3.2', v_key, 'customers', v_id);
    n_cust := n_cust + 1;

    v_q := coalesce((r->>'due')::numeric, 0);
    if v_q > 0 then
      insert into public.customer_ledger (customer_id, entry_type, amount, entry_date, ref_type, ref_id, note)
      values (v_id, 'opening', v_q, v_today, 'customer', v_id, 'Opening due from old app');
      n_due := n_due + 1; due_total := due_total + v_q;
    end if;
  end loop;

  if nullif(p->>'next_code', '') is not null then
    update public.settings set product_code_next = greatest(product_code_next, (p->>'next_code')::bigint) where id = 1;
  end if;

  r := jsonb_build_object('products_added', n_prod, 'products_skipped', n_prod_skip,
        'customers_added', n_cust, 'customers_skipped', n_cust_skip, 'customers_with_due', n_due,
        'due_total', due_total, 'stock_movements', n_move, 'stock_units', stock_total);
  insert into public.backup_jobs (kind, status, summary) values ('import', 'done', r);
  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'backup.import_legacy', 'backup_jobs', null, r);
  return r;
end;
$$;
revoke all on function public.import_legacy(jsonb) from public, anon;
grant execute on function public.import_legacy(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 18. LIST PAGE SUMMARY CARDS (v1.17.0: + returns): list_page_stats(p_page)
--     One call returns the numbers for the cards at the top of the
--     Products, Stock, Purchases, Suppliers and Customers pages.
--     Read only. Amounts: sales / purchases that were cancelled are not counted.
-- ---------------------------------------------------------------------
create or replace function public.list_page_stats(p_page text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;

  if p_page in ('products', 'stock') then
    select jsonb_build_object(
      'products_total',   (select count(*) from public.products),
      'products_active',  (select count(*) from public.products where status = 'active'),
      'stock_units',      coalesce((select sum(m.qty_change) from public.stock_movements m), 0),
      'stock_cost_value', coalesce((select sum(s.stock * p.purchase_cost)
                            from public.products p
                            join (select product_id, sum(qty_change) as stock from public.stock_movements group by product_id) s
                              on s.product_id = p.id), 0),
      'stock_retail_value', coalesce((select sum(s.stock * p.selling_price)
                            from public.products p
                            join (select product_id, sum(qty_change) as stock from public.stock_movements group by product_id) s
                              on s.product_id = p.id), 0),
      'sold_units',       coalesce((select sum(i.qty) from public.sale_items i
                            join public.sales s on s.id = i.sale_id where s.status = 'completed'), 0),
      'sold_gross',       coalesce((select sum(s.subtotal) from public.sales s where s.status = 'completed'), 0),
      'sold_discount',    coalesce((select sum(s.discount) from public.sales s where s.status = 'completed'), 0),
      'sold_amount',      coalesce((select sum(s.total)    from public.sales s where s.status = 'completed'), 0)
    ) into r;

  elsif p_page = 'customers' then
    select jsonb_build_object(
      'customers_total',  (select count(*) from public.customers),
      'customers_with_due', (select count(*) from public.customer_balances where due > 0),
      'due_now',          coalesce((select sum(due) from public.customer_balances where due > 0), 0),
      'due_collected',    coalesce((select sum(amount) from public.due_payments
                            where party_type = 'customer' and status = 'completed'), 0)
    ) into r;

  elsif p_page = 'purchases' then
    select jsonb_build_object(
      'purchases_count',  (select count(*) from public.purchases where status = 'received'),
      'purchase_total',   coalesce((select sum(total) from public.purchases where status = 'received'), 0),
      'paid_total',       coalesce((select sum(paid) from public.purchases where status = 'received'), 0)
                        + coalesce((select sum(amount) from public.due_payments
                            where party_type = 'supplier' and status = 'completed'), 0),
      'payable_now',      coalesce((select sum(payable) from public.supplier_balances where payable > 0), 0)
    ) into r;

  elsif p_page = 'suppliers' then
    select jsonb_build_object(
      'suppliers_total',  (select count(*) from public.suppliers),
      'purchase_total',   coalesce((select sum(total) from public.purchases where status = 'received'), 0),
      'paid_total',       coalesce((select sum(paid) from public.purchases where status = 'received'), 0)
                        + coalesce((select sum(amount) from public.due_payments
                            where party_type = 'supplier' and status = 'completed'), 0),
      'payable_now',      coalesce((select sum(payable) from public.supplier_balances where payable > 0), 0)
    ) into r;

  elsif p_page = 'returns' then
    select jsonb_build_object(
      'returns_count',  (select count(*) from public.returns where status = 'completed'),
      'returned_units', coalesce((select sum(ri.qty) from public.return_items ri
                          join public.returns rt on rt.id = ri.return_id where rt.status = 'completed'), 0),
      'damaged_units',  coalesce((select sum(ri.qty) from public.return_items ri
                          join public.returns rt on rt.id = ri.return_id
                          where rt.status = 'completed' and ri.condition = 'damaged'), 0),
      'refund_paid',    coalesce((select sum(refund_amount) from public.returns where status = 'completed'), 0),
      'due_reduced',    coalesce((select sum(due_adjustment) from public.returns where status = 'completed'), 0)
    ) into r;

  elsif p_page = 'sales' then
    select jsonb_build_object(
      'sales_count',    (select count(*) from public.sales where status = 'completed'),
      'sales_total',    coalesce((select sum(total) from public.sales where status = 'completed'), 0),
      'sales_received', coalesce((select sum(paid)  from public.sales where status = 'completed'), 0),
      'sales_due',      coalesce((select sum(due)  from public.sales where status = 'completed'), 0)
    ) into r;

  else
    raise exception 'Unknown page';
  end if;
  return r;
end;
$$;
revoke all on function public.list_page_stats(text) from public, anon;
grant execute on function public.list_page_stats(text) to authenticated;

-- ---------------------------------------------------------------------
-- 19. FULL RESTORE (v1.17.0): restore_all(p, p_dry_run)
--     p = the JSON file made by Backup & Restore -> Download full backup.
--     p_dry_run = true : only counts what WOULD be added (nothing is changed).
--     p_dry_run = false: ONE transaction; adds every record that is not already
--       there (matched by id), never changes or deletes an existing record,
--       so restoring twice does not duplicate. Settings from the file replace the
--       current settings, but counters (invoice / product code numbers) never go back.
--     If anything fails, nothing is changed.
-- ---------------------------------------------------------------------
create or replace function public.restore_all(p jsonb, p_dry_run boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  tbls text[] := array[
    'categories','products','online_products','landing_pages','online_shop','online_orders','online_order_items','landing_orders','shop_reviews','shop_videos','shop_slides','product_barcode_history','stock_movements',
    'customers','customer_ledger','suppliers','supplier_ledger',
    'sales','sale_items','sale_payments','purchases','purchase_items','purchase_payments',
    'returns','return_items','expense_categories','expenses','due_payments',
    'audit_logs','import_records','reminder_log'];
  t text; arr jsonb; n_file int; n_new int; n_added int;
  res jsonb := '{}'::jsonb; setlist text; srow jsonb; has_settings boolean := false;
  cur_ver text; file_ver text;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  if p is null or jsonb_typeof(p) <> 'object' or p->>'type' <> 'FULL_BACKUP'
     or p->>'format_version' <> '2.0' or jsonb_typeof(p->'tables') <> 'object' then
    raise exception 'This is not a full backup file of this app';
  end if;
  select value into cur_ver from public.app_meta where key = 'schema_version';
  file_ver := coalesce(p->>'schema_version', '0.0.0');
  if string_to_array(file_ver, '.')::int[] > string_to_array(cur_ver, '.')::int[] then
    raise exception 'This backup is from a newer version (%) than this database (%). Run the latest Setup SQL first.', file_ver, cur_ver;
  end if;

  perform set_config('jr.allow_restore', 'on', true);

  foreach t in array tbls loop
    arr := coalesce(p->'tables'->t, '[]'::jsonb);
    if jsonb_typeof(arr) <> 'array' then raise exception 'Backup table % is damaged', t; end if;
    n_file := jsonb_array_length(arr); n_new := 0; n_added := 0;
    if n_file > 0 then
      execute format('select count(*) from jsonb_populate_recordset(null::public.%I, $1) x
                      where not exists (select 1 from public.%I y where y.id = x.id)', t, t)
        into n_new using arr;
      if not p_dry_run and n_new > 0 then
        execute format('insert into public.%I select * from jsonb_populate_recordset(null::public.%I, $1)
                        on conflict do nothing', t, t) using arr;
        get diagnostics n_added = row_count;
      end if;
    end if;
    res := res || jsonb_build_object(t, jsonb_build_object('in_file', n_file, 'new', n_new, 'added', n_added));
  end loop;

  if jsonb_typeof(p->'tables'->'settings') = 'array' and jsonb_array_length(p->'tables'->'settings') > 0 then
    has_settings := true;
    srow := (p->'tables'->'settings')->0;
    if not p_dry_run then
      select string_agg(case when column_name like '%\_next'
                             then format('%I = greatest(s.%I, x.%I)', column_name, column_name, column_name)
                             else format('%I = x.%I', column_name, column_name) end, ', ')
        into setlist
        from information_schema.columns
        where table_schema = 'public' and table_name = 'settings' and column_name <> 'id'
          and srow ? column_name;
      if setlist is not null then
        execute format('update public.settings s set %s from jsonb_populate_record(null::public.settings, $1) x where s.id = 1', setlist)
          using srow;
      end if;
    end if;
  end if;

  perform set_config('jr.allow_restore', 'off', true);

  res := jsonb_build_object('dry_run', p_dry_run, 'settings', has_settings, 'tables', res);
  if not p_dry_run then
    insert into public.backup_jobs (kind, status, summary) values ('restore', 'done', res);
    insert into public.audit_logs (actor, action, entity, entity_id, details)
    values (auth.uid(), 'backup.restore_all', 'backup_jobs', null, res);
  end if;
  return res;
end;
$$;
revoke all on function public.restore_all(jsonb, boolean) from public, anon;
grant execute on function public.restore_all(jsonb, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- REPORT VIEWS (from updates/007_reports_views.sql)
-- ---------------------------------------------------------------------
-- JR FASHION POS Task 24: reporting views
-- Views remain security-invoker so existing owner-only RLS is respected.
create or replace view public.sales_report_view with (security_invoker=true) as
select id,invoice_no,sale_date,customer_id,customer_name,subtotal,discount,total,paid,due,cost_total,profit,status,void_reason,created_at
from public.sales;

create or replace view public.purchase_report_view with (security_invoker=true) as
select id,supplier_id,supplier_name,purchase_date,total,paid,due,status,note,created_at
from public.purchases;

create or replace view public.return_report_view with (security_invoker=true) as
select r.id,r.sale_id,r.customer_id,r.return_date,r.refund_amount,r.due_adjustment,r.reason,r.status,r.created_at,
       coalesce(i.return_value,0)::numeric(14,2) as return_value,
       coalesce(i.return_cost,0)::numeric(14,2) as return_cost,
       coalesce(i.item_count,0)::bigint as item_count
from public.returns r left join (
 select return_id,sum(qty*unit_price) return_value,sum(qty*unit_cost) return_cost,count(*) item_count
 from public.return_items group by return_id
) i on i.return_id=r.id;

create or replace view public.stock_valuation_view with (security_invoker=true) as
select p.id product_id,p.product_code,p.name,p.barcode,p.category_id,p.status,p.purchase_cost,p.selling_price,p.low_stock_alert,
       coalesce(s.stock,0)::numeric(12,3) stock,
       (coalesce(s.stock,0)*p.purchase_cost)::numeric(14,2) stock_cost_value,
       (coalesce(s.stock,0)*p.selling_price)::numeric(14,2) stock_retail_value,
       (coalesce(s.stock,0)<=0) is_out,
       (coalesce(s.stock,0)>0 and coalesce(s.stock,0)<=p.low_stock_alert) is_low
from public.products p left join public.product_stock s on s.product_id=p.id;

create or replace view public.daily_sales_report with (security_invoker=true) as
select sale_date,count(*) filter(where status='completed')::bigint sales_count,
       coalesce(sum(total) filter(where status='completed'),0)::numeric(14,2) total_sales,
       coalesce(sum(discount) filter(where status='completed'),0)::numeric(14,2) discounts,
       coalesce(sum(paid) filter(where status='completed'),0)::numeric(14,2) paid,
       coalesce(sum(due) filter(where status='completed'),0)::numeric(14,2) due,
       coalesce(sum(profit) filter(where status='completed'),0)::numeric(14,2) profit
from public.sales group by sale_date;

create or replace view public.daily_purchase_report with (security_invoker=true) as
select purchase_date,count(*) filter(where status='received')::bigint purchase_count,
       coalesce(sum(total) filter(where status='received'),0)::numeric(14,2) purchase_total,
       coalesce(sum(paid) filter(where status='received'),0)::numeric(14,2) paid,
       coalesce(sum(due) filter(where status='received'),0)::numeric(14,2) due
from public.purchases group by purchase_date;

create or replace view public.daily_expense_report with (security_invoker=true) as
select expense_date,count(*) filter(where status='active')::bigint expense_count,
       coalesce(sum(amount) filter(where status='active'),0)::numeric(14,2) expense_total
from public.expenses group by expense_date;

create or replace view public.daily_return_report with (security_invoker=true) as
select r.return_date,count(*) filter(where r.status='completed')::bigint return_count,
       coalesce(sum(i.return_value) filter(where r.status='completed'),0)::numeric(14,2) return_value,
       coalesce(sum(r.refund_amount) filter(where r.status='completed'),0)::numeric(14,2) refund,
       coalesce(sum(r.due_adjustment) filter(where r.status='completed'),0)::numeric(14,2) due_adjustment
from public.returns r left join public.return_report_view i on i.id=r.id group by r.return_date;

grant select on public.sales_report_view,public.purchase_report_view,public.return_report_view,
 public.stock_valuation_view,public.daily_sales_report,public.daily_purchase_report,
 public.daily_expense_report,public.daily_return_report to authenticated;

-- ---------------------------------------------------------------------
-- ORDER MANAGEMENT (from updates/016_order_management.sql)
-- ---------------------------------------------------------------------
-- JR FASHION POS
-- Migration 016: Online Order Management
-- Existing orders and statuses are preserved.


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
alter table public.online_orders drop constraint if exists online_orders_payment_method_check;
alter table public.online_orders
  add constraint online_orders_payment_method_check
  check (payment_method in ('cod','cash','bkash','nagad','rocket','bank','other'));

alter table public.online_orders drop constraint if exists online_orders_payment_status_check;
alter table public.online_orders
  add constraint online_orders_payment_status_check
  check (payment_status in ('unpaid','paid','partial','refunded'));

alter table public.online_orders drop constraint if exists online_orders_delivery_method_check;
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

-- ---------------------------------------------------------------------
-- COURIER SETTLEMENT (from updates/017_courier_settlement.sql)
-- ---------------------------------------------------------------------
-- FILE: supabase/updates/017_courier_settlement.sql
-- Courier COD settlement and online order profit tracking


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

-- ---------------------------------------------------------------------
-- COURIER PAYMENT STATUS (from updates/018_online_profit_fix.sql)
-- ---------------------------------------------------------------------
-- 1. Recalculate payment status safely
CREATE OR REPLACE FUNCTION public.sync_courier_order_payment_status(
    p_order_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order_total NUMERIC;
    v_order_status TEXT;
    v_payment_method TEXT;
    v_delivery_method TEXT;
    v_current_payment_status TEXT;
    v_settled_gross NUMERIC := 0;
BEGIN
    SELECT
        total,
        status,
        payment_method,
        delivery_method,
        payment_status
    INTO
        v_order_total,
        v_order_status,
        v_payment_method,
        v_delivery_method,
        v_current_payment_status
    FROM public.online_orders
    WHERE id = p_order_id;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    IF v_payment_method IS DISTINCT FROM 'cod'
       OR v_delivery_method IS DISTINCT FROM 'courier' THEN
        RETURN;
    END IF;

    IF v_current_payment_status = 'refunded' THEN
        RETURN;
    END IF;

    SELECT COALESCE(SUM(gross_cod), 0)
    INTO v_settled_gross
    FROM public.courier_settlements
    WHERE order_id = p_order_id;

    -- Cancelled or returned order
    IF v_order_status IN ('cancelled', 'returned') THEN
        UPDATE public.online_orders
        SET payment_status = 'unpaid'
        WHERE id = p_order_id
          AND payment_status IS DISTINCT FROM 'unpaid';

        RETURN;
    END IF;

    -- Only delivered orders can be paid by courier settlement
    IF v_order_status IS DISTINCT FROM 'delivered' THEN
        UPDATE public.online_orders
        SET payment_status = 'unpaid'
        WHERE id = p_order_id
          AND payment_status IS DISTINCT FROM 'unpaid';

        RETURN;
    END IF;

    -- Full settlement
    IF v_order_total > 0
       AND v_settled_gross >= v_order_total THEN

        UPDATE public.online_orders
        SET payment_status = 'paid'
        WHERE id = p_order_id
          AND payment_status IS DISTINCT FROM 'paid';

    -- Partial settlement
    ELSIF v_settled_gross > 0 THEN

        UPDATE public.online_orders
        SET payment_status = 'partial'
        WHERE id = p_order_id
          AND payment_status IS DISTINCT FROM 'partial';

    -- No settlement
    ELSE

        UPDATE public.online_orders
        SET payment_status = 'unpaid'
        WHERE id = p_order_id
          AND payment_status IS DISTINCT FROM 'unpaid';

    END IF;
END;
$$;


-- 2. Settlement trigger function
CREATE OR REPLACE FUNCTION public.trg_sync_courier_settlement_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM public.sync_courier_order_payment_status(OLD.order_id);
        RETURN OLD;

    ELSIF TG_OP = 'UPDATE' THEN

        IF OLD.order_id IS DISTINCT FROM NEW.order_id THEN
            PERFORM public.sync_courier_order_payment_status(OLD.order_id);
        END IF;

        PERFORM public.sync_courier_order_payment_status(NEW.order_id);
        RETURN NEW;

    ELSE
        PERFORM public.sync_courier_order_payment_status(NEW.order_id);
        RETURN NEW;
    END IF;
END;
$$;


-- 3. Settlement trigger
DROP TRIGGER IF EXISTS trg_courier_settlement_payment_sync
ON public.courier_settlements;

CREATE TRIGGER trg_courier_settlement_payment_sync
AFTER INSERT OR UPDATE OR DELETE
ON public.courier_settlements
FOR EACH ROW
EXECUTE FUNCTION public.trg_sync_courier_settlement_payment();


-- 4. Online order trigger function
CREATE OR REPLACE FUNCTION public.trg_sync_online_order_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    PERFORM public.sync_courier_order_payment_status(NEW.id);
    RETURN NEW;
END;
$$;


-- 5. Order trigger
DROP TRIGGER IF EXISTS trg_online_order_courier_payment_sync
ON public.online_orders;

CREATE TRIGGER trg_online_order_courier_payment_sync
AFTER INSERT OR UPDATE OF
    status,
    total,
    payment_method,
    delivery_method
ON public.online_orders
FOR EACH ROW
EXECUTE FUNCTION public.trg_sync_online_order_payment();


-- 6. Backfill existing courier COD orders
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT id
        FROM public.online_orders
        WHERE payment_method = 'cod'
          AND delivery_method = 'courier'
    LOOP
        PERFORM public.sync_courier_order_payment_status(r.id);
    END LOOP;
END;
$$;

-- ---------------------------------------------------------------------
-- ORDER TRACKING (from updates/019_order_tracking.sql)
-- ---------------------------------------------------------------------
-- ---------------------------------------------------------------------
-- FILE: supabase/updates/019_order_tracking.sql
-- PURPOSE: Customer order tracking: track_order(order number, mobile). Read only.
-- DEPENDS ON: 015 and 016. Safe to run more than once.
-- Returns no name, address, cost or admin note. Both values must match one order.
-- ---------------------------------------------------------------------

create or replace function public.track_order(p_order_no bigint, p_mobile text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'order_no', o.order_no, 'status', o.status, 'created_at', o.created_at,
    'subtotal', o.subtotal, 'delivery_charge', o.delivery_charge, 'total', o.total,
    'delivery_method', o.delivery_method,
    'courier_name', case when o.status in ('shipping','delivered','returned') then o.courier_name end,
    'tracking_number', case when o.status in ('shipping','delivered','returned') then o.tracking_number end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', i.product_name, 'size', i.size,
        'qty', i.qty, 'line_total', i.line_total, 'photo', i.photo) order by i.created_at, i.id)
        from public.online_order_items i where i.order_id = o.id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('status', a.new_status, 'at', a.created_at) order by a.created_at)
        from public.online_order_activity a where a.order_id = o.id and a.new_status is not null), '[]'::jsonb))
  from public.online_orders o
  where o.order_no = p_order_no and o.mobile = p_mobile;
$$;
revoke all on function public.track_order(bigint, text) from public;
grant execute on function public.track_order(bigint, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- SHOP SECTIONS (from updates/020_shop_sections.sql)
-- ---------------------------------------------------------------------
alter table public.online_products add column if not exists is_popular boolean default false;

-- New: put online in the last 30 days. Best: most pieces sold in 90 days (shop sales minus returns, plus
-- delivered online orders). Popular: ticked by the owner. In-stock only. Sold numbers are never returned.
create or replace function public.shop_sections()
returns jsonb language sql stable security definer set search_path = public as $$
  with items as (
    select i.*, coalesce(o.is_popular, false) as popular
    from public._shop_items() i join public.online_products o on o.product_id = i.id
    where i.in_stock
  ), sold as (
    select x.product_id, sum(x.qty) as qty from (
      select si.product_id, si.qty - coalesce((select sum(ri.qty) from public.return_items ri
          join public.returns rt on rt.id = ri.return_id and rt.status = 'completed'
          where ri.sale_item_id = si.id), 0) as qty
      from public.sale_items si join public.sales s on s.id = si.sale_id
      where s.status = 'completed' and s.sale_date >= (now() at time zone 'Asia/Dhaka')::date - 90
      union all
      select oi.product_id, oi.qty from public.online_order_items oi join public.online_orders o on o.id = oi.order_id
      where o.status = 'delivered' and coalesce(o.delivered_at, o.created_at) >= now() - interval '90 days'
    ) x group by x.product_id having sum(x.qty) > 0
  ), picked as (
    (select 'new' as section, i.*, row_number() over (order by i.added desc, i.id) as n
       from items i where i.added >= now() - interval '30 days' order by n limit 12)
    union all
    (select 'best', i.*, row_number() over (order by s.qty desc, i.added desc, i.id) as n
       from items i join sold s on s.product_id = i.id order by n limit 12)
    union all
    (select 'popular', i.*, row_number() over (order by i.added desc, i.id) as n
       from items i where i.popular order by n limit 12)
  )
  select coalesce(jsonb_object_agg(section, list), '{}'::jsonb) from (
    select section, jsonb_agg(jsonb_build_object('id', id, 'name', name, 'price', price, 'photo', photos[1],
      'in_stock', in_stock) order by n) as list from picked group by section) g;
$$;
revoke all on function public.shop_sections() from public;
grant execute on function public.shop_sections() to anon, authenticated;

-- ---------------------------------------------------------------------
-- FREE SIZES (from updates/021_free_sizes.sql)
-- ---------------------------------------------------------------------
alter table public.online_products drop constraint if exists online_sizes_match;
alter table public.online_products drop constraint if exists online_products_size_type_check;
update public.online_products set size_type = 'none' where cardinality(sizes) = 0 and size_type <> 'none';
alter table public.online_products add constraint online_products_size_type_check
  check (size_type in ('none','shirt','pant','custom'));
alter table public.online_products add constraint online_sizes_match check (
  (size_type = 'none') = (cardinality(sizes) = 0)
  and cardinality(sizes) <= 30 and array_position(sizes, '') is null);

-- ---------------------------------------------------------------------
-- HERO SLIDER (from updates/022_hero_slider.sql)
-- ---------------------------------------------------------------------
alter table public.online_products add column if not exists is_popular boolean default false;
alter table public.online_products add column if not exists in_slider boolean default false;

-- New: put online in the last 30 days. Best: most pieces sold in 90 days (shop sales minus returns, plus
-- delivered online orders). Popular and Slider: ticked by the owner. In-stock only. Sold numbers are never returned.
create or replace function public.shop_sections()
returns jsonb language sql stable security definer set search_path = public as $$
  with items as (
    select i.*, coalesce(o.is_popular, false) as popular, coalesce(o.in_slider, false) as slide
    from public._shop_items() i join public.online_products o on o.product_id = i.id
    where i.in_stock
  ), sold as (
    select x.product_id, sum(x.qty) as qty from (
      select si.product_id, si.qty - coalesce((select sum(ri.qty) from public.return_items ri
          join public.returns rt on rt.id = ri.return_id and rt.status = 'completed'
          where ri.sale_item_id = si.id), 0) as qty
      from public.sale_items si join public.sales s on s.id = si.sale_id
      where s.status = 'completed' and s.sale_date >= (now() at time zone 'Asia/Dhaka')::date - 90
      union all
      select oi.product_id, oi.qty from public.online_order_items oi join public.online_orders o on o.id = oi.order_id
      where o.status = 'delivered' and coalesce(o.delivered_at, o.created_at) >= now() - interval '90 days'
    ) x group by x.product_id having sum(x.qty) > 0
  ), picked as (
    (select 'new' as section, i.*, row_number() over (order by i.added desc, i.id) as n
       from items i where i.added >= now() - interval '30 days' order by n limit 12)
    union all
    (select 'best', i.*, row_number() over (order by s.qty desc, i.added desc, i.id) as n
       from items i join sold s on s.product_id = i.id order by n limit 12)
    union all
    (select 'popular', i.*, row_number() over (order by i.added desc, i.id) as n
       from items i where i.popular order by n limit 12)
    union all
    (select 'slider', i.*, row_number() over (order by i.added desc, i.id) as n
       from items i where i.slide order by n limit 8)
  )
  select coalesce(jsonb_object_agg(section, list), '{}'::jsonb) from (
    select section, jsonb_agg(jsonb_build_object('id', id, 'name', name, 'price', price, 'photo', photos[1],
      'in_stock', in_stock) order by n) as list from picked group by section) g;
$$;
revoke all on function public.shop_sections() from public;
grant execute on function public.shop_sections() to anon, authenticated;

-- ---------------------------------------------------------------------
-- OFFERS (from updates/023_offers.sql)
-- ---------------------------------------------------------------------
alter table public.online_products add column if not exists offer_price numeric(14,2) check (offer_price > 0);
alter table public.online_products add column if not exists offer_ends date;
alter table public.online_shop add column if not exists offer_title text check (char_length(offer_title) <= 60);
alter table public.online_shop add column if not exists offer_text text check (char_length(offer_text) <= 200);
alter table public.online_shop add column if not exists offer_photo text;
alter table public.online_shop add column if not exists offer_ends date;

-- The shop price now includes a running offer, so product pages, cart and place_order() all use the same price.
create or replace function public._shop_items()
returns table (id uuid, name text, price numeric, category text, photos text[], size_type text, sizes text[],
               description text, in_stock boolean, added timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, case when o.offer_price < p.selling_price and (o.offer_ends is null or o.offer_ends >= (now() at time zone 'Asia/Dhaka')::date)
              then o.offer_price else p.selling_price end, coalesce(o.online_category, c.name), o.photos, o.size_type, o.sizes,
         o.description,
         coalesce((select sum(m.qty_change) from public.stock_movements m where m.product_id = p.id), 0) > 0,
         o.created_at
  from public.online_products o
  join public.products p on p.id = o.product_id and p.status = 'active'
  left join public.categories c on c.id = p.category_id
  where o.is_online and public._shop_visible();
$$;

create or replace function public.shop_offers()
returns jsonb language sql stable security definer set search_path = public as $$
  with d as (select (now() at time zone 'Asia/Dhaka')::date as today)
  select jsonb_build_object(
    'banner', (select jsonb_build_object('title', s.offer_title, 'text', s.offer_text, 'photo', s.offer_photo, 'ends', s.offer_ends)
      from public.online_shop s, d where s.id = 1 and public._shop_visible()
        and (s.offer_title is not null or s.offer_photo is not null) and (s.offer_ends is null or s.offer_ends >= d.today)),
    'items', coalesce((select jsonb_agg(x.item order by x.added desc) from (
      select i.added, jsonb_build_object('id', i.id, 'name', i.name, 'price', i.price, 'old_price', p.selling_price,
          'photo', i.photos[1], 'in_stock', i.in_stock, 'ends', o.offer_ends) as item
      from public._shop_items() i join public.products p on p.id = i.id join public.online_products o on o.product_id = i.id
      where i.price < p.selling_price order by i.added desc limit 100) x), '[]'::jsonb));
$$;
revoke all on function public.shop_offers() from public;
grant execute on function public.shop_offers() to anon, authenticated;

-- 024: clean null text in courier settlements

-- Cleans text values saved as "null" / "nullnull" in courier settlements and order notes,
-- and stops them from being saved again.


update public.courier_settlements
   set reference = null
 where reference is not null
   and lower(btrim(reference)) in ('', 'null', 'nullnull', 'undefined', 'nan');

update public.courier_settlements
   set note = null
 where note is not null
   and lower(btrim(note)) in ('', 'null', 'nullnull', 'undefined', 'nan');

update public.online_orders
   set note = null
 where note is not null
   and lower(btrim(note)) in ('', 'null', 'nullnull', 'undefined', 'nan');

create or replace function public.normalize_settlement_text()
returns trigger
language plpgsql
as $$
begin
  if new.reference is not null
     and lower(btrim(new.reference)) in ('', 'null', 'nullnull', 'undefined', 'nan') then
    new.reference := null;
  end if;

  if new.note is not null
     and lower(btrim(new.note)) in ('', 'null', 'nullnull', 'undefined', 'nan') then
    new.note := null;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_normalize_settlement_text on public.courier_settlements;

create trigger trg_normalize_settlement_text
before insert or update on public.courier_settlements
for each row
execute function public.normalize_settlement_text();


-- ---------------------------------------------------------------------
-- 25. LANDING PAGES (same as updates/025_landing_pages.sql): one marketing page per online product,
--     shop_landing() for customers, place_landing_order() (uses place_order()), landing_stats() for the owner.
-- ---------------------------------------------------------------------
create or replace function public._lp_benefits_ok(b text[])
returns boolean language sql immutable as $$
  select coalesce(bool_and(char_length(btrim(x)) between 1 and 100), true) from unnest(b) as x;
$$;

create table if not exists public.landing_pages (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products (id) on delete cascade,
  slug         text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 60),
  headline     text not null check (char_length(btrim(headline)) between 1 and 120),
  subheadline  text check (subheadline is null or char_length(subheadline) <= 200),
  benefits     text[] not null default '{}' check (cardinality(benefits) <= 8 and public._lp_benefits_ok(benefits)),
  photos       text[] not null default '{}' check (cardinality(photos) <= 8),   -- paths in the "product-photos" bucket; first = main
  button_text  text check (button_text is null or char_length(button_text) <= 30),
  tiktok_pixel text check (tiktok_pixel is null or tiktok_pixel ~ '^[A-Za-z0-9]{8,40}$'),
  is_active    boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint landing_ready check (not is_active or cardinality(photos) > 0)
);
create index if not exists landing_pages_product_idx on public.landing_pages (product_id);
drop trigger if exists trg_landing_pages_updated on public.landing_pages;
create trigger trg_landing_pages_updated before update on public.landing_pages
  for each row execute function public.set_updated_at();

-- which landing page an online order came from
create table if not exists public.landing_orders (
  id         uuid primary key default gen_random_uuid(),
  order_no   bigint not null unique,
  landing_id uuid references public.landing_pages (id) on delete set null,
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['landing_pages','landing_orders'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('create policy owner_all on public.%I for all to authenticated
                      using (public.is_owner()) with check (public.is_owner())', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- What a customer sees on a landing page. Same safe fields as the shop: never cost, stock quantity, sales or customers.
-- A draft page (or a closed shop) is visible to the signed-in owner only, for preview.
create or replace function public.shop_landing(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'slug', l.slug, 'active', l.is_active, 'headline', l.headline, 'subheadline', l.subheadline,
    'benefits', to_jsonb(l.benefits), 'photos', to_jsonb(l.photos), 'button_text', l.button_text,
    'tiktok_pixel', l.tiktok_pixel,
    'product', jsonb_build_object(
      'id', i.id, 'name', i.name, 'price', i.price, 'old_price', p.selling_price, 'category', i.category,
      'size_type', i.size_type, 'sizes', to_jsonb(i.sizes), 'description', i.description, 'in_stock', i.in_stock,
      'ends', case when i.price < p.selling_price then o.offer_ends end))
  from public.landing_pages l
  join public._shop_items() i on i.id = l.product_id
  join public.products p on p.id = l.product_id
  join public.online_products o on o.product_id = l.product_id
  where l.slug = lower(btrim(coalesce(p_slug, ''))) and (l.is_active or public.is_owner());
$$;

-- Order from a landing page = the normal place_order() plus a note of which page it came from.
create or replace function public.place_landing_order(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_res jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'অর্ডারটি পাঠানো যায়নি। পেজটি আবার খুলুন।';
  end if;
  select l.id into v_id from public.landing_pages l
    where l.slug = lower(btrim(coalesce(p->>'landing', ''))) and l.is_active;
  if v_id is null then raise exception 'এই অফারটি এখন চালু নেই।'; end if;
  v_res := public.place_order(p - 'landing');
  insert into public.landing_orders (order_no, landing_id) values ((v_res->>'order_no')::bigint, v_id)
    on conflict (order_no) do nothing;
  return v_res;
end;
$$;

-- Owner only: orders and sales per landing page (cancelled and returned orders are not counted).
create or replace function public.landing_stats()
returns table (landing_id uuid, orders bigint, revenue numeric)
language sql stable security definer set search_path = public as $$
  select lo.landing_id, count(*), coalesce(sum(o.total), 0)
  from public.landing_orders lo
  join public.online_orders o on o.order_no = lo.order_no
  where public.is_owner() and lo.landing_id is not null and o.status not in ('cancelled', 'returned')
  group by lo.landing_id;
$$;

revoke all on function public.shop_landing(text)         from public;
revoke all on function public.place_landing_order(jsonb) from public;
revoke all on function public.landing_stats()            from public, anon;
grant execute on function public.shop_landing(text)         to anon, authenticated;
grant execute on function public.place_landing_order(jsonb) to anon, authenticated;
grant execute on function public.landing_stats()            to authenticated;


-- ---------------------------------------------------------------------
-- 26. LANDING PAGE EXTRAS (same as updates/026_landing_extras.sql): video link, written reviews, review screenshots.
-- ---------------------------------------------------------------------
alter table public.landing_pages
  add column if not exists video_url    text,
  add column if not exists reviews      jsonb  not null default '[]'::jsonb,
  add column if not exists review_photos text[] not null default '{}';

-- reviews = [{"name": "...", "text": "...", "stars": 1-5 (optional)}], at most 10
create or replace function public._lp_reviews_ok(r jsonb)
returns boolean language sql immutable as $fn$
  select case
    when jsonb_typeof(r) <> 'array' then false
    when jsonb_array_length(r) > 10 then false
    else coalesce((select bool_and(
        jsonb_typeof(x) = 'object'
        and jsonb_typeof(x->'name') = 'string' and char_length(btrim(x->>'name')) between 1 and 60
        and jsonb_typeof(x->'text') = 'string' and char_length(btrim(x->>'text')) between 1 and 300
        and (not (x ? 'stars') or (jsonb_typeof(x->'stars') = 'number' and (x->>'stars') ~ '^[1-5]$')))
      from jsonb_array_elements(r) as x), true)
  end;
$fn$;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'landing_video_ok' and conrelid = 'public.landing_pages'::regclass) then
    alter table public.landing_pages add constraint landing_video_ok
      check (video_url is null or (char_length(video_url) <= 300
             and video_url ~* '^https://((www|m|web)\.)?(youtube\.com|youtu\.be|facebook\.com|fb\.watch)/'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'landing_reviews_ok' and conrelid = 'public.landing_pages'::regclass) then
    alter table public.landing_pages add constraint landing_reviews_ok check (public._lp_reviews_ok(reviews));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'landing_review_photos_ok' and conrelid = 'public.landing_pages'::regclass) then
    alter table public.landing_pages add constraint landing_review_photos_ok check (cardinality(review_photos) <= 6);
  end if;
end $$;

-- Same function as 025, with three more fields for customers: video link, written reviews, review screenshots.
create or replace function public.shop_landing(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'slug', l.slug, 'active', l.is_active, 'headline', l.headline, 'subheadline', l.subheadline,
    'benefits', to_jsonb(l.benefits), 'photos', to_jsonb(l.photos), 'button_text', l.button_text,
    'tiktok_pixel', l.tiktok_pixel,
    'video_url', l.video_url, 'reviews', l.reviews, 'review_photos', to_jsonb(l.review_photos),
    'product', jsonb_build_object(
      'id', i.id, 'name', i.name, 'price', i.price, 'old_price', p.selling_price, 'category', i.category,
      'size_type', i.size_type, 'sizes', to_jsonb(i.sizes), 'description', i.description, 'in_stock', i.in_stock,
      'ends', case when i.price < p.selling_price then o.offer_ends end))
  from public.landing_pages l
  join public._shop_items() i on i.id = l.product_id
  join public.products p on p.id = l.product_id
  join public.online_products o on o.product_id = l.product_id
  where l.slug = lower(btrim(coalesce(p_slug, ''))) and (l.is_active or public.is_owner());
$fn$;

revoke all on function public.shop_landing(text) from public;
grant execute on function public.shop_landing(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 27. LANDING PAGE VIDEO UPLOAD (same as updates/027_landing_video_upload.sql): video file in the "landing-videos" bucket.
-- ---------------------------------------------------------------------
alter table public.landing_pages add column if not exists video_path text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'landing_video_path_ok' and conrelid = 'public.landing_pages'::regclass) then
    alter table public.landing_pages add constraint landing_video_path_ok
      check (video_path is null or video_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|webm|mov)$');
  end if;
end $$;

-- Landing page videos: anyone may WATCH a video by its address; only the owner may add or delete. Up to 25 MB each.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'No Supabase storage here: video bucket skipped';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('landing-videos', 'landing-videos', true, 26214400, array['video/mp4', 'video/webm', 'video/quicktime'])
  on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
  drop policy if exists landing_videos_owner on storage.objects;
  create policy landing_videos_owner on storage.objects for all to authenticated
    using (bucket_id = 'landing-videos' and public.is_owner())
    with check (bucket_id = 'landing-videos' and public.is_owner());
end $$;

-- Same function as 026, with the uploaded video path added.
create or replace function public.shop_landing(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'slug', l.slug, 'active', l.is_active, 'headline', l.headline, 'subheadline', l.subheadline,
    'benefits', to_jsonb(l.benefits), 'photos', to_jsonb(l.photos), 'button_text', l.button_text,
    'tiktok_pixel', l.tiktok_pixel,
    'video_url', l.video_url, 'video_path', l.video_path, 'reviews', l.reviews, 'review_photos', to_jsonb(l.review_photos),
    'product', jsonb_build_object(
      'id', i.id, 'name', i.name, 'price', i.price, 'old_price', p.selling_price, 'category', i.category,
      'size_type', i.size_type, 'sizes', to_jsonb(i.sizes), 'description', i.description, 'in_stock', i.in_stock,
      'ends', case when i.price < p.selling_price then o.offer_ends end))
  from public.landing_pages l
  join public._shop_items() i on i.id = l.product_id
  join public.products p on p.id = l.product_id
  join public.online_products o on o.product_id = l.product_id
  where l.slug = lower(btrim(coalesce(p_slug, ''))) and (l.is_active or public.is_owner());
$fn$;

revoke all on function public.shop_landing(text) from public;
grant execute on function public.shop_landing(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 28. CUSTOMER REVIEWS + VIDEOS (same as updates/028_shop_reviews.sql): shop_reviews, shop_videos, shop_testimonials(),
--     landing_pages.show_reviews. restore_all() above already lists the two new tables.
-- ---------------------------------------------------------------------
-- Customer reviews of the shop (name, optional Facebook link, text, stars, screenshot) and videos.
create table if not exists public.shop_reviews (
  id            uuid primary key default gen_random_uuid(),
  customer_name text not null check (char_length(btrim(customer_name)) between 1 and 60),
  facebook_url  text check (facebook_url is null or (char_length(facebook_url) <= 300
                  and facebook_url ~* '^https://((www|m|web)\.)?(facebook\.com|fb\.com)/.')),
  review_text   text check (review_text is null or char_length(btrim(review_text)) between 1 and 400),
  stars         smallint check (stars is null or stars between 1 and 5),
  screenshot    text check (screenshot is null or screenshot ~ '^[A-Za-z0-9-]{1,60}/[A-Za-z0-9.-]{1,80}\.jpg$'),   -- path in the "product-photos" bucket
  is_visible    boolean not null default true,
  sort_order    integer not null default 0 check (sort_order between -999 and 999),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint shop_review_has_content check (review_text is not null or screenshot is not null)
);
create table if not exists public.shop_videos (
  id          uuid primary key default gen_random_uuid(),
  title       text check (title is null or char_length(btrim(title)) between 1 and 80),
  video_url   text check (video_url is null or (char_length(video_url) <= 300
                and video_url ~* '^https://((www|m|web)\.)?(youtube\.com|youtu\.be|facebook\.com|fb\.watch)/')),
  video_path  text check (video_path is null or video_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|webm|mov)$'),
  is_visible  boolean not null default true,
  sort_order  integer not null default 0 check (sort_order between -999 and 999),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint shop_video_has_source check (video_url is not null or video_path is not null)
);
drop trigger if exists trg_shop_reviews_updated on public.shop_reviews;
create trigger trg_shop_reviews_updated before update on public.shop_reviews
  for each row execute function public.set_updated_at();
drop trigger if exists trg_shop_videos_updated on public.shop_videos;
create trigger trg_shop_videos_updated before update on public.shop_videos
  for each row execute function public.set_updated_at();

do $$
declare t text;
begin
  foreach t in array array['shop_reviews','shop_videos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('create policy owner_all on public.%I for all to authenticated
                      using (public.is_owner()) with check (public.is_owner())', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- What customers see: only the visible reviews and videos, only these fields.
create or replace function public.shop_testimonials()
returns jsonb language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('name', r.customer_name, 'facebook_url', r.facebook_url,
                'text', r.review_text, 'stars', r.stars, 'screenshot', r.screenshot) order by r.sort_order, r.created_at desc)
              from (select * from public.shop_reviews where is_visible order by sort_order, created_at desc limit 30) r), '[]'::jsonb),
    'videos', coalesce((select jsonb_agg(jsonb_build_object('title', v.title, 'video_url', v.video_url, 'video_path', v.video_path)
                order by v.sort_order, v.created_at desc)
              from (select * from public.shop_videos where is_visible order by sort_order, created_at desc limit 6) v), '[]'::jsonb));
$fn$;
revoke all on function public.shop_testimonials() from public;
grant execute on function public.shop_testimonials() to anon, authenticated;

-- Each landing page chooses: show the shop's customer reviews (on) or no reviews (off).
alter table public.landing_pages add column if not exists show_reviews boolean not null default false;

-- Same function as 027, with the show_reviews switch (the old per-page reviews are no longer sent).
create or replace function public.shop_landing(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'slug', l.slug, 'active', l.is_active, 'headline', l.headline, 'subheadline', l.subheadline,
    'benefits', to_jsonb(l.benefits), 'photos', to_jsonb(l.photos), 'button_text', l.button_text,
    'tiktok_pixel', l.tiktok_pixel,
    'video_url', l.video_url, 'video_path', l.video_path, 'show_reviews', l.show_reviews,
    'product', jsonb_build_object(
      'id', i.id, 'name', i.name, 'price', i.price, 'old_price', p.selling_price, 'category', i.category,
      'size_type', i.size_type, 'sizes', to_jsonb(i.sizes), 'description', i.description, 'in_stock', i.in_stock,
      'ends', case when i.price < p.selling_price then o.offer_ends end))
  from public.landing_pages l
  join public._shop_items() i on i.id = l.product_id
  join public.products p on p.id = l.product_id
  join public.online_products o on o.product_id = l.product_id
  where l.slug = lower(btrim(coalesce(p_slug, ''))) and (l.is_active or public.is_owner());
$fn$;
revoke all on function public.shop_landing(text) from public;
grant execute on function public.shop_landing(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 29. SHOP SLIDER (same as updates/029_shop_slides.sql): shop_slides, shop_slides(). restore_all() above already lists the new table.
-- ---------------------------------------------------------------------
-- One slide = ONE photo (bucket "product-photos") or ONE video (bucket "landing-videos"), optionally opening a product.
create table if not exists public.shop_slides (
  id          uuid primary key default gen_random_uuid(),
  photo       text check (photo is null or photo ~ '^[A-Za-z0-9-]{1,60}/[A-Za-z0-9.-]{1,80}\.jpg$'),
  video_path  text check (video_path is null or video_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|webm|mov)$'),
  product_id  uuid references public.products (id) on delete set null,
  is_visible  boolean not null default true,
  sort_order  integer not null default 0 check (sort_order between -999 and 999),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint shop_slide_one_media check ((photo is null) <> (video_path is null))
);
drop trigger if exists trg_shop_slides_updated on public.shop_slides;
create trigger trg_shop_slides_updated before update on public.shop_slides
  for each row execute function public.set_updated_at();

alter table public.shop_slides enable row level security;
drop policy if exists owner_all on public.shop_slides;
create policy owner_all on public.shop_slides for all to authenticated
  using (public.is_owner()) with check (public.is_owner());
revoke all on public.shop_slides from anon;
grant select, insert, update, delete on public.shop_slides to authenticated;

-- What customers see: the visible slides only (first 8), only these fields.
create or replace function public.shop_slides()
returns jsonb language sql stable security definer set search_path = public as $fn$
  select coalesce(jsonb_agg(jsonb_build_object('photo', s.photo, 'video_path', s.video_path, 'product_id', s.product_id)
           order by s.sort_order, s.created_at, s.id), '[]'::jsonb)
  from (select * from public.shop_slides where is_visible order by sort_order, created_at, id limit 8) s;
$fn$;
revoke all on function public.shop_slides() from public;
grant execute on function public.shop_slides() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 30. CLEAR ALL DATA (same as updates/030_clear_all_data.sql): clear_all_data()
-- ---------------------------------------------------------------------
-- PURPOSE: clear_all_data(p_confirm, p_reset_numbers): owner-only "delete all test data" (Backup & Restore page).
-- Deletes: sales, purchases, returns, dues, ledgers, stock, products, customers, suppliers, expenses, online orders, landing pages/orders.
-- Keeps: settings, shop appearance (online_shop, slides, videos, reviews, couriers), categories, expense categories, owner, audit log.
-- Safe to run more than once.

create or replace function public.clear_all_data(p_confirm text, p_reset_numbers boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  if p_confirm is distinct from 'DELETE ALL' then raise exception 'Type DELETE ALL to confirm. Nothing was deleted.'; end if;

  res := jsonb_build_object(
    'sales', (select count(*) from public.sales), 'purchases', (select count(*) from public.purchases),
    'products', (select count(*) from public.products), 'customers', (select count(*) from public.customers),
    'suppliers', (select count(*) from public.suppliers), 'expenses', (select count(*) from public.expenses),
    'online_orders', (select count(*) from public.online_orders));

  -- Everything except products in ONE statement (the order of tables does not matter, FK links stay inside the list).
  truncate table
    public.sale_items, public.sale_payments, public.sales,
    public.purchase_items, public.purchase_payments, public.purchases,
    public.return_items, public.returns, public.due_payments,
    public.customer_ledger, public.supplier_ledger, public.stock_movements,
    public.product_barcode_history, public.online_products, public.landing_orders, public.landing_pages,
    public.online_order_items, public.online_order_activity, public.courier_settlements, public.online_orders,
    public.reminder_log, public.import_records, public.expenses,
    public.customers, public.suppliers;
  delete from public.products where true;   -- slides that pointed to a product just lose the link

  if p_reset_numbers then
    update public.settings set invoice_next = 1, purchase_next = 1, receipt_next = 1, return_next = 1,
      product_code_next = 1001 where id = 1;
  end if;

  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'data.clear_all', 'settings', null, res);
  return res;
end;
$$;
revoke all on function public.clear_all_data(text, boolean) from public, anon;
grant execute on function public.clear_all_data(text, boolean) to authenticated;

