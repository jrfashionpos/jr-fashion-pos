-- FILE: supabase/updates/023_offers.sql
-- PURPOSE: Offer banner and offer price of online products. DEPENDS ON: 014, 015. Safe to run again.
begin;

alter table public.online_products add column if not exists offer_price numeric(14,2) check (offer_price > 0);
alter table public.online_products add column if not exists offer_ends date;
alter table public.online_shop add column if not exists offer_title text check (char_length(offer_title) <= 60);
alter table public.online_shop add column if not exists offer_text text check (char_length(offer_text) <= 200);
alter table public.online_shop add column if not exists offer_photo text;
alter table public.online_shop add column if not exists offer_ends date;

-- The shop price now includes a running offer, so product pages, cart and place_order() all use the same price.
create or replace function public._shop_items()
returns table (id uuid, name text, price numeric, category text, photos text[], size_type text, sizes text[],
               description text, in_stock boolean, added timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, case when o.offer_price < p.selling_price and (o.offer_ends is null or o.offer_ends >= (now() at time zone 'Asia/Dhaka')::date)
              then o.offer_price else p.selling_price end, coalesce(o.online_category, c.name), o.photos, o.size_type, o.sizes,
         o.description,
         coalesce((select sum(m.qty_change) from public.stock_movements m where m.product_id = p.id), 0) > 0,
         o.created_at
  from public.online_products o
  join public.products p on p.id = o.product_id and p.status = 'active'
  left join public.categories c on c.id = p.category_id
  where o.is_online and public._shop_visible();
$$;

create or replace function public.shop_offers()
returns jsonb language sql stable security definer set search_path = public as $$
  with d as (select (now() at time zone 'Asia/Dhaka')::date as today)
  select jsonb_build_object(
    'banner', (select jsonb_build_object('title', s.offer_title, 'text', s.offer_text, 'photo', s.offer_photo, 'ends', s.offer_ends)
      from public.online_shop s, d where s.id = 1 and public._shop_visible()
        and (s.offer_title is not null or s.offer_photo is not null) and (s.offer_ends is null or s.offer_ends >= d.today)),
    'items', coalesce((select jsonb_agg(x.item order by x.added desc) from (
      select i.added, jsonb_build_object('id', i.id, 'name', i.name, 'price', i.price, 'old_price', p.selling_price,
          'photo', i.photos[1], 'in_stock', i.in_stock, 'ends', o.offer_ends) as item
      from public._shop_items() i join public.products p on p.id = i.id join public.online_products o on o.product_id = i.id
      where i.price < p.selling_price order by i.added desc limit 100) x), '[]'::jsonb));
$$;
revoke all on function public.shop_offers() from public;
grant execute on function public.shop_offers() to anon, authenticated;

commit;
