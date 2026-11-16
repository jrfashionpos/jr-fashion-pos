# JR FASHION POS — Backup + Restore (Save As)

এই build-এ **Backup All Data** চাপলে Android-এর আসল **Save As** screen খুলবে।

### Backup করার নিয়ম
1. Data Management → **Backup All Data** চাপুন।
2. Android-এর Save As screen খুলবে।
3. এখানে **Downloads / JRPOS / আপনার পছন্দের যেকোনো folder** নির্বাচন করুন।
4. চাইলে নতুন folder তৈরি করুন।
5. File name দেখে **Save** চাপুন।

অ্যাপ কোনো নির্দিষ্ট hard-coded folder-এ backup জোর করে রাখবে না। প্রতিবার আপনি নিজে destination বেছে নিতে পারবেন।

Backup file হলো JSON এবং LocalStorage-এর সব data একই backup-এর মধ্যে রাখা হয়।

### APK build
```bash
npm install
npx cap add android
npm run android:prepare
npx cap sync android
cd android && ./gradlew assembleDebug
```

`android` folder আগে থেকেই থাকলে `npx cap add android` আবার চালানোর দরকার নেই; শুধু:
```bash
npm install
npm run android:prepare
npx cap sync android
cd android && ./gradlew assembleDebug
```

### গুরুত্বপূর্ণ
পুরোনো APK uninstall বা Clear Data করবেন না যতক্ষণ না নতুন APK-তে backup/restore পরীক্ষা করে নিশ্চিত হচ্ছেন।
