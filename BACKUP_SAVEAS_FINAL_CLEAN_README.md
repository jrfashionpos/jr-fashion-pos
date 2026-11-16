# JR FASHION POS — FINAL CLEAN BACKUP / RESTORE

এই build-এর **Backup All Data** Android APK-তে চাপলে সরাসরি Android-এর আসল **Save As** screen খুলবে।

### Backup কীভাবে হবে
1. Data Management → **Backup All Data** চাপুন।
2. Android **Save As** screen দেখাবে।
3. আপনি **Downloads, JRPOS অথবা আপনার পছন্দের যেকোনো folder** নির্বাচন করতে পারবেন।
4. প্রয়োজন হলে নতুন folder তৈরি করতে পারবেন।
5. File name ঠিক রেখে **Save** চাপুন।

কোনো hard-coded `/Download/...` path ব্যবহার করা হয়নি। তাই প্রতিবার আপনার পছন্দের জায়গায় backup রাখা যাবে।

### Backup content
- LocalStorage-এর সব key/data একসাথে JSON backup-এ থাকবে।
- Sales, Customers, Due, Due Collection/Payment, Invoice Settings এবং অন্যান্য বর্তমান POS data থাকবে।
- Backup-এর আগে current customer due cache sync করা হবে।

### Restore
Restore All Data থেকে `.json` backup নির্বাচন করলে পুরো LocalStorage backup অনুযায়ী restore হবে এবং app reload হবে।

### Android APK build
```bash
npm install
npx cap add android
npm run android:prepare
npx cap sync android
cd android && ./gradlew assembleDebug
```

`android` folder আগে থেকেই থাকলে:
```bash
npm install
npm run android:prepare
npx cap sync android
cd android && ./gradlew assembleDebug
```

### গুরুত্বপূর্ণ
নতুন APK-তে backup/restore পরীক্ষা করে নিশ্চিত না হওয়া পর্যন্ত পুরোনো APK-এর app data clear বা uninstall করবেন না।
