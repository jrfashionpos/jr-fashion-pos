-- FILE: supabase/updates/005_purchases_dues.sql
-- PURPOSE: Due Management (receive customer payment, pay supplier, cancel payment). Phase 6, schema 1.12.0.
-- Already included in setup/JR_POS_SETUP.sql. Run this file ONLY on a shop whose database was set up with 1.11.0.
-- Safe to run more than once.

-- ---------------------------------------------------------------------
-- 13i. DUE MANAGEMENT (v1.12.0): receive customer payment, pay supplier.
--      Every payment is ONE row in due_payments (the receipt / voucher) plus
--      ONE ledger entry (customer 'collection' / supplier 'payment', negative
--      amount). Paying more than the current due is refused. A saved payment
--      is never edited or deleted: void_due_payment() cancels it with a reason
--      (a reversing ledger entry is added; the original stays visible).
-- ---------------------------------------------------------------------
alter table public.settings add column if not exists receipt_next bigint   not null default 1 check (receipt_next > 0);
alter table public.settings add column if not exists receipt_pad  smallint not null default 4 check (receipt_pad between 1 and 10);

create table if not exists public.due_payments (
  id              uuid primary key default gen_random_uuid(),
  receipt_no      text not null,
  party_type      text not null check (party_type in ('customer','supplier')),
  customer_id     uuid references public.customers (id) on delete restrict,
  supplier_id     uuid references public.suppliers (id) on delete restrict,
  party_name      text not null,
  amount          numeric(14,2) not null check (amount > 0),
  method          text not null default 'cash' check (method in ('cash','bkash','nagad','card','bank','other')),
  reference       text,
  note            text,
  pay_date        date not null default current_date,
  due_before      numeric(14,2) not null,
  due_after       numeric(14,2) not null,
  status          text not null default 'completed' check (status in ('completed','voided')),
  void_reason     text,
  voided_at       timestamptz,
  idempotency_key text,
  created_at      timestamptz not null default now(),
  check ((party_type = 'customer' and customer_id is not null and supplier_id is null)
      or (party_type = 'supplier' and supplier_id is not null and customer_id is null))
);
create unique index if not exists due_payments_no_uq   on public.due_payments (receipt_no);
create unique index if not exists due_payments_idem_uq on public.due_payments (idempotency_key) where idempotency_key is not null;
create index if not exists due_payments_customer_idx on public.due_payments (customer_id, pay_date);
create index if not exists due_payments_supplier_idx on public.due_payments (supplier_id, pay_date);
create index if not exists due_payments_date_idx     on public.due_payments (pay_date);

create or replace function public.guard_due_payments()
returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('jr.due_internal', true), '') = 'on'
     or coalesce(current_setting('jr.allow_restore', true), '') = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  raise exception 'Payments cannot be changed or deleted directly. Use Cancel payment.';
end;
$$;
drop trigger if exists trg_due_payments_guard on public.due_payments;
create trigger trg_due_payments_guard before update or delete on public.due_payments
  for each row execute function public.guard_due_payments();

alter table public.due_payments enable row level security;
drop policy if exists owner_all on public.due_payments;
create policy owner_all on public.due_payments for all to authenticated
  using (public.is_owner()) with check (public.is_owner());
grant select, insert, update, delete on public.due_payments to authenticated;
revoke all on public.due_payments from anon;

