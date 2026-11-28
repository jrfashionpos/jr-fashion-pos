-- ---------------------------------------------------------------------
-- FILE: supabase/updates/014_online_shop.sql
-- PURPOSE: Online shop, step 2: shop settings and the functions the public shop reads.
--          Customers get only: product name, photos, sizes, description, selling price, category, in stock yes/no.
-- DEPENDS ON: 013_online_products.sql (run that first). Safe to run more than once.
-- ---------------------------------------------------------------------
begin;

do $$
begin
  if to_regclass('public.online_products') is null then
    raise exception 'Run 013_online_products.sql first, then run this file again';
  end if;
end $$;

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

alter table public.online_shop enable row level security;
drop policy if exists owner_all on public.online_shop;
create policy owner_all on public.online_shop for all to authenticated
  using (public.is_owner()) with check (public.is_owner());
revoke all on public.online_shop from anon;
grant select, insert, update, delete on public.online_shop to authenticated;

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

create or replace function public.restore_all(p jsonb, p_dry_run boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  tbls text[] := array[
    'categories','products','online_products','online_shop','product_barcode_history','stock_movements',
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

update public.app_meta set value = '1.19.0' where key = 'schema_version'
  and string_to_array(value, '.')::int[] < string_to_array('1.19.0', '.')::int[];

commit;
