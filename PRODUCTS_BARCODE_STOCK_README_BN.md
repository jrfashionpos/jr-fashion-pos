# Products, Barcode ও Stock

- প্রতিটি নতুন পণ্যে ধারাবাহিক Numeric Product Code তৈরি হয়: 1001, 1002, 1003...
- Product Code স্থায়ী; পণ্য edit বা delete করলেও পরের কোড পুনরায় ব্যবহার হয় না (`jrProductCodeSequence`)।
- নতুন পণ্যের default Barcode তার Product Code। চাইলে আলাদা Barcode দেওয়া যায়।
- Barcode এবং Product Code—দুটো দিয়েই Sale পেজে পণ্য খোঁজা/স্ক্যান করা যায়।
- একই Buying Code / একই ক্রয়মূল্য একাধিক পণ্যে ব্যবহার করা যায়; Buying Code unique নয়।
- Products পেজে Stock Purchase Value এবং Potential Sales Value দেখায়।
- Stock quantity আগের মতোই হিসাব হয়: Opening + manual stock moves - sold + returned।
- Stock purchase value = current stock × saved buying price; Potential sales value = current stock × selling price।
- Label size: 38×25 mm. Android MP58T Bluetooth SPP native TSPL label printing integrated.
- Android Native build-এ AndroidFileSaver Backup Save As bridge এবং MP58T printer plugin একসঙ্গে register হয়।
- বিস্তারিত build এবং printer pairing নির্দেশনা: `INTEGRATED_THERMAL_STOCK_README_BN.md`।
