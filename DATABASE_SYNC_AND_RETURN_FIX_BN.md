# JR Fashion POS — Database Namespace & Sales Return Fix

## Changes
- JR POS Supabase URL remains `https://hlltfyclvznkxspbpbii.supabase.co`.
- Existing `JR_POS_INSTANCE_ID` is preserved to avoid making current POS cloud records appear missing.
- `mosque_`, `mosque-`, and `mosquemanagement_` LocalStorage keys are excluded from JR POS sync, backup, restore, and reset operations.
- Cloud Mosque-prefixed rows are ignored when cloud data is pulled into POS. Existing cloud rows are not deleted.
- Added Sales Return and Return History pages, return calculation core, CSS, JS, and dashboard shortcuts. Return data uses `jrSalesReturns`.
- Updated both root source and `www/` web build copies.

## Before production use
1. Back up JR POS data and export the current Supabase table.
2. Deploy the project, then test on a test device: sale sync, return sync, return history, backup/restore, offline use.
3. Do not run destructive SQL to remove Mosque rows until their owning app/project is confirmed.
4. This package cannot change the live Supabase project automatically. SQL/RLS authorization still needs review. A static instance ID plus an anon/publishable key is not strong user authentication.

## Sales Return
Open Dashboard → Sales Return, search by invoice/customer/mobile/product, select the sale, and enter return quantity/reason. Use Return History to review saved records.
