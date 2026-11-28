-- ---------------------------------------------------------------------
-- FILE: supabase/updates/015_online_orders.sql
-- PURPOSE: Online shop, step 3: delivery charge, order tables, place_order() for customers.
-- DEPENDS ON: 013 and 014. Safe to run more than once.
-- ---------------------------------------------------------------------
begin;

do $$
begin
  if to_regclass('public.online_shop') is null then
    raise exception 'Run 013 and 014 first, then run this file again';
  end if;
end $$;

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

do $$
declare t text;
begin
  foreach t in array array['online_orders','online_order_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('create policy owner_all on public.%I for all to authenticated
                      using (public.is_owner()) with check (public.is_owner())', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

create or replace function public.restore_all(p jsonb, p_dry_run boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  tbls text[] := array[
    'categories','products','online_products','online_shop','online_orders','online_order_items','product_barcode_history','stock_movements',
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

update public.app_meta set value = '1.20.0' where key = 'schema_version'
  and string_to_array(value, '.')::int[] < string_to_array('1.20.0', '.')::int[];

commit;
