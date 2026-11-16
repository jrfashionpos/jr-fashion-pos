# JR FASHION POS — Integrated Products, Stock & Thermal Printer

এই ZIP-এ `JRFASHION_POS_products_barcode_stock.zip`-এর POS সোর্সকে মূল ভিত্তি হিসেবে রাখা হয়েছে। `JR_BARCODE_GENERATOR.zip` থেকে MP58T Bluetooth Classic SPP Native Plugin, Connection Service, permission flow, printer discovery এবং 38×25 mm TSPL label command pattern নেওয়া হয়েছে। Barcode Generator-এর আলাদা অ্যাপ/ডেটাবেজ পরিবর্তন করা হয়নি।

## নতুনভাবে যুক্ত

1. নতুন Product-এর জন্য ধারাবাহিক Numeric Product Code: 1001, 1002, 1003...
2. নতুন Product-এ Barcode field খালি না রেখে default-এ Product Code-ই Barcode হবে; প্রয়োজন হলে আলাদা Barcode লিখতে পারবেন।
3. Product Code ও Barcode Product List-এ দেখা যাবে। Sale barcode lookup-এ Product Code এবং Barcode—দুটিই গ্রহণ করা হবে।
4. একই Buying Code / ক্রয়মূল্য একাধিক পণ্যে ব্যবহার করা যাবে; Buying Code-কে unique করা হয়নি।
5. Stock Overview-তে বর্তমান স্টকের ক্রয়মূল্য এবং সম্ভাব্য বিক্রয়মূল্য দেখাবে:
   - Stock purchase value = current stock × buying price
   - Potential sales value = current stock × selling price
6. Products পেজ এবং Dashboard Quick Menu-তে Printer Settings।
7. MP58T Bluetooth Native Plugin + foreground connection service; AndroidFileSaver Backup Save As bridge-ও রাখা হয়েছে।
8. Barcode label native print path-এ 38×25 mm TSPL command ব্যবহার করে। Printer select করে Connect করতে হবে।

## গুরুত্বপূর্ণ আচরণ

- Product Code স্থায়ী; Product edit করলে বদলায় না।
- নতুন Product যোগ হলেই Product Code sequence পরের সংখ্যায় যায়।
- একই Product পুনরায় stock-in করলে আগের Product Code/Barcode-ই থাকে।
- পুরোনো পণ্যে আগে থেকেই Barcode থাকলে সেটি অক্ষত থাকবে; পুরোনো পণ্যের জন্য Product Code স্বয়ংক্রিয়ভাবে backfill হবে।
- নতুন Product-এর default Barcode তার Product Code।
- Custom Barcode দিলে সেটি duplicate হলে validation error দেখাবে। Product Code আলাদাভাবে unique sequence থেকে তৈরি হয়।
- Existing `buyingCode` (R/A/S/E/L price code) logic অক্ষত রাখা হয়েছে, এবং একই buying price/code একাধিক পণ্যে ব্যবহার করা যাবে।
- Stock valuation হলো বর্তমান stock quantity × saved buying/selling price; এটি estimate, purchase ledger-এর weighted-average costing নয়।

## Android Build (Termux)

এই ZIP extract করে `merge_latest` folder-এ যান:

```bash
cd ~/JRFASHION_POS_THERMAL_INTEGRATED/merge_latest
npm install
npm run android:build
```

Build script প্রয়োজন হলে Android project add করবে, AndroidFileSaver + MP58T plugin/service copy/register করবে, permission manifest update করবে, Capacitor sync করবে এবং Debug APK build করবে।

APK:
`android/app/build/outputs/apk/debug/app-debug.apk`

প্রথমবার:
1. Android Settings > Bluetooth-এ MP 58T pair করুন।
2. APK install করে Printer Settings খুলুন।
3. Search Paired Printers > Select > Connect।
4. Test Label print করুন।
5. Products > Label > Print থেকে 38×25 mm label পাঠান।

## সীমাবদ্ধতা / যাচাই

- Native direct print integration এখানে MP58T Bluetooth Classic SPP / TSPL label path-এর জন্য। অন্য printer model বা ESC/POS-only printer-এ একই label command কাজ করবে—এমন নিশ্চয়তা নেই।
- Invoice page-এর আগের browser `window.print()` আচরণ রাখা হয়েছে; এই সংস্করণে Invoice-কে native Bluetooth raw print-এ রূপান্তর করা হয়নি। Android print dialog / system print service থাকলে সেখান থেকে thermal printer বেছে নিতে হবে।
- APK build এবং বাস্তব প্রিন্টার দিয়ে কাগজ বের হওয়ার পরীক্ষা এই পরিবেশে করা হয়নি। Build করে বাস্তব MP58T-তে Test Label দিয়ে যাচাই করতে হবে।
- Existing app uses localStorage + existing online sync. নতুন Product Code-ও সেই `jrProducts` record-এ সংরক্ষিত হয়।
