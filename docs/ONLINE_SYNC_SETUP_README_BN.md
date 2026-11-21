# JR FASHION POS — Online Sync Setup

এই build-এ POS-এর LocalStorage runtime হিসেবে অপরিবর্তিত থাকে এবং Supabase-এর `jr_pos_cloud_store` table-এ Cloud copy রাখা হয়।

## Supabase

Project URL:
`https://hlltfyclvznkxspbpbii.supabase.co`

Publishable Key: `www/Js/supabase-config.js`-এ সেট করা আছে।

## Database

`SUPABASE_JR_POS_ONLINE_SYNC.sql` একবার Supabase SQL Editor-এ চালাতে হবে। এতে শুধু `jr_pos_cloud_store` table ও প্রয়োজনীয় RLS policy তৈরি হবে।

## Sync behaviour

- Internet না থাকলে POS আগের মতো LocalStorage-এ চলবে।
- Cloud empty হলে ফোনের বর্তমান LocalStorage প্রথমে Cloud-এ upload হবে।
- Cloud-এ data থাকলে সেই Cloud snapshot ফোনে restore হবে।
- LocalStorage `setItem`, `removeItem`, `clear` পরিবর্তনগুলো Cloud-এ queue হয়ে sync হবে।
- App নতুন করে install/নতুন ফোনে চালালে একই stable instance ID দিয়ে Cloud data restore হবে।
- PIN/password/auth-token ধরনের key Cloud-এ পাঠানো হয় না।
- কোনো external Supabase CDN দরকার নেই; sync সরাসরি Supabase REST API দিয়ে হয়।

## গুরুত্বপূর্ণ

এই build একটি নির্দিষ্ট shop instance ID ব্যবহার করে। একই দোকানের APK/device-গুলো একই Cloud dataset ব্যবহার করবে।
