# JR FASHION POS — Backup Save As Fixed V2

এই ZIP-এ Backup All Data ঠিক করা হয়েছে।

## Backup flow
Data Management → Backup All Data → Android-এর আসল **Save As** screen → Downloads/JRPOS/যেকোনো folder নির্বাচন → Save।

Backup একটি `.json` file তৈরি করবে এবং আপনার পছন্দের folder-এ সরাসরি save হবে।

## গুরুত্বপূর্ণ build ধাপ
প্রথমবার:
```bash
npm install
npx cap add android
npm run android:prepare
npx cap sync android
cd android && ./gradlew assembleDebug
```

পরেরবার `android` folder থাকলে:
```bash
npm install
npm run android:prepare
npx cap sync android
cd android && ./gradlew assembleDebug
```

APK:
```text
android/app/build/outputs/apk/debug/app-debug.apk
```

`npm run android:prepare` ধাপটি অবশ্যই চালাতে হবে—এটাই Android-এর native Save As bridge বসায়।

Restore All Data আগের মতো `.json` backup file নির্বাচন করে পুরো LocalStorage restore করবে।
