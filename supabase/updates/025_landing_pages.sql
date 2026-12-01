-- ---------------------------------------------------------------------
-- FILE: supabase/updates/025_landing_pages.sql
-- PURPOSE: Landing pages for marketing. The owner makes one page per online product (Landing Pages menu);
--          customers open it from an ad link and order on the same page (cash on delivery, same orders list).
-- DEPENDS ON: 013 to 024 already run. Safe to run more than once. Run it BEFORE uploading the new code.
-- NOTE: Customers read ONLY through shop_landing(); they order ONLY through place_landing_order(),
--       which calls the existing place_order() (same price, stock, delivery charge and limits as the shop).
-- ---------------------------------------------------------------------
begin;

do $$
begin
  if to_regclass('public.online_products') is null or to_regclass('public.online_shop') is null
     or to_regclass('public.online_orders') is null then
    raise exception 'Run the earlier updates (013 to 024) first, then run this file again';
  end if;
end $$;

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

-- Backup restore now also brings back landing pages (the same function as before, with two more tables).
create or replace function public.restore_all(p jsonb, p_dry_run boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  tbls text[] := array[
    'categories','products','online_products','landing_pages','online_shop','online_orders','online_order_items','landing_orders','product_barcode_history','stock_movements',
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

commit;
