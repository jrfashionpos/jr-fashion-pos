-- FILE: supabase/updates/030_clear_all_data.sql
-- PURPOSE: clear_all_data(p_confirm, p_reset_numbers): owner-only "delete all test data" (Backup & Restore page).
-- Deletes: sales, purchases, returns, dues, ledgers, stock, products, customers, suppliers, expenses, online orders, landing pages/orders.
-- Keeps: settings, shop appearance (online_shop, slides, videos, reviews, couriers), categories, expense categories, owner, audit log.
-- Safe to run more than once.
begin;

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

commit;
