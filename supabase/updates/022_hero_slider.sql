-- FILE: supabase/updates/022_hero_slider.sql
-- PURPOSE: Products ticked by the owner show in the top slider of the shop. DEPENDS ON: 013-016. Includes 020. Safe to run again.
begin;

alter table public.online_products add column if not exists is_popular boolean default false;
alter table public.online_products add column if not exists in_slider boolean default false;

-- New: put online in the last 30 days. Best: most pieces sold in 90 days (shop sales minus returns, plus
-- delivered online orders). Popular and Slider: ticked by the owner. In-stock only. Sold numbers are never returned.
create or replace function public.shop_sections()
returns jsonb language sql stable security definer set search_path = public as $$
  with items as (
    select i.*, coalesce(o.is_popular, false) as popular, coalesce(o.in_slider, false) as slide
    from public._shop_items() i join public.online_products o on o.product_id = i.id
    where i.in_stock
  ), sold as (
    select x.product_id, sum(x.qty) as qty from (
      select si.product_id, si.qty - coalesce((select sum(ri.qty) from public.return_items ri
          join public.returns rt on rt.id = ri.return_id and rt.status = 'completed'
          where ri.sale_item_id = si.id), 0) as qty
      from public.sale_items si join public.sales s on s.id = si.sale_id
      where s.status = 'completed' and s.sale_date >= (now() at time zone 'Asia/Dhaka')::date - 90
      union all
      select oi.product_id, oi.qty from public.online_order_items oi join public.online_orders o on o.id = oi.order_id
      where o.status = 'delivered' and coalesce(o.delivered_at, o.created_at) >= now() - interval '90 days'
    ) x group by x.product_id having sum(x.qty) > 0
  ), picked as (
    (select 'new' as section, i.*, row_number() over (order by i.added desc, i.id) as n
       from items i where i.added >= now() - interval '30 days' order by n limit 12)
    union all
    (select 'best', i.*, row_number() over (order by s.qty desc, i.added desc, i.id) as n
       from items i join sold s on s.product_id = i.id order by n limit 12)
    union all
    (select 'popular', i.*, row_number() over (order by i.added desc, i.id) as n
       from items i where i.popular order by n limit 12)
    union all
    (select 'slider', i.*, row_number() over (order by i.added desc, i.id) as n
       from items i where i.slide order by n limit 8)
  )
  select coalesce(jsonb_object_agg(section, list), '{}'::jsonb) from (
    select section, jsonb_agg(jsonb_build_object('id', id, 'name', name, 'price', price, 'photo', photos[1],
      'in_stock', in_stock) order by n) as list from picked group by section) g;
$$;
revoke all on function public.shop_sections() from public;
grant execute on function public.shop_sections() to anon, authenticated;

commit;
