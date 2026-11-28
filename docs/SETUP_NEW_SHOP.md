# নতুন দোকান চালু করার ধাপ
1. supabase.com-এ দোকানের জন্য নতুন Project খুলুন।
2. Project Settings -> API থেকে **Project URL** ও **Publishable (anon) key** কপি করুন (service_role/secret key কাউকে দেবেন না)।
3. SQL Editor -> New query -> `supabase/setup/JR_POS_SETUP.sql` পুরোটা Paste করে **Run**। শুধু এই একটি ফাইল; `supabase/updates/` ফোল্ডারের কোনো ফাইল নতুন Project-এ চালাবেন না।
4. Supabase -> Authentication -> Sign In / Providers -> Email: সহজ করতে **Confirm email বন্ধ** করুন (না করলে সাইন-আপের পর ইমেইলের লিংকে ক্লিক করতে হবে)।
5. অ্যাপ খুলে Setup স্ক্রিনে URL ও Publishable key বসান, তারপর "Create owner" দিয়ে অ্যাকাউন্ট খুলুন: প্রথম অ্যাকাউন্টই দোকানের মালিক।
5a. মালিক হয়ে গেলে Supabase -> Authentication -> "Allow new users to sign up" **বন্ধ** করুন (নিরাপত্তার জন্য)।
6. Settings-এ দোকানের নাম, লেবেলের নাম ও Cost Code Mapping ঠিক করুন।

## ঐচ্ছিক: সব ব্রাউজার/ফোনে বারবার URL ও Key না বসানো
`public/js/shop-config.js` ফাইলে দোকানের **Project URL** ও **Publishable key** বসিয়ে দিন (কেবল সেই দোকানের নিজস্ব Private কপিতে)।
তখন অ্যাপ যেকোনো ব্রাউজারে বা APK-তে সরাসরি Login স্ক্রিন খুলবে। ফাঁকা রাখলে আগের মতো Setup স্ক্রিন আসবে।
- Publishable key এমনিতেই পাবলিক, কিন্তু মালিকের লগইন ছাড়া কিছু করা যায় না।
- Secret / service_role key কখনো বসাবেন না; অ্যাপ সেটা মানে না।
- একই টেমপ্লেট বহু দোকানে দিলে এই ফাইলটা ফাঁকা রেখে দিন।
