-- ---------------------------------------------------------------------
-- FILE: supabase/updates/013_online_products.sql
-- PURPOSE: Online shop, step 1: table online_products, photo storage bucket, and backup/restore of the new table.
--          Nothing here lets the public read any table. Existing data is not changed.
-- DEPENDS ON: 011 (setup 1.17.0) or later. Safe to run more than once.
-- ---------------------------------------------------------------------
begin;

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

alter table public.online_products enable row level security;
drop policy if exists owner_all on public.online_products;
create policy owner_all on public.online_products for all to authenticated
  using (public.is_owner()) with check (public.is_owner());
revoke all on public.online_products from anon;
grant select, insert, update, delete on public.online_products to authenticated;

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

create or replace function public.restore_all(p jsonb, p_dry_run boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  tbls text[] := array[
    'categories','products','online_products','product_barcode_history','stock_movements',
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

update public.app_meta set value = '1.18.0' where key = 'schema_version'
  and string_to_array(value, '.')::int[] < string_to_array('1.18.0', '.')::int[];

commit;
