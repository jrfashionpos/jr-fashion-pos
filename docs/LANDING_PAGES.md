# Landing Pages (ল্যান্ডিং পেজ)

## How the owner uses it (মালিকের জন্য)
1. Online Products-এ পণ্য ON করুন (অন্তত একটা ছবি থাকতে হবে)। অফার দাম দিলে ল্যান্ডিং পেজে ছাড় % ও কাউন্টডাউন নিজে থেকে আসবে।
2. Menu -> **Landing Pages** -> **+ New landing page** -> পণ্য বাছুন।
3. ছবি বাছুন (যে ছবিতে আগে ট্যাপ করবেন সেটা মূল ছবি), দরকারে ফোন থেকে নতুন ছবি দিন। হেডলাইন ও সুবিধাগুলো লিখুন।
4. Page address ঠিক করুন (ছোট ইংরেজি অক্ষর, সংখ্যা, হাইফেন; যেমন `red-panjabi`)। **This page is ON** টিক দিন, **Save** চাপুন।
5. **Copy link** চেপে লিংকটা Facebook / TikTok বিজ্ঞাপনে দিন। অর্ডার Online Orders-এ আসবে; Landing Pages তালিকায় প্রতি পেজের অর্ডার ও বিক্রি দেখা যাবে।
6. দোকান খোলা থাকতে হবে (Shop Settings), নইলে কাস্টমার অর্ডার দিতে পারবে না। বন্ধ বা Draft পেজ শুধু আপনি সাইন-ইন অবস্থায় Preview দেখতে পাবেন।

## Step 2 (ধাপ ২): copy, video, reviews
- **Copy page:** Landing Pages তালিকায় **Copy page** চাপুন। একই লেখা, ছবি, ভিডিও ও রিভিউ নিয়ে নতুন পেজ খুলবে (ঠিকানা `...-copy`, পেজ OFF)। বদলে **Save** করুন।
- **Video:** ফোন থেকে ছোট ভিডিও আপলোড করুন (mp4, webm বা mov, সর্বোচ্চ 25 MB, প্রায় ৩০ সেকেন্ড ভালো), অথবা YouTube / Facebook লিংক বসান। দুটো দিলে আপলোড করা ভিডিও দেখাবে। পেজে বেনিফিটের নিচে ভিডিও চলবে।
- **Reviews:** প্রতি লাইনে একটা: `নাম | মন্তব্য | স্টার` (স্টার 1-5, না দিলেও চলে), সর্বোচ্চ ১০টি। সাথে WhatsApp/Messenger মেসেজের স্ক্রিনশট (সর্বোচ্চ ৬টি) দেওয়া যায়; ফোন নম্বর ও প্রোফাইল ছবি ঢেকে দিন। শুধু সত্যিকারের রিভিউ দিন।

## How it works
- Table `landing_pages` (one row per page, many pages per product allowed). `landing_orders` remembers which page an order came from.
- Customers read only `shop_landing(slug)` (same safe fields as the shop: no cost, no stock quantity). Price comes from `_shop_items()`, so offers work exactly as in the shop.
- Customers order only through `place_landing_order(p)`, which checks the page is ON and then calls the normal `place_order()` (same price check, stock check, delivery charge, flood limits). Nothing in POS stock or accounting code changed.
- `landing_stats()` (owner only) gives orders and sales per page; cancelled and returned orders are not counted.
- Page photos are files in the `product-photos` bucket. A photo added only for a landing page is stored under the product's folder; deleting the page does not delete the file.
- The page is built in the browser, so Facebook cannot read a per-page link preview (title / picture) from the link. Ads use their own pictures, so this normally does not matter.

## Step 2 technical notes
- 026_landing_extras.sql adds `video_url`, `reviews` (jsonb, max 10) and `review_photos` (max 6) to `landing_pages`, checked by the database, and `shop_landing()` sends them. Copy needs no SQL.
- Review screenshots are JPEG files in the `product-photos` bucket (same as page photos). A pasted video link is an embedded YouTube (youtube-nocookie) / Facebook player.
- 027_landing_video_upload.sql adds `video_path` and the public bucket `landing-videos` (mp4 / webm / mov, 25 MB each; only the owner can add or delete). A video file is deleted when it is replaced, removed or its page is deleted, unless another page (a copy) still uses it.
- Facebook Pixel on landing pages is the shop's Pixel (`PIXEL_ID` in `js/shop/pixel.js`, 2244874232760505).
- If the host sends a Content-Security-Policy header, `media-src` must allow the Supabase URL, `frame-src` must allow `https://www.youtube-nocookie.com` and `https://www.facebook.com`.
