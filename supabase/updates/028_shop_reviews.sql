-- ---------------------------------------------------------------------
-- FILE: supabase/updates/028_shop_reviews.sql
-- PURPOSE: One place for customer reviews and videos (Customer Reviews menu). They show on the online shop home page,
--          and on every landing page that has "Show customer reviews" ticked. Backup now includes both tables.
-- DEPENDS ON: 025, 026 and 027 already run. Safe to run more than once. Run it BEFORE uploading the new code.
-- ---------------------------------------------------------------------
begin;

do $$
begin
  if to_regclass('public.landing_pages') is null or not exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'landing_pages' and column_name = 'video_path') then
    raise exception 'Run 025, 026 and 027 first, then run this file again';
  end if;
end $$;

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

-- Backup restore now also brings back reviews and videos (same function as before, with two more tables).
create or replace function public.restore_all(p jsonb, p_dry_run boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  tbls text[] := array[
    'categories','products','online_products','landing_pages','online_shop','online_orders','online_order_items','landing_orders','shop_reviews','shop_videos','product_barcode_history','stock_movements',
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
