-- =========================================================
-- JR FASHION POS - ONLINE SYNC DATABASE
-- Run this AFTER the database has been cleaned.
-- Creates ONLY the table required by the LocalStorage sync layer.
-- =========================================================

create table if not exists public.jr_pos_cloud_store (
  instance_id text not null,
  storage_key text not null,
  storage_value text not null,
  updated_at timestamptz not null default now(),
  constraint jr_pos_cloud_store_pkey primary key (instance_id, storage_key)
);

alter table public.jr_pos_cloud_store enable row level security;

-- This build uses one stable shop instance ID.
-- Change the UUID below only if you intentionally create another shop build.

drop policy if exists "jr_pos_cloud_store_select" on public.jr_pos_cloud_store;
drop policy if exists "jr_pos_cloud_store_insert" on public.jr_pos_cloud_store;
drop policy if exists "jr_pos_cloud_store_update" on public.jr_pos_cloud_store;
drop policy if exists "jr_pos_cloud_store_delete" on public.jr_pos_cloud_store;

create policy "jr_pos_cloud_store_select"
on public.jr_pos_cloud_store
for select to anon
using (instance_id = '8dbc71cb-e029-4212-8c38-e076aeae1da3');

create policy "jr_pos_cloud_store_insert"
on public.jr_pos_cloud_store
for insert to anon
with check (instance_id = '8dbc71cb-e029-4212-8c38-e076aeae1da3');

create policy "jr_pos_cloud_store_update"
on public.jr_pos_cloud_store
for update to anon
using (instance_id = '8dbc71cb-e029-4212-8c38-e076aeae1da3')
with check (instance_id = '8dbc71cb-e029-4212-8c38-e076aeae1da3');

create policy "jr_pos_cloud_store_delete"
on public.jr_pos_cloud_store
for delete to anon
using (instance_id = '8dbc71cb-e029-4212-8c38-e076aeae1da3');

grant select, insert, update, delete on public.jr_pos_cloud_store to anon;

-- Verify
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'jr_pos_cloud_store'
order by ordinal_position;
