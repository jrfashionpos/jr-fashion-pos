-- FILE: supabase/updates/008_backup_restore.sql
-- PURPOSE: import_legacy(): one-transaction import of the old app's backup (products, stock, customers + due)
-- PHASE: 9
-- DEPENDS ON: 007 (and the 1.14.0 setup)
-- STATUS: import_legacy written. export_all() / full restore still to come.
-- Safe to run more than once.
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
-- only ever RAISE the version (running an older update later must not lower it)
update public.app_meta set value = '1.15.0' where key = 'schema_version'
  and string_to_array(value, '.')::int[] < string_to_array('1.15.0', '.')::int[];
