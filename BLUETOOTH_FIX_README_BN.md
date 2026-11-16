# Bluetooth প্রিন্টার ফিক্স

## কী ভাঙা ছিল
1. `Pages/printer-settings.html`-এ কোনো JS লোড হতো না, তাই Search / Connect / Test বাটন কাজ করত না। প্রিন্টার বাছাই `jr_selected_printer_v1`-এ কোথাও সেভ হতো না। ফলে Label Print সবসময় চুপচাপ ব্রাউজার `window.print()`-এ চলে যেত।
2. `Js/products.js`-এ TSPL কমান্ড জোড়া লাগানো হতো `"\\r\\n"` দিয়ে (আসল লাইন-ব্রেক নয়, লেখা `\r\n`)। ফলে প্রিন্টার পুরো কমান্ড একটা লাইন হিসেবে পেত। এটা এখন `"\r\n"`।
3. `www/Js/products.js`-এ regex দুইবার escape করা ছিল (`\\x20`, `\\d`)। ফলে ছোট হাতের অক্ষর `?` হয়ে যেত। এখন ঠিক।
4. Printer পেজে বাটনের স্টাইল ছিল না। `Css/shared-shell-page.css`-এ যোগ হয়েছে।

## নতুন / বদলানো ফাইল
- নতুন: `Js/printer-settings.js` (এবং `www/Js/`-এ কপি)
- বদল: `Pages/printer-settings.html`, `www/Pages/printer-settings.html`
- বদল: `Js/products.js`, `www/Js/products.js`, `Css/shared-shell-page.css`, `www/Css/shared-shell-page.css`
- বদল: `android-native/.../MP58TConnectionService.java` (secure → insecure → channel-1 তিন রকম connect, ২ বার চেষ্টা, Pair চেক, ৫১২ বাইট করে লেখা)
- বদল: `android-native/.../MP58TPrinterPlugin.java` (প্রিন্টার বন্ধ হয়ে আবার চালু হলে একবার নিজে reconnect করে আবার পাঠায়)

## Build
`npm install` → `npm run android:build` (Android Studio/SDK আছে এমন কম্পিউটারে)।
APK ইনস্টলের পর: ফোনে প্রিন্টার Pair করুন → Printer Settings → Search → প্রিন্টার বাছুন → Connect → Print Test Label।
Android 12+ হলে "Nearby devices" permission Allow করুন।

## সীমাবদ্ধতা
এই পরিবেশে Android SDK/ডিভাইস নেই, তাই APK build বা আসল প্রিন্টারে পরীক্ষা করা হয়নি। JS-এর syntax চেক করা হয়েছে, Java কোড হাতে পর্যালোচনা করা হয়েছে।

## GitHub Pages + APK (হাইব্রিড)
- `capacitor.config.json`-এ `server.url` = `https://jrpos662.github.io/jr-fashion-pos/`। অ্যাপ পেজ লোড করে GitHub Pages থেকে, তাই CSS/JS/HTML বদলে push করলেই অ্যাপে আপডেট আসে।
- নতুন APK শুধু লাগবে যখন `android-native/` (Java), `capacitor.config.json` বা `package.json` বদলাবে। GitHub Actions → Build Android APK।
- প্রিন্টার bridge এখন সাধারণ `Js/native-printer.js` (কোনো bundler/npm প্লাগইন লাগে না), তাই GitHub Pages-এ সরাসরি চলে।