-- Payload: { idempotency_key, party_type 'customer'|'supplier', party_id, amount, method, reference, note, pay_date|null }
create or replace function public.post_due_payment(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  today   date := (now() at time zone 'Asia/Dhaka')::date;
  v_key   text := nullif(btrim(coalesce(p->>'idempotency_key', '')), '');
  v_type  text := p->>'party_type';
  v_id    uuid := nullif(p->>'party_id', '')::uuid;
  v_amt   numeric;
  v_method text := coalesce(nullif(btrim(coalesce(p->>'method', '')), ''), 'cash');
  v_date  date := coalesce(nullif(p->>'pay_date', '')::date, today);
  v_ref   text := nullif(btrim(coalesce(p->>'reference', '')), '');
  v_note  text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_old   public.due_payments;
  v_name  text; v_before numeric; v_after numeric; v_no text; v_n text; s public.settings%rowtype;
  v_row   uuid := gen_random_uuid();
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  if v_type not in ('customer', 'supplier') then raise exception 'Unknown payment type'; end if;
  if v_id is null then raise exception 'Choose who the payment is for'; end if;
  if v_method not in ('cash','bkash','nagad','card','bank','other') then raise exception 'Unknown payment method'; end if;
  begin v_amt := (p->>'amount')::numeric; exception when others then v_amt := null; end;
  if v_amt is null or v_amt <= 0 then raise exception 'Amount must be more than zero'; end if;
  if v_amt <> round(v_amt, 2) then raise exception 'Amount can have at most 2 decimal places'; end if;
  if v_amt > 99999999 then raise exception 'Amount is too large'; end if;
  if v_date > today then raise exception 'Date cannot be in the future'; end if;
  if v_ref is not null and char_length(v_ref) > 60 then raise exception 'Reference is too long'; end if;
  if v_note is not null and char_length(v_note) > 200 then raise exception 'Note is too long (200 letters at most)'; end if;

  if v_key is not null then
    select * into v_old from public.due_payments where idempotency_key = v_key;
    if found then
      return jsonb_build_object('payment_id', v_old.id, 'receipt_no', v_old.receipt_no, 'amount', v_old.amount,
                                'due_before', v_old.due_before, 'due_after', v_old.due_after, 'duplicate', true);
    end if;
  end if;

  if v_type = 'customer' then
    select name into v_name from public.customers where id = v_id for update;
    if not found then raise exception 'Customer not found'; end if;
    select coalesce(sum(amount), 0) into v_before from public.customer_ledger where customer_id = v_id;
  else
    select name into v_name from public.suppliers where id = v_id for update;
    if not found then raise exception 'Supplier not found'; end if;
    select coalesce(sum(amount), 0) into v_before from public.supplier_ledger where supplier_id = v_id;
  end if;
  if v_before <= 0 then raise exception '% has no due', v_name; end if;
  if v_amt > v_before then raise exception 'Amount is more than the current due (%)', to_char(v_before, 'FM999,999,990.00'); end if;
  v_after := v_before - v_amt;

  update public.settings set receipt_next = receipt_next + 1 where id = 1 returning * into s;
  v_n  := (s.receipt_next - 1)::text;
  v_no := case when v_type = 'customer' then 'RCV-' else 'PAY-' end
          || case when length(v_n) >= s.receipt_pad then v_n else lpad(v_n, s.receipt_pad, '0') end;

  perform set_config('jr.due_internal', 'on', true);
  insert into public.due_payments (id, receipt_no, party_type, customer_id, supplier_id, party_name, amount, method,
                                   reference, note, pay_date, due_before, due_after, idempotency_key)
  values (v_row, v_no, v_type, case when v_type = 'customer' then v_id end, case when v_type = 'supplier' then v_id end,
          v_name, v_amt, v_method, v_ref, v_note, v_date, v_before, v_after, v_key);

  if v_type = 'customer' then
    insert into public.customer_ledger (customer_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (v_id, 'collection', -v_amt, v_date, 'due_payment', v_row, v_no || ' · ' || v_method);
  else
    insert into public.supplier_ledger (supplier_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (v_id, 'payment', -v_amt, v_date, 'due_payment', v_row, v_no || ' · ' || v_method);
  end if;
  perform set_config('jr.due_internal', 'off', true);

  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'due_payment.' || v_type, 'due_payments', v_row::text,
          jsonb_build_object('receipt_no', v_no, 'amount', v_amt, 'method', v_method, 'due_before', v_before, 'due_after', v_after));

  return jsonb_build_object('payment_id', v_row, 'receipt_no', v_no, 'amount', v_amt,
                            'due_before', v_before, 'due_after', v_after, 'duplicate', false);
end;
$$;

create or replace function public.void_due_payment(p_payment_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  pay      public.due_payments;
  v_reason text := btrim(coalesce(p_reason, ''));
  today    date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if not public.is_owner() then raise exception 'Not allowed'; end if;
  if char_length(v_reason) < 3 then raise exception 'A reason is required (at least 3 letters)'; end if;
  if char_length(v_reason) > 200 then raise exception 'The reason is too long (200 letters at most)'; end if;
  select * into pay from public.due_payments where id = p_payment_id for update;
  if not found then raise exception 'Payment not found'; end if;
  if pay.status = 'voided' then raise exception 'This payment is already cancelled'; end if;

  perform set_config('jr.due_internal', 'on', true);
  if pay.party_type = 'customer' then
    perform 1 from public.customers where id = pay.customer_id for update;
    insert into public.customer_ledger (customer_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (pay.customer_id, 'adjustment', pay.amount, today, 'due_payment', pay.id, 'Cancelled ' || pay.receipt_no);
  else
    perform 1 from public.suppliers where id = pay.supplier_id for update;
    -- entry_type stays 'payment' (positive) so supplier_list.paid nets the cancelled payment out
    insert into public.supplier_ledger (supplier_id, entry_type, amount, entry_date, ref_type, ref_id, note)
    values (pay.supplier_id, 'payment', pay.amount, today, 'due_payment', pay.id, 'Cancelled ' || pay.receipt_no);
  end if;
  update public.due_payments set status = 'voided', void_reason = v_reason, voided_at = now() where id = p_payment_id;
  perform set_config('jr.due_internal', 'off', true);

  insert into public.audit_logs (actor, action, entity, entity_id, details)
  values (auth.uid(), 'due_payment.void', 'due_payments', p_payment_id::text,
          jsonb_build_object('receipt_no', pay.receipt_no, 'amount', pay.amount, 'reason', v_reason));
  return jsonb_build_object('payment_id', p_payment_id, 'receipt_no', pay.receipt_no, 'amount', pay.amount);
end;
$$;

revoke all on function public.post_due_payment(jsonb) from public, anon;
revoke all on function public.void_due_payment(uuid, text) from public, anon;
grant execute on function public.post_due_payment(jsonb) to authenticated;
grant execute on function public.void_due_payment(uuid, text) to authenticated;

-- only ever RAISE the version (running an older update later must not lower it)
update public.app_meta set value = '1.12.0' where key = 'schema_version'
  and string_to_array(value, '.')::int[] < string_to_array('1.12.0', '.')::int[];
