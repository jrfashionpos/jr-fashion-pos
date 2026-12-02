-- ---------------------------------------------------------------------
-- FILE: supabase/updates/029_shop_slides.sql
-- PURPOSE: Shop Slider (admin menu "Shop Slider"): photo and video slides for the top of the online shop home page,
--          without any text. Videos use the "landing-videos" bucket from 027. If there is no slide, the shop keeps
--          showing the products ticked "Show in the top slider".
-- DEPENDS ON: 028 already run. Safe to run more than once. Run it BEFORE uploading the new code.
-- NOTE: Backup & Restore now includes the slides (the table only; the photo / video files are not part of a backup).
-- ---------------------------------------------------------------------
begin;

do $$
begin
  if to_regclass('public.shop_videos') is null then
    raise exception 'Run 025 to 028 first, then run this file again';
  end if;
end $$;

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

-- Backup restore now also brings back the shop slides (same function as 028, with one more table).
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

commit;
