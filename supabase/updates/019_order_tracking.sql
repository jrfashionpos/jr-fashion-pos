-- ---------------------------------------------------------------------
-- FILE: supabase/updates/019_order_tracking.sql
-- PURPOSE: Customer order tracking: track_order(order number, mobile). Read only.
-- DEPENDS ON: 015 and 016. Safe to run more than once.
-- Returns no name, address, cost or admin note. Both values must match one order.
-- ---------------------------------------------------------------------
begin;

create or replace function public.track_order(p_order_no bigint, p_mobile text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'order_no', o.order_no, 'status', o.status, 'created_at', o.created_at,
    'subtotal', o.subtotal, 'delivery_charge', o.delivery_charge, 'total', o.total,
    'delivery_method', o.delivery_method,
    'courier_name', case when o.status in ('shipping','delivered','returned') then o.courier_name end,
    'tracking_number', case when o.status in ('shipping','delivered','returned') then o.tracking_number end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', i.product_name, 'size', i.size,
        'qty', i.qty, 'line_total', i.line_total, 'photo', i.photo) order by i.created_at, i.id)
        from public.online_order_items i where i.order_id = o.id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('status', a.new_status, 'at', a.created_at) order by a.created_at)
        from public.online_order_activity a where a.order_id = o.id and a.new_status is not null), '[]'::jsonb))
  from public.online_orders o
  where o.order_no = p_order_no and o.mobile = p_mobile;
$$;
revoke all on function public.track_order(bigint, text) from public;
grant execute on function public.track_order(bigint, text) to anon, authenticated;

commit;
