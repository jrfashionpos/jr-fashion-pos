# Landing Pages (ল্যান্ডিং পেজ)

## How the owner uses it (মালিকের জন্য)
1. Online Products-এ পণ্য ON করুন (অন্তত একটা ছবি থাকতে হবে)। অফার দাম দিলে ল্যান্ডিং পেজে ছাড় % ও কাউন্টডাউন নিজে থেকে আসবে।
2. Menu -> **Landing Pages** -> **+ New landing page** -> পণ্য বাছুন।
3. ছবি বাছুন (যে ছবিতে আগে ট্যাপ করবেন সেটা মূল ছবি), দরকারে ফোন থেকে নতুন ছবি দিন। হেডলাইন ও সুবিধাগুলো লিখুন।
4. Page address ঠিক করুন (ছোট ইংরেজি অক্ষর, সংখ্যা, হাইফেন; যেমন `red-panjabi`)। **This page is ON** টিক দিন, **Save** চাপুন।
5. **Copy link** চেপে লিংকটা Facebook / TikTok বিজ্ঞাপনে দিন। অর্ডার Online Orders-এ আসবে; Landing Pages তালিকায় প্রতি পেজের অর্ডার ও বিক্রি দেখা যাবে।
6. দোকান খোলা থাকতে হবে (Shop Settings), নইলে কাস্টমার অর্ডার দিতে পারবে না। বন্ধ বা Draft পেজ শুধু আপনি সাইন-ইন অবস্থায় Preview দেখতে পাবেন।

## How it works
- Table `landing_pages` (one row per page, many pages per product allowed). `landing_orders` remembers which page an order came from.
- Customers read only `shop_landing(slug)` (same safe fields as the shop: no cost, no stock quantity). Price comes from `_shop_items()`, so offers work exactly as in the shop.
- Customers order only through `place_landing_order(p)`, which checks the page is ON and then calls the normal `place_order()` (same price check, stock check, delivery charge, flood limits). Nothing in POS stock or accounting code changed.
- `landing_stats()` (owner only) gives orders and sales per page; cancelled and returned orders are not counted.
- Page photos are files in the `product-photos` bucket. A photo added only for a landing page is stored under the product's folder; deleting the page does not delete the file.
- The page is built in the browser, so Facebook cannot read a per-page link preview (title / picture) from the link. Ads use their own pictures, so this normally does not matter.
