-- FILE: supabase/updates/011_full_backup_restore.sql
-- PURPOSE: restore_all() (full restore of the new app's own backup) + Returns summary cards in list_page_stats()
-- DEPENDS ON: 010 (setup 1.16.0)
-- Safe to run more than once.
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
    'categories','products','product_barcode_history','stock_movements',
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
-- only ever RAISE the version (running an older update later must not lower it)
update public.app_meta set value = '1.17.0' where key = 'schema_version'
  and string_to_array(value, '.')::int[] < string_to_array('1.17.0', '.')::int[];
