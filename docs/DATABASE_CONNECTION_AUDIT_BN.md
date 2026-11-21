# JR Fashion POS — বিদ্যমান Database Connection Audit

## গুরুত্বপূর্ণ
- এই সংশোধনে কোনো Supabase table/data মুছা, truncate, reset, বা SQL execute করা হয়নি।
- বিদ্যমান `www/Js/supabase-config.js` থেকে একই URL, Publishable Key এবং stable Instance ID `Js/supabase-config.js`-এ কপি করা হয়েছে; মান পরিবর্তন করা হয়নি।
- `Pages/` এবং root `index.html`-এ বিদ্যমান Supabase config ও online-sync scripts যুক্ত করা হয়েছে, যাতে source/Spck preview কপিও `www/` build-এর মতো একই বিদ্যমান connection ব্যবহার করে।
- `SUPABASE_JR_POS_ONLINE_SYNC.sql` আবার চালানোর দরকার নেই যদি `jr_pos_cloud_store` table ও policy আগে থেকেই ঠিকভাবে থাকে। এই SQL নিজে চালানো হয়নি।

## অডিটে পাওয়া বিষয়
- `www/Pages/*.html`-এ Supabase config ও online-sync script ছিল।
- root `Pages/*.html`-এ ওই script-দুটি ছিল না, এবং root `Js/supabase-config.js` অনুপস্থিত ছিল। তাই source copy-তে cloud sync সক্রিয় না হওয়ার ঝুঁকি ছিল।
- `www/index.html`-এ sync wiring ছিল, root `index.html`-এ ছিল না।

## যা এখনও লাইভে যাচাই করা হয়নি
- এই পরিবেশ থেকে Supabase endpoint-এ live read/write পরীক্ষা করা হয়নি।
- বাস্তব Android APK-তে network permission, live cloud sync, offline queue, multi-device conflict, Backup/Restore এবং Due Collection end-to-end পরীক্ষা করা হয়নি।
- Sync code cloud data pull-এর সময় একই key-এর local value overwrite করতে পারে; তাই নতুন build ইনস্টল/ব্যবহারের আগে আলাদা backup রাখা উচিত।

## ডেটা সুরক্ষা
এই build-এ LocalStorage এখনও app runtime store; Supabase cloud copy হিসেবে ব্যবহৃত হয়। Cloud-এর `anon` access policy-তে stable instance ID ব্যবহৃত হচ্ছে। বাস্তব কাস্টমার ডেটার জন্য authenticated user/tenant-based RLS অধিক নিরাপদ। এই audit-এ বিদ্যমান policy পরিবর্তন করা হয়নি।
