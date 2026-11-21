-- =========================================================
-- JR FASHION POS - ONLINE SYNC DATABASE (সুরক্ষিত সংস্করণ)
-- শুধু লগইন করা (authenticated) ইউজার ডাটা পড়তে/লিখতে পারবে।
-- আগের "anon" খোলা access বন্ধ করা হয়েছে।
-- বিদ্যমান ডাটা মুছবে না — আবার চালানো নিরাপদ।
--
-- চালানোর আগে অবশ্যই:
--   1) Supabase > Authentication > Users থেকে দোকান-মালিকের ইউজার বানান
--   2) Authentication > Sign In / Providers > "Allow new users to sign up" বন্ধ করুন
--   3) নতুন APK ইনস্টল করে একবার লগইন করে নিন (পুরনো APK এই SQL-এর পর sync করতে পারবে না)
-- =========================================================

create table if not exists public.jr_pos_cloud_store (
  instance_id text not null,
  storage_key text not null,
  storage_value text not null,
  updated_at timestamptz not null default now(),
  constraint jr_pos_cloud_store_pkey primary key (instance_id, storage_key)
);

alter table public.jr_pos_cloud_store enable row level security;

-- পুরনো সব policy মুছুন (anon সহ)
drop policy if exists "jr_pos_cloud_store_select" on public.jr_pos_cloud_store;
drop policy if exists "jr_pos_cloud_store_insert" on public.jr_pos_cloud_store;
drop policy if exists "jr_pos_cloud_store_update" on public.jr_pos_cloud_store;
drop policy if exists "jr_pos_cloud_store_delete" on public.jr_pos_cloud_store;
drop policy if exists "jr_pos_cloud_store_auth_all" on public.jr_pos_cloud_store;

revoke all on public.jr_pos_cloud_store from anon;

-- শুধু লগইন করা ইউজার, শুধু এই দোকানের instance_id।
create policy "jr_pos_cloud_store_auth_all"
on public.jr_pos_cloud_store
for all to authenticated
using (instance_id = '8dbc71cb-e029-4212-8c38-e076aeae1da3')
with check (instance_id = '8dbc71cb-e029-4212-8c38-e076aeae1da3');

-- (ঐচ্ছিক, আরও কড়া) শুধু নির্দিষ্ট ইমেইল: উপরের policy মুছে এটা চালান
-- create policy "jr_pos_cloud_store_owner_only" on public.jr_pos_cloud_store
-- for all to authenticated
-- using (instance_id = '8dbc71cb-e029-4212-8c38-e076aeae1da3' and (auth.jwt() ->> 'email') = 'আপনার-ইমেইল@example.com')
-- with check (instance_id = '8dbc71cb-e029-4212-8c38-e076aeae1da3' and (auth.jwt() ->> 'email') = 'আপনার-ইমেইল@example.com');

grant select, insert, update, delete on public.jr_pos_cloud_store to authenticated;

-- Verify
select policyname, roles, cmd from pg_policies where tablename = 'jr_pos_cloud_store';
