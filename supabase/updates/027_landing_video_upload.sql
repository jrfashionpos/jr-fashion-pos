-- ---------------------------------------------------------------------
-- FILE: supabase/updates/027_landing_video_upload.sql
-- PURPOSE: Landing pages: upload a video from the phone (mp4 / webm / mov, up to 25 MB) in the new public bucket "landing-videos".
-- DEPENDS ON: 025 and 026 already run. Safe to run more than once. Run it BEFORE uploading the new code.
-- NOTE: Customers can only watch a video by its address; only the owner can add or delete videos.
-- ---------------------------------------------------------------------
begin;

do $$
begin
  if to_regclass('public.landing_pages') is null or not exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'landing_pages' and column_name = 'reviews') then
    raise exception 'Run 025_landing_pages.sql and 026_landing_extras.sql first, then run this file again';
  end if;
end $$;

alter table public.landing_pages add column if not exists video_path text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'landing_video_path_ok' and conrelid = 'public.landing_pages'::regclass) then
    alter table public.landing_pages add constraint landing_video_path_ok
      check (video_path is null or video_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|webm|mov)$');
  end if;
end $$;

-- Landing page videos: anyone may WATCH a video by its address; only the owner may add or delete. Up to 25 MB each.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'No Supabase storage here: video bucket skipped';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('landing-videos', 'landing-videos', true, 26214400, array['video/mp4', 'video/webm', 'video/quicktime'])
  on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
  drop policy if exists landing_videos_owner on storage.objects;
  create policy landing_videos_owner on storage.objects for all to authenticated
    using (bucket_id = 'landing-videos' and public.is_owner())
    with check (bucket_id = 'landing-videos' and public.is_owner());
end $$;

-- Same function as 026, with the uploaded video path added.
create or replace function public.shop_landing(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'slug', l.slug, 'active', l.is_active, 'headline', l.headline, 'subheadline', l.subheadline,
    'benefits', to_jsonb(l.benefits), 'photos', to_jsonb(l.photos), 'button_text', l.button_text,
    'tiktok_pixel', l.tiktok_pixel,
    'video_url', l.video_url, 'video_path', l.video_path, 'reviews', l.reviews, 'review_photos', to_jsonb(l.review_photos),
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

commit;
