-- FILE: supabase/updates/010_list_stats.sql
-- PURPOSE: list_page_stats(): numbers for the summary cards on Products, Stock, Purchases, Suppliers, Customers
-- DEPENDS ON: 009 (setup 1.15.0)
-- Safe to run more than once. Read only.
-- ---------------------------------------------------------------------
-- 18. LIST PAGE SUMMARY CARDS (v1.16.0): list_page_stats(p_page)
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

  else
    raise exception 'Unknown page';
  end if;
  return r;
end;
$$;
revoke all on function public.list_page_stats(text) from public, anon;
grant execute on function public.list_page_stats(text) to authenticated;
-- only ever RAISE the version (running an older update later must not lower it)
update public.app_meta set value = '1.16.0' where key = 'schema_version'
  and string_to_array(value, '.')::int[] < string_to_array('1.16.0', '.')::int[];
