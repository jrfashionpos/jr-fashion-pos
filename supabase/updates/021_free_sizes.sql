-- FILE: supabase/updates/021_free_sizes.sql
-- PURPOSE: The owner types any sizes. DEPENDS ON: 013. Safe to run more than once.
begin;

alter table public.online_products drop constraint if exists online_sizes_match;
alter table public.online_products drop constraint if exists online_products_size_type_check;
update public.online_products set size_type = 'none' where cardinality(sizes) = 0 and size_type <> 'none';
alter table public.online_products add constraint online_products_size_type_check
  check (size_type in ('none','shirt','pant','custom'));
alter table public.online_products add constraint online_sizes_match check (
  (size_type = 'none') = (cardinality(sizes) = 0)
  and cardinality(sizes) <= 30 and array_position(sizes, '') is null);

commit;
