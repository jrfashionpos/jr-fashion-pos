-- JR FASHION POS Task 24: reporting views
-- Views remain security-invoker so existing owner-only RLS is respected.
create or replace view public.sales_report_view with (security_invoker=true) as
select id,invoice_no,sale_date,customer_id,customer_name,subtotal,discount,total,paid,due,cost_total,profit,status,void_reason,created_at
from public.sales;

create or replace view public.purchase_report_view with (security_invoker=true) as
select id,supplier_id,supplier_name,purchase_date,total,paid,due,status,note,created_at
from public.purchases;

create or replace view public.return_report_view with (security_invoker=true) as
select r.id,r.sale_id,r.customer_id,r.return_date,r.refund_amount,r.due_adjustment,r.reason,r.status,r.created_at,
       coalesce(i.return_value,0)::numeric(14,2) as return_value,
       coalesce(i.return_cost,0)::numeric(14,2) as return_cost,
       coalesce(i.item_count,0)::bigint as item_count
from public.returns r left join (
 select return_id,sum(qty*unit_price) return_value,sum(qty*unit_cost) return_cost,count(*) item_count
 from public.return_items group by return_id
) i on i.return_id=r.id;

create or replace view public.stock_valuation_view with (security_invoker=true) as
select p.id product_id,p.product_code,p.name,p.barcode,p.category_id,p.status,p.purchase_cost,p.selling_price,p.low_stock_alert,
       coalesce(s.stock,0)::numeric(12,3) stock,
       (coalesce(s.stock,0)*p.purchase_cost)::numeric(14,2) stock_cost_value,
       (coalesce(s.stock,0)*p.selling_price)::numeric(14,2) stock_retail_value,
       (coalesce(s.stock,0)<=0) is_out,
       (coalesce(s.stock,0)>0 and coalesce(s.stock,0)<=p.low_stock_alert) is_low
from public.products p left join public.product_stock s on s.product_id=p.id;

create or replace view public.daily_sales_report with (security_invoker=true) as
select sale_date,count(*) filter(where status='completed')::bigint sales_count,
       coalesce(sum(total) filter(where status='completed'),0)::numeric(14,2) total_sales,
       coalesce(sum(discount) filter(where status='completed'),0)::numeric(14,2) discounts,
       coalesce(sum(paid) filter(where status='completed'),0)::numeric(14,2) paid,
       coalesce(sum(due) filter(where status='completed'),0)::numeric(14,2) due,
       coalesce(sum(profit) filter(where status='completed'),0)::numeric(14,2) profit
from public.sales group by sale_date;

create or replace view public.daily_purchase_report with (security_invoker=true) as
select purchase_date,count(*) filter(where status='received')::bigint purchase_count,
       coalesce(sum(total) filter(where status='received'),0)::numeric(14,2) purchase_total,
       coalesce(sum(paid) filter(where status='received'),0)::numeric(14,2) paid,
       coalesce(sum(due) filter(where status='received'),0)::numeric(14,2) due
from public.purchases group by purchase_date;

create or replace view public.daily_expense_report with (security_invoker=true) as
select expense_date,count(*) filter(where status='active')::bigint expense_count,
       coalesce(sum(amount) filter(where status='active'),0)::numeric(14,2) expense_total
from public.expenses group by expense_date;

create or replace view public.daily_return_report with (security_invoker=true) as
select r.return_date,count(*) filter(where r.status='completed')::bigint return_count,
       coalesce(sum(i.return_value) filter(where r.status='completed'),0)::numeric(14,2) return_value,
       coalesce(sum(r.refund_amount) filter(where r.status='completed'),0)::numeric(14,2) refund,
       coalesce(sum(r.due_adjustment) filter(where r.status='completed'),0)::numeric(14,2) due_adjustment
from public.returns r left join public.return_report_view i on i.id=r.id group by r.return_date;

grant select on public.sales_report_view,public.purchase_report_view,public.return_report_view,
 public.stock_valuation_view,public.daily_sales_report,public.daily_purchase_report,
 public.daily_expense_report,public.daily_return_report to authenticated;
