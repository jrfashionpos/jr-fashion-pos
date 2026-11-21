# JR Fashion POS

দোকানের POS অ্যাপ (HTML/CSS/JS + Capacitor Android)। বিক্রি, রিটার্ন, বাকি, ক্রয়, খরচ, রিপোর্ট, ইনভয়েস, MP58T ব্লুটুথ প্রিন্টার ও Supabase ক্লাউড sync।

## ফোল্ডার
- `index.html`, `Pages/`, `Css/`, `Js/`, `Assets/` — মূল সোর্স (এখানে এডিট করুন)
- `www/` — APK-তে যে কপি ঢোকে (`npm run sync:www` দিয়ে মূল সোর্স থেকে তৈরি হয়)
- `android-native/` — প্রিন্টার ও ফাইল-সেভ Java কোড
- `docs/` — সব README ও নির্দেশনা
- `SUPABASE_JR_POS_ONLINE_SYNC.sql` — ক্লাউড টেবিল

## APK বানানো
```
npm run android:build     # নিজেই আগে sync:www চালায়
```
APK: `android/app/build/outputs/apk/debug/app-debug.apk`
Termux-এ: `docs/BUILD_APK_TERMUX.txt`

## GitHub-এ আপলোড
ZIP খুলে `jr-fashion-pos-main` ফোল্ডারের **ভেতরের সব ফাইল** (লুকানো `.github` ও `.gitignore` সহ) রিপোজিটরির মূলে আপলোড করুন, যাতে `package.json` মূলে থাকে।
Cloudflare সংযুক্ত থাকলে আপলোডের পর নিজে ডেপ্লয় হয় এবং APK-র অ্যাপ নিজে আপডেট হয় (APK `capacitor.config.json`-এর `server.url` থেকে লোড করে)।
শুধু APK নতুন করে বানাতে হলে: Actions → "Build Android APK" → Run workflow → শেষে `JR-POS-debug-apk` ডাউনলোড করে WhatsApp-এ পাঠান।

## নিরাপত্তা
- PIN এখন salt+hash করে সেভ হয় (`Js/pin-hash.js`)। পুরনো PIN প্রথমবার চালুতে স্বয়ংক্রিয় রূপান্তর হয়।
- Supabase লগইন + ডাটাবেস লক (প্রথমবার ইমেইল/পাসওয়ার্ড, এরপর PIN): `docs/SUPABASE_LOGIN_SETUP_BN.md`
