# JR FASHION POS — Supabase-First Mode

এখন **Supabase হলো মূল ডাটাবেস**। LocalStorage শুধু দ্রুত cache।

## কীভাবে কাজ করে
1. **Page খোলার সময়** (সবার আগে) Supabase `jr_pos_cloud_store` থেকে ডাটা এসে LocalStorage cache আপডেট হয়। শুধু বদলানো key-গুলোই নামে।
2. **Add / Edit** করলে সাথে সাথে Supabase-এ upsert হয়।
3. **Delete** (বা Clear / Reset) করলে সাথে সাথে Supabase থেকে row মুছে যায়।
4. অন্য ডিভাইস বা Supabase dashboard থেকে কিছু মুছলে পরের page load-এ ফোন থেকেও মুছে যায়।
5. **ইন্টারনেট না থাকলে** পরিবর্তন queue-তে জমে (নিচে "Supabase-এ পাঠানো বাকি" লেখা দেখায়) এবং পরের সুযোগে বা পরের page load-এ **আগে Supabase-এ যায়, তারপর** pull হয়। তাই কোনো sale হারায় না।

## প্রথমবার চালালে (migration)
- Supabase **খালি** থাকলে ফোনের সব ডাটা Supabase-এ উঠে যায়।
- Supabase-এ ডাটা থাকলে সেটাই জেতে। শুধু প্রথমবার, ফোনে থাকা কিন্তু Supabase-এ না-থাকা key গুলো Supabase-এ তুলে দেওয়া হয় (যাতে পুরনো ডাটা না হারায়)।
- তবুও নতুন APK ইনস্টলের আগে একটা Full Backup নিয়ে রাখুন।

## ডিভাইস-নিজস্ব key (Supabase-এ যায় না)
`jrSaleCart`, `selectedSaleCustomer`, `jr_selected_printer_v1`, login/PIN session ও auth token।

## সীমাবদ্ধতা
- ডাটা key-value আকারে (যেমন পুরো `jrSales` একটা JSON array) থাকে। দুটি ডিভাইস একসাথে একই key বদলালে **শেষ write জেতে**।
- Page load-এ ডাটা আনা synchronous; ইন্টারনেট খুব ধীর হলে page খুলতে একটু দেরি হতে পারে। Supabase না পেলে ২০ সেকেন্ড পর্যন্ত আবার চেষ্টা করা হয় না এবং local cache ব্যবহার হয়।
- `SUPABASE_JR_POS_ONLINE_SYNC.sql` নতুন করে চালানোর দরকার নেই (select/insert/update/delete policy আগে থেকেই আছে)।
