# CHANGELOG
## Shop Videos section + one video at a time (2026-12-02)
- No new SQL (same `shop_videos` table). **Menu "Shop Videos" (new, 22 items):** videos are now added there, no longer inside Customer Reviews. On the shop home page they show in their own **"Videos"** section, which you can move or switch off in Shop Settings > Home page sections (new videos appear at the end of the list until moved). Customer Reviews now holds only reviews.
- **Fix: two videos playing together.** When the customer starts a video in the Videos section, the top slider video pauses and stays paused until that video is paused or ends; a second customer video pauses the first. Files: `js/shop/media-focus.js` (new), `js/shop/shop.js`, `js/shop/testimonials.js`, `js/modules/videos.js` + `pages/videos.html` (new), `js/modules/reviews.js`, `js/core/router.js`.
## Customer reviews as a card slider (2026-12-02)
- No new SQL. On the shop home page the reviews (Customer Reviews menu) now show as a row of cards: the customer's photo or message screenshot with the name on it, stars and a short text; a review with only text becomes a text card. Swipe sideways; it moves by itself until touched. Landing pages keep the list. Files: `js/shop/testimonials.js` (`momentsSection`), `css/reviews.css`.
## Shop Slider: photo and video slides (2026-12-02)
- Existing project: run `supabase/updates/029_shop_slides.sql` (after 028) BEFORE uploading the code. New project: `JR_POS_SETUP.sql` already contains it.
- **Menu "Shop Slider" (new):** add photo or video slides for the top of the shop home page. A slide has no text: the photo or video fills the whole slide (16:9, no side bars). Optional: a slide opens one product. Order, hide / show, delete. Videos: mp4 / webm / mov up to 25 MB (same upload as Landing Pages).
- **Shop home:** videos play by themselves, muted, only while on screen; a sound button (and a volume bar with a mouse) lets the customer hear them. A video slide moves on when the video ends; a photo after 4.5 seconds. Swipe and dots as before. With no visible slide the shop shows the products ticked "Show in the top slider", as before.
- Backup & Restore now includes the slides (`shop_slides`; the photo / video files themselves are not part of a backup, like review screenshots). `restore_all()` is updated in 029. Menu now has 21 items; router test updated.
## Landing pages step 2 + Customer Reviews (2026-12-01)
- Existing project: run in this order BEFORE uploading the code: `supabase/updates/026_landing_extras.sql`, `027_landing_video_upload.sql`, `028_shop_reviews.sql` (after 025). New project: `JR_POS_SETUP.sql` already contains all of them.
- **Menu "Customer Reviews" (new):** write reviews once (name, optional Facebook profile link, review, stars, message screenshot) and shop videos (uploaded or YouTube / Facebook link). They show at the end of the online shop home page and on landing pages that have "Show customer reviews" ticked. Hide / show / delete each item.
- **Landing pages:** "With reviews (রিভিউ সহ)" / "No reviews (রিভিউ ছাড়া)" and "Video" badges in the list, and the page address, so copies are easy to tell apart. **Copy page** button (same content, new address `...-copy`, OFF until checked). Video per page: upload from the phone (mp4 / webm / mov, up to 25 MB) or paste a YouTube / Facebook link.
- **Facebook Pixel:** landing pages use the same Pixel as the shop, 2244874232760505 (`js/shop/pixel.js`): PageView, ViewContent, InitiateCheckout, Purchase. No change to `pixel.js` was needed.
- Backup now includes `shop_reviews` and `shop_videos`. Menu now has 20 items. Tests: `landing.test.mjs` (video, reviews, copy, SQL checks), router test updated. Schema version stays 1.20.0.
## Landing pages, step 1 (2026-12-01)
- Existing project: run `supabase/updates/025_landing_pages.sql` BEFORE uploading the code. New project: `JR_POS_SETUP.sql` already contains it.
- Menu "Landing Pages": choose an online product, choose or upload photos, headline, benefits, button text, page address, optional TikTok Pixel ID, on/off. Copy the link for Facebook / TikTok ads.
- Customer page `/lp.html?s=<page-address>`: swipe photos, price + offer % + offer countdown, benefits, order form on the same page (cash on delivery), sticky order button. Orders use the normal `place_order()` through `place_landing_order()`, so price, stock, delivery charge and limits are the same as the shop; they appear in Online Orders.
- List shows orders and sales per landing page (cancelled / returned orders are not counted). Facebook Pixel events as in the shop (ViewContent, InitiateCheckout, Purchase); TikTok events only when the page has a TikTok Pixel ID.
- Backup now includes `landing_pages` and `landing_orders`; `restore_all()` restores them. Schema version stays 1.20.0 (like updates 020-024).
- Tests: `tests/unit/landing.test.mjs`; router and backup tests updated for the new menu item and tables.
## Meta Pixel on the online shop (2026-11-30)
- No new SQL. Pixel 2244874232760505 (`js/shop/pixel.js`): PageView, Search, ViewContent, AddToCart, InitiateCheckout, Purchase (when a cash-on-delivery order is placed), Contact. POS pages are not tracked.
## Offer slider + discount percent (2026-11-29)
- No new SQL. Offers now come only from products: slider with discount %, tap opens the product. The manual offer banner is removed.
## Offers (2026-11-28)
- Existing project: run `023_offers.sql` BEFORE uploading the code.
- Offer banner (Shop Settings), offer price + last day per product (Online Products), offer row on the shop home. Online orders use the offer price; POS prices are unchanged.
## Shop hero slider (2026-11-28)
- Existing project: run `022_hero_slider.sql` BEFORE uploading the code.
- Online Products: tick "Show in the top slider". Shop home shows those products as a slider (replaces the banner); tapping opens the product.
## Button row spacing (2026-11-28)
- Buttons such as "Save" on Shop Settings no longer touch the next card (`css/layout.css`, all pages). No database change.
## Reports date boxes (2026-11-28)
- Fixed very tall From / To date boxes (`css/layout.css`); "Apply" is full width on phones. No database change.
## Reports spacing (2026-11-28)
- Space above and below "Export PDF" on Reports (`css/dashboard.css`). No database change.
## Typed sizes + button spacing (2026-11-28)
- Existing project: run `021_free_sizes.sql` BEFORE uploading the code.
- Online Products: sizes are typed (comma between). "View shop" no longer touches the search box.
## Shop home sections (2026-11-28)
- Existing project: run `020_shop_sections.sql` BEFORE uploading the code. New project: only `JR_POS_SETUP.sql`.
- Home: New Arrival (30 days), Best Seller (90 days), Popular (tick in Online Products), then all products.
## One setup file for new projects (2026-11-28)
- `JR_POS_SETUP.sql` now also contains 007 and 016-019. New project: run only this file. Not yet run on a real database.
## Online shop: photo + contact design (2026-11-28)
- No database change. Product photo fills a rounded frame (not cropped), swipe + counter, new thumbnails, contact links as separate rows.
## Online shop: design update 2 (2026-11-28)
- No database change. Home info boxes, loading placeholders, "sold out" badge, new product / order-received look.
- Pages other than home now open at the top.
## Online shop: order tracking + design update (2026-11-28)
- Run `supabase/updates/019_order_tracking.sql` once (after 015 and 016), BEFORE uploading the new code.
- Shop: "অর্ডার ট্র্যাক" button (header, footer, order-received page). Order number + mobile shows status steps, courier, tracking number, items and total.
- Design: sticky header, scrolling category row, refined product cards and buttons.
## Online shop step 3: cart, order form, Online Orders (2026-11-28)
- Run `015_online_orders.sql` after 013 and 014 (setup 1.20.0).
- Shop: cart, order form (cash on delivery), order number. Delivery charge inside / outside Dhaka district (Shop Settings).
- Menu "Online Orders": customer, address, chosen photo, size, pieces, total. Status changes come in step 4.
- A photo that is part of an order cannot be deleted.
## Online shop step 2: customer shop + Shop Settings (2026-11-28)
- Run `013_online_products.sql` (if not yet), then `014_online_shop.sql`, BEFORE uploading the new code (setup 1.19.0).
- The website address now shows the online shop; the Android app still opens the POS; owner address `/admin`.
- Menu "Shop Settings": open/closed (closed at first), name, logo, banner, contact, return policy.
- Shop: home, search, categories, product page with photo gallery and sizes. Order by WhatsApp/phone until the cart step.
## Online shop step 1: Online Products (2026-11-28)
- Run `supabase/updates/013_online_products.sql` once, BEFORE uploading the new code (setup 1.18.0).
- Menu "Online Products": photos (up to 8, made smaller), sizes, category, description, on/off. New short address `/admin`.
- Backup includes the online product records. The photo FILES are not inside the backup file.
## Manual item on New Sale (2026-11-27)
- New Sale -> "+ Add item manually": name, costing code, quantity, selling price. Saved with create_product() (automatic code and barcode, opening stock = quantity) and added to the cart. No database update needed.
## Remove printer tests (2026-11-27)
- Removed "Feed test", "Paper length test" and the "Pull blank paper back" box from Settings -> Receipt printer. The extra blank paper after a receipt is still NOT fixed.
- Removed the stray "null" text on Settings and the customer ledger.
## Feed test (2026-11-27)
- Settings -> Receipt printer -> "Feed test (7 strips)": prints 7 framed 20 mm strips V1..V7, each with a different TSPL header style, to find which one stops the printer pushing out ~100 mm of blank paper after a job.
## Paper length test (2026-11-27)
- BACKFEED had no effect on the owner's printer, so it is off by default. Settings -> Receipt printer -> "Paper length test" prints two framed strips (A = 20 mm, B = 80 mm) to measure how much extra paper the printer feeds after a job.
## Dashboard spacing + receipt print mode (2026-11-27)
- Dashboard: "View all today/monthly details" and "Open … Management" buttons no longer touch the cards (`css/dashboard.css`).
- Settings -> Receipt printer: "Pull blank paper back after printing (mm)" (default 50 = 2 in, so 6 in becomes about 4 in). After PRINT this printer pushes out ~100 mm (4 in) of blank paper; the receipt job now ends with `BACKFEED` to pull it back. ESC/POS prints nothing on this printer and `GAP 0,0` / `BLINE 0,0` did not help, so those are not offered.
## Receipt length + Sales cards (2026-11-27)
- Receipt: blank paper under the last line cut from ~4 mm to 3 mm, paper length sent to the printer is exactly the receipt height in whole mm, and `OFFSET 0 mm` clears any extra feed stored in the printer (`core/receipt-raster.js`).
- Sales list: summary cards on top (Total sales, Number of sales, Money received, Due on sales: the unpaid part of the sales, not the customers' total due) like the other list pages. Needs `supabase/updates/012_sales_cards.sql` run once in Supabase (also added to `JR_POS_SETUP.sql`).
## Task 26 — POS layout + direct invoice printing (2026-11-26)
- POS (New Sale) no longer scrolls sideways on phones: grid column and inputs can shrink (`components.css`, `layout.css`).
- Invoices / return slips print straight to a Bluetooth receipt printer from the Android app (`core/receipt-raster.js`, ESC/POS raster, Bangla-safe). Choose the printer in Settings → Receipt printer (invoices). Without it, the Android print screen is used as before.
## Task 25 — Scanner, APK fix, auto-updating APK (2026-11-26)
- Fixed `globalThis.Capacitor.registerPlugin is not a function` (new `core/native-plugin.js`, falls back to `Capacitor.Plugins`); test added.
- Camera barcode scanner (`core/scanner.js`, vendored ZXing): Scan button on POS, Products, Stock, New Purchase, Edit Purchase. Works in the APK, a phone browser and a desktop webcam.
- APK now opens the live website (`android/app-url.txt`), has CAMERA permission, is signed with a fixed key, has an increasing versionCode, and is published to `public/downloads/jr-fashion-pos.apk` for download from Login / Settings.
- Removed the stray nested `jr-fashion-pos-github-ready.zip`; `*.zip` is git-ignored.

## Expense and SQL fixes (2026-11-26)
- Expenses page now loads its module; fixed two bracket errors, two-decimal amount validation, record count and stat card layout.
- `JR_POS_SETUP.sql` and `009_expenses_management.sql`: older databases no longer hit a view column-order error.

## Task 24 — Reports & Dashboard (2026-11-26)

- Replaced Dashboard placeholder with live Today/Month overviews, current receivables/payables, business position, inventory valuation, sales trend chart, recent sales/purchases/returns/expenses, low-stock alerts, due alerts and quick links.
- Added Reports page with date range and Sales/Profit, Purchase, Stock, Due, Expenses, Returns and Cash Flow views plus PDF export.
- Added reporting SQL views in `supabase/updates/007_reports_views.sql` (security-invoker views).
- Added Dashboard aggregation tests. Local test suite: 29/29 passed. Live Supabase validation remains pending.

## Task 23 — Expenses Management (2026-11-25)
- Added expense list with active/cancelled/all filters, date/category/search filters, pagination and PDF export.
- Added expense entry with title, amount, date, category, payment method, reference and note validation.
- Added expense categories management (add/delete unused categories).
- Added detail view and cancellation with required reason; cancellation preserves records and writes audit log via `void_expense`.
- Added active and cancelled expense totals.
- Added SQL update `supabase/updates/009_expenses_management.sql`; must be applied in Supabase before the UI can work. Live RPC/database verification pending.

# CHANGELOG
## 2026-11-22 - v0.1.0
- Phase 0 done (legacy ZIP + backup inspected).
- Setup SQL v1.0.0 written (not yet run on a live Supabase).
- Full project structure created: every planned file exists as a placeholder with a header comment.
- Docs added: PROJECT_MAP, ARCHITECTURE, BACKUP_FORMAT, LEGACY_MIGRATION_MAP, DEPLOY guide.

## 2026-11-22 - v0.2.0
- Design system written: tokens, base, layout, components, style guide page, docs/DESIGN_SYSTEM.md.

## 2026-11-22 - v0.3.0
- Setup screen: URL + Publishable key validation (secret/service_role keys refused), connection + Setup SQL check, saved in browser only.
- index.html redirects to Setup or Login. 20 unit tests added (tests/unit/config.test.mjs), all passing.

## 2026-11-22 - v0.4.0
- Login + owner account: sign in, create owner (only while shop has no owner), session refresh, sign out, requireAuth() guard.
- Auth talks to Supabase over plain fetch: no external library needed.
- Temporary dashboard.html landing page. 18 more unit tests (auth), all passing.

## 2026-11-22 - v0.5.0
- Responsive menu: 15 items, phone drawer (Esc, backdrop, focus handling), desktop sidebar, footer with Online/Offline, last sync, last backup, owner, Log out.
- boot(key) shell for every private page; all 15 pages now show the menu with an honest "Not built yet" state.
- Added core/ui.js, core/format.js, core/sync-status.js. 53 unit checks passing (router, format, config, auth).

## 2026-11-22 - notes
- Recorded owner requirements: PDF export everywhere, payment reminders, MP58 printer plan (docs/DECISIONS.md items 10-12).

## 2026-11-22 - v0.6.0
- Settings page: shop, barcode label (name/size), invoice, product code prefix, payment reminder message, Cost Code Mapping with live test.
- Setup SQL bumped to 1.1.0 (adds reminder_template, reminder_channel). Re-running the file on an existing project is safe.
- 29 more unit checks (settings rules). All suites passing.

## 2026-11-22 - v0.7.0
- Categories page: search, status filter, add/edit with description, activate/deactivate, safe delete (products moved, never deleted), phone cards + desktop table, Export PDF.
- Shared: core/export.js (print-to-PDF layout), openModal() in core/ui.js.
- Setup SQL 1.2.0: categories.description, delete_category() function. Re-run the file on an existing project (safe).
- Tests: categories + export helpers (21 checks); all suites passing.

## 2026-11-22 - v0.8.0
- Product form (pages/product-form.html): add and edit, automatic Product Code, category + quick-add, secret cost code (decoded in the database, value hidden unless "Show value"), live REAL Code 128 barcode preview, opening stock (add only), low stock alert, status.
- core/barcode.js: Code 128 encoder + SVG, verified against known bit patterns, the published checksum example and a full decode round-trip.
- Setup SQL 1.3.0: update_product(). Re-run the file on an existing project (safe).
- Products page has a temporary "+ Add product" button until the list (Task 10).
- Tests: barcode (24) + product rules (37). All suites passing.

## 2026-11-22 - v0.9.0
- Products list: search by name/code/barcode (scanner Enter opens the product), old-barcode fallback, filters (All/Active/Inactive/Low/Out, category, date added), 10 sort options, 25/50/100 paging with server-side counts, desktop table + phone cards, View (details, real barcode, stock history), Print = label preview, Export PDF of every matching row.
- Setup SQL 1.4.0: product_list view (no cost columns; stock, low/out flags, numeric code sort). Re-run the file (safe).
- request() now returns the Content-Range header. Tests: products rules (59 checks). All suites passing.

## 2026-11-22 - v0.10.0
- Stock Management page: Overview (search/scan, All/Low/Out/Negative, sort, paging) with Stock In, Count adjustment and Damage forms; History tab with in/out and running balance, filters (product, type, date), Export PDF on both.
- Setup SQL 1.5.0: stock_in(), adjust_stock(), damage_stock() (row-locked, never below zero, reason required for count/damage, date not in the future), stock_history view, new movement type stock_in, reference + created_by columns. Re-run the file (safe).
- Task 11 (label printing) postponed until the owner sends the old barcode app and a label photo.
- Tests: stock rules (53 checks). All suites passing.

## 2026-11-22 - v0.11.0
- Label printing: core/label.js (TSPL, byte-identical to the old app in 7 test cases), core/native-printer.js (Android Bluetooth bridge, tested with a fake runtime), core/print.js (label dialog: preview, copies, Bluetooth or browser print), Settings -> Label printer card, Print button on Products and after saving a product.
- Default label size 38 x 25 mm.
- Android: Capacitor project files, MP58T plugin (package renamed), prepare script, GitHub workflow "Build Android APK", docs/LABEL_PRINTING.md. NOT built or run here (no Android SDK / network).

## 2026-11-22 - v0.12.0
- POS / New Sale page: scan or search (scanner Enter adds the item, same item again = qty + 1, old barcodes recognised), cart with qty/price/item discount, optional customer (search or quick add, shows due), invoice discount (amount or %), several payment methods, partial payment = due, cash change, sticky Complete bar on phones.
- Setup SQL 1.6.0: post_sale() (one transaction: invoice no, sale, items, payments, stock movements, customer due, cost + profit, audit; idempotency key; blocks inactive products and insufficient stock unless allowed), allow_negative_stock setting, sale_items.discount, sales.change_given, sale_payments.reference.
- Settings: "Selling" card. core/phone.js (Bangladesh mobile numbers). All money handled in paisa (whole numbers).
- Tests: POS rules + phone (53 checks). post_sale has NOT been run on a real database yet.

## 2026-11-22 - v0.13.0
- Invoice: core/invoice.js loads a sale and shows/prints it as 58 mm receipt, 80 mm receipt or A4 (shop name, address, phone, invoice no, date in Dhaka time, customer, items with discounts, totals, payments, change, due, return policy, footer; CANCELLED mark for voided sales). The query never asks for cost or profit; a test proves they cannot appear.
- Paper size is remembered. "Print invoice" button after Complete sale.
- Android WebView has no window.print(): new PagePrint plugin (Android print screen, also Save as PDF) used by invoices, labels and every Export PDF through core/page-print.js. Not compiled here.
- Setup SQL 1.7.0: sale_items.line_no (lines keep their order), settings.return_policy (Settings -> Invoice). post_sale() updated.
- 22 invoice tests. All suites passing.

## 2026-11-22 - v0.14.0
- Sales list: search invoice/customer, date presets (Today, Yesterday, 7/30 days, This month, custom - Dhaka dates), payment filter (Paid / Partly paid / Not paid), status (Completed / Cancelled), payment method, sort, 25/50/100 paging, View (invoice), Print, Export PDF. Never shows cost or profit.
- Cancel sale: reason required; void_sale() puts stock back (sale_reversal), cancels the customer due of that sale (ledger adjustment), marks the sale cancelled, audits it. Refuses sales that have returns. Money already received is NOT refunded by the system (the app says so).
- Setup SQL 1.8.0: saved sales, items and payments can no longer be edited or deleted directly (only through void_sale / a controlled restore).
- Tests: sales rules (41 checks). post_sale / void_sale not yet run on a real database.

## 2026-11-22 - v0.15.0
- Customers: list (search by name or mobile, With due / Active / Inactive, sort, 25/50/100 paging), Add / Edit (mobile validated as 01XXXXXXXXX, same-number warning, opening due saved as a ledger entry), customer page (summary, contact, sales history, ledger with running balance, last reminders, ledger PDF).
- Reminder (তাগাদা): Remind button for customers with due and a valid mobile: editable message from the Settings template, WhatsApp or SMS link (no paid service), each opening is logged in reminder_log and shown as "Reminder opened ... ago".
- Sales list: ?customer=<id> filter chip (link from the customer page).
- Setup SQL 1.9.0: create_customer(), customer_list and customer_ledger_history views, reminder_log table, mobile format check.
- Tests: customers + reminders (51 checks). All suites passing.

## 2026-11-22 - v0.16.0
- Suppliers: list (search name/phone, With payable / Active / Inactive, sort, 25/50/100 paging, Export PDF) with total purchases, paid, current due, last purchase; Add / Edit with opening payable saved as a ledger entry (not a purchase or expense); supplier page with summary, purchases tab, ledger with running balance and ledger PDF.
- Setup SQL 1.10.0: create_supplier(), supplier_list and supplier_ledger_history views, phone format check. Paying a supplier and recording purchases are the next phase.
- Tests: suppliers (24 checks). All suites passing.

## 2026-11-22 - v0.17.0
- Purchases: New Purchase screen (scan/search, qty + cost price, supplier with quick add, discount, several payments, partial = due to supplier, optional "use these prices as the new cost"), saved only by post_purchase() in one transaction (stock in, payments, supplier due, optional cost update, audit, duplicate-proof).
- Purchases list (search number/supplier/reference, date presets, payment/status/method filters, sort, paging), View (items, payments), Print voucher (PDF), Cancel purchase with reason (void_purchase: stock out - refused if some items were already sold, supplier due cancelled), Export PDF.
- Costing method: last purchase cost, kept as whole taka so cost code letters always match; barcodes are not changed.
- Setup SQL 1.11.0: post_purchase, void_purchase, encode_cost_code, purchase numbering (Settings -> Purchase numbers), saved purchases cannot be edited or deleted directly.
- Tests: purchases (46 checks). post_purchase / void_purchase not yet run on a real database.

## 2026-11-22 - v0.17.0
- Purchases: New Purchase page (supplier search / quick add, date, supplier reference, scan or search products, qty + unit cost, discount, several payments, partial = due), Purchases list (search number/supplier/reference, date presets, payment and status filters, sort, paging, View voucher, Print, Export PDF), Cancel purchase.
- post_purchase(): one transaction (purchase number PUR-0001, lines, payments, stock IN, supplier due, audit), idempotent. Costing method: a purchase does NOT change the product cost unless a line is ticked "set as product cost" (then cost_code + purchase_cost follow, barcode unchanged, printed labels stay valid).
- void_purchase(): reverses stock only if the goods are still in stock (otherwise use a supplier return), cancels the supplier due, never refunds money by itself. Saved purchases, lines and payments cannot be edited or deleted directly.
- Purchase voucher reuses the invoice layout (58 / 80 mm, A4); it shows unit cost because it is an internal document.
- Setup SQL 1.11.0. Tests: purchases (47) + voucher (9). All suites passing.

## 2026-11-24 - v0.18.0
- Due Management page (3 tabs): Customers who owe you (search, sort, Receive payment, Remind, View), Suppliers you owe (Pay, View), Payments (every receipt / voucher: filters, View, Print / PDF, Cancel with reason). Totals at the top. Export PDF on every tab.
- Receive payment / Pay supplier dialog: amount (Full due button, live "due after"), method, date (not future), reference, note. Paying more than the current due is refused. Receipt numbers RCV-0001 (customers) and PAY-0002 (suppliers) share one counter. Buttons also added to the Customer and Supplier pages.
- Setup SQL 1.12.0: due_payments table, post_due_payment() (one transaction: receipt, ledger entry, audit, duplicate-proof by idempotency key), void_due_payment() (reversing ledger entry, original stays visible), saved payments cannot be edited or deleted directly. Also `supabase/updates/005_purchases_dues.sql` for shops already on 1.11.0.
- FIX: Setup SQL 1.11.0 contained the Purchases block twice; the second copy renamed a parameter of encode_cost_code() and PostgreSQL refused it ("cannot change name of input parameter"), so the whole Setup SQL stopped there. The older duplicate block is removed.
- Tests: dues (39 checks). Setup SQL run twice on PostgreSQL 16 (stub Supabase auth) with no errors; due payment rules checked in the database. Page checked in a real browser with a mocked backend (phone + desktop).

## 2026-11-25 - baseline
- Adopted the owner's uploaded jr-fashion-pos-phase6_1.zip (v0.18.0, Setup SQL 1.12.0, Due Management already built and tested on PostgreSQL 16) as the single source of truth. An unfinished alternative Due Management in the assistant's own working copy was discarded to avoid two competing versions.
- Checked on adoption: 18 unit-test suites pass, no JS syntax errors, no function or view defined twice in the Setup SQL.
- ROADMAP tidied: phases in order, Phase 7 (Returns, Expenses) is next, later phases numbered as tasks 24-29.

## 2026-11-25 - v0.19.0
- Customer Returns: New Return screen (find the invoice by number or customer, or press "Return items" in a sale; per item: how many and sellable/damaged; settle by reducing the customer due and/or refunding by cash, bKash, Nagad, card, bank or other; reason required), Returns list (search, date presets, status, only-damaged, sort, paging, View receipt, Print, Cancel return, Export PDF).
- post_return(): one transaction (RET-0001, lines, stock, ledger, audit), duplicate-proof, never more than sold minus already returned (also across earlier returns and repeated lines), value of a returned unit shares the invoice discount fairly (same maths in the app and the database, in whole paisa). Sellable goes back to stock; damaged is recorded but never sellable. void_return() reverses stock (only if still there), restores the due, never takes refunded money back by itself. Returns can no longer be edited or deleted directly.
- Setup SQL 1.13.0: sale_item_returns and return_list views, return_next counter. A sale that has returns cannot be cancelled (already enforced by void_sale).
- Return receipt reuses the invoice layout (58 / 80 mm, A4) and shows no cost. Tests: returns (51 checks). 19 suites pass.

## 2026-11-26 - v0.20.0 (Phase 9, part 1)
- Backup & Restore page: "Import from the old app". Choose the old backup file (version 3.x) -> preview (customers, customers with due, total due, products, stock, problems found, first rows) -> Import. Customers' old **currentDue** becomes the customer's opening due (a ledger entry, not a sale). Products keep Product Code and barcode exactly; opening stock + stock moves come in as stock movements; next product code is moved past the highest old code.
- Setup SQL 1.15.0 / `supabase/updates/008_backup_restore.sql`: import_legacy(jsonb) - one transaction, duplicate-proof (import_records), skips rows that clash with existing products/customers.
- Tests: legacy-import (20 checks). All suites pass. import_legacy not yet run on a real database; field names of the old file are read tolerantly and must be confirmed with the real backup.
- Not done yet: sales history, purchases, expenses, returns from the old file; full export and restore of the new app.

## 2026-11-26 - v0.21.0
- Summary cards above the search box on Products, Stock, Purchases, Suppliers and Customers (always the whole shop, not the current filter). Products/Stock: total products, in stock pcs, sold pcs, stock value (cost and selling), sold amount. Customers: total, with due, due now, due collected. Purchases: count, total purchased, paid to suppliers, suppliers will get. Suppliers: total, goods bought, paid, suppliers will get.
- Setup SQL 1.16.0 / `supabase/updates/010_list_stats.sql`: list_page_stats(page), read only. If it is not installed yet the cards show "—" and the page still works.
- Tests: stat-cards (14 checks). 21 suites pass. list_page_stats not yet run on a real database.

## 2026-11-26 - v0.22.0
- Backup & Restore: **Download full backup** (all tables, no secrets, counts checked, "Last backup" time) and **Restore** from the same page. One file chooser: this app's backup -> preview (will be added / already here per table) -> Restore; old app backup -> existing import preview. Restore only adds missing records, one transaction, repeat-safe.
- Setup SQL 1.17.0 / `supabase/updates/011_full_backup_restore.sql`: restore_all(p, dry_run); list_page_stats() gets a `returns` page.
- Returns page: summary cards above the search box (returns, items returned pcs, refund paid, due reduced, damaged pcs).
- Dashboard: Customer Due / Supplier Due cards open Due Management when tapped; the numbers now count only balances above zero, so they equal the totals on Due Management (opening due from the old app is included).
- docs/BACKUP_FORMAT.md updated (due_payments table added, how restore works).
- Tests: backup (14), stat-cards, dashboard. All suites pass. restore_all / returns stats not yet run on a real database.

## 2026-11-26 - v0.22.1
- Dashboard: "Open Due Management" button no longer touches the Due Alerts cards; same full-width button with a gap as "Open Stock Management".
