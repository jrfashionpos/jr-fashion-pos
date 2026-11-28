
-- FILE: supabase/updates/024_clean_null_text.sql
-- Cleans text values saved as "null" / "nullnull" in courier settlements and order notes,
-- and stops them from being saved again.

begin;

update public.courier_settlements
   set reference = null
 where reference is not null
   and lower(btrim(reference)) in ('', 'null', 'nullnull', 'undefined', 'nan');

update public.courier_settlements
   set note = null
 where note is not null
   and lower(btrim(note)) in ('', 'null', 'nullnull', 'undefined', 'nan');

update public.online_orders
   set note = null
 where note is not null
   and lower(btrim(note)) in ('', 'null', 'nullnull', 'undefined', 'nan');

create or replace function public.normalize_settlement_text()
returns trigger
language plpgsql
as $$
begin
  if new.reference is not null
     and lower(btrim(new.reference)) in ('', 'null', 'nullnull', 'undefined', 'nan') then
    new.reference := null;
  end if;

  if new.note is not null
     and lower(btrim(new.note)) in ('', 'null', 'nullnull', 'undefined', 'nan') then
    new.note := null;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_normalize_settlement_text on public.courier_settlements;

create trigger trg_normalize_settlement_text
before insert or update on public.courier_settlements
for each row
execute function public.normalize_settlement_text();

commit;
