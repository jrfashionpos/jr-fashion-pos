-- Task 23: Expense Management extension. Run after JR_POS_SETUP.sql.
alter table public.expenses add column if not exists payment_method text not null default 'cash';
alter table public.expenses add column if not exists reference text;
alter table public.expenses add column if not exists void_reason text;
alter table public.expenses add column if not exists voided_at timestamptz;
alter table public.expenses drop constraint if exists expenses_payment_method_check;
alter table public.expenses add constraint expenses_payment_method_check check (payment_method in ('cash','bkash','nagad','bank','card','other'));

create or replace function public.void_expense(p_expense_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare e public.expenses%rowtype; reason text;
begin
 if not public.is_owner() then raise exception 'Owner access required'; end if;
 reason:=btrim(coalesce(p_reason,'')); if length(reason)<3 or length(reason)>200 then raise exception 'Cancellation reason must be 3-200 characters'; end if;
 select * into e from public.expenses where id=p_expense_id for update;
 if not found then raise exception 'Expense not found'; end if;
 if e.status='voided' then raise exception 'Expense already cancelled'; end if;
 update public.expenses set status='voided',void_reason=reason,voided_at=now() where id=e.id;
 insert into public.audit_logs(actor,action,entity,entity_id,details) values(auth.uid(),'void_expense','expenses',e.id::text,jsonb_build_object('amount',e.amount,'title',e.title,'reason',reason));
 return jsonb_build_object('id',e.id,'status','voided','amount',e.amount);
end $$;
revoke all on function public.void_expense(uuid,text) from public,anon;
grant execute on function public.void_expense(uuid,text) to authenticated;

-- Rebuild the view (it holds no data) so a changed column order cannot cause an error.
drop view if exists public.expenses_view;
create or replace view public.expenses_view with (security_invoker=true) as
select e.*,c.name as category_name from public.expenses e left join public.expense_categories c on c.id=e.category_id;
grant select on public.expenses_view to authenticated;

-- only ever RAISE the version (running an older update later must not lower it)
update public.app_meta set value = '1.14.0' where key = 'schema_version'
  and string_to_array(value, '.')::int[] < string_to_array('1.14.0', '.')::int[];
