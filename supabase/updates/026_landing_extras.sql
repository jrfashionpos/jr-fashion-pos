-- ---------------------------------------------------------------------
-- FILE: supabase/updates/026_landing_extras.sql
-- PURPOSE: Landing pages step 2: a video link (YouTube / Facebook), written customer reviews and review screenshots.
--          (Copying a page needs no database change.)
-- DEPENDS ON: 025_landing_pages.sql already run. Safe to run more than once. Run it BEFORE uploading the new code.
-- NOTE: Customers still read ONLY through shop_landing(); it only adds the three new fields.
-- ---------------------------------------------------------------------
begin;

do $$
begin
  if to_regclass('public.landing_pages') is null then
    raise exception 'Run 025_landing_pages.sql first, then run this file again';
  end if;
end $$;

alter table public.landing_pages
  add column if not exists video_url    text,
  add column if not exists reviews      jsonb  not null default '[]'::jsonb,
  add column if not exists review_photos text[] not null default '{}';

-- reviews = [{"name": "...", "text": "...", "stars": 1-5 (optional)}], at most 10
create or replace function public._lp_reviews_ok(r jsonb)
returns boolean language sql immutable as $fn$
  select case
    when jsonb_typeof(r) <> 'array' then false
    when jsonb_array_length(r) > 10 then false
    else coalesce((select bool_and(
        jsonb_typeof(x) = 'object'
        and jsonb_typeof(x->'name') = 'string' and char_length(btrim(x->>'name')) between 1 and 60
        and jsonb_typeof(x->'text') = 'string' and char_length(btrim(x->>'text')) between 1 and 300
        and (not (x ? 'stars') or (jsonb_typeof(x->'stars') = 'number' and (x->>'stars') ~ '^[1-5]$')))
      from jsonb_array_elements(r) as x), true)
  end;
$fn$;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'landing_video_ok' and conrelid = 'public.landing_pages'::regclass) then
    alter table public.landing_pages add constraint landing_video_ok
      check (video_url is null or (char_length(video_url) <= 300
             and video_url ~* '^https://((www|m|web)\.)?(youtube\.com|youtu\.be|facebook\.com|fb\.watch)/'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'landing_reviews_ok' and conrelid = 'public.landing_pages'::regclass) then
    alter table public.landing_pages add constraint landing_reviews_ok check (public._lp_reviews_ok(reviews));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'landing_review_photos_ok' and conrelid = 'public.landing_pages'::regclass) then
    alter table public.landing_pages add constraint landing_review_photos_ok check (cardinality(review_photos) <= 6);
  end if;
end $$;

-- Same function as 025, with three more fields for customers: video link, written reviews, review screenshots.
create or replace function public.shop_landing(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'slug', l.slug, 'active', l.is_active, 'headline', l.headline, 'subheadline', l.subheadline,
    'benefits', to_jsonb(l.benefits), 'photos', to_jsonb(l.photos), 'button_text', l.button_text,
    'tiktok_pixel', l.tiktok_pixel,
    'video_url', l.video_url, 'reviews', l.reviews, 'review_photos', to_jsonb(l.review_photos),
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
