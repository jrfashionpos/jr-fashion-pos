# ROADMAP (say "next task" to continue from the first unchecked item)

## Phase 0 - Inspect
- [x] Inspect old ZIP and backup, confirm cost-code mapping and barcode format

## Phase 1 - Foundation
- [x] 1. Setup SQL (supabase/setup/JR_POS_SETUP.sql)
- [x] 2a. Full project structure with placeholder files
- [x] 2b. Design system (css/tokens, base, layout, components, pages/_styleguide.html)
- [x] 3. Setup screen (URL + Publishable key, connection + Setup SQL check)
- [x] 4. Login and owner account
- [x] 5. Responsive menu (phone drawer, desktop sidebar, footer status)
- [x] 6. Settings (shop, label, printer, invoice, product code, reminder message, Cost Code Mapping, Selling)
- [ ] 7. GitHub + Cloudflare Pages deploy (owner chose to do this at the very end, after everything is complete)

## Phase 2 - Categories, Products & Barcode
- [x] 8. Categories
- [x] 9. Product form (cost code, live real barcode preview, quick-add category)
- [x] 10. Product list (search/scan, filters, sort, paging, View, Print, Export PDF)
- [x] 11. Barcode label print (38x25 TSPL like the old app, Bluetooth in the Android app, browser print fallback). Owner must test on the real MP 58T.

## Phase 3 - Stock
- [x] 12. Stock Management (overview, Stock In, count adjustment, damage, history with running balance, Export PDF)
- [x] "Allow selling more than stock" setting (done as part of Task 13)

## Phase 4 - POS & Sales
- [x] 13. Settings: "Allow selling more than stock" (default OFF)
- [x] 14. post_sale() database function (atomic, idempotent, stock, due, cost/profit)
- [x] 15. POS page (scan/search, cart, discounts, customer + quick add, payments, due, change, Complete sale)
- [x] 16. Invoice: view + print (58 mm, 80 mm, A4), never shows cost; PDF/print also works inside the Android app
- [x] 17. Sales list (filters, View, Print, Cancel sale with reversal, Export PDF)

## Phase 5 - Customers & Suppliers
- [x] 18. Customers (list, add/edit with opening due, customer page with sales + ledger, Remind via WhatsApp/SMS, Export PDF)
- [x] 19. Suppliers (list, add/edit with opening payable, supplier page with purchases + ledger, Export PDF)

## Phase 6 - Purchases & Due
- [x] 20. Purchases (New Purchase, list, voucher, cancel with reversal, Export PDF)
- [x] 21. Due Management (Customers / Suppliers / Payments tabs, Receive payment, Pay supplier, receipts, cancel payment, Remind, Export PDF) - Setup SQL 1.12.0 tested on PostgreSQL 16

## Phase 7 - Returns & Expenses
- [x] 22. Customer Returns (implementation + local unit tests passed: quantity limit, value rounding, due/refund, list/receipt rules) - REAL DATABASE TEST STILL PENDING for post_return / void_return; see tests/TEST_CHECKLIST.md
- [x] 23. Expenses (list, add, categories, payment method, reference, reverse with reason, filters, summary, Export PDF) - UI + logic + SQL update drafted; live Supabase test pending
- [x] 24. Reports (sales, profit, purchases, stock, due, expenses, returns, cash-flow reconciliation) + Dashboard (real-data UI + local tests complete; live Supabase validation pending)

## Phase 8 - Reports & Dashboard
- [x] 24. Reports (sales, profit, purchases, stock, due, expenses, returns, cash-flow reconciliation) + Dashboard (real-data UI + local tests complete; live Supabase validation pending)

## Phase 9 - Backup & Restore (full JSON, legacy import)
- [ ] 25. Backup export (all tables, no secrets)
- [ ] 26. (part 1 done: old-app customers+due, products, stock) Restore with preview + legacy v3.2 import (78 products, 205 sales, 101 customers...)

## Phase 10 - Offline & Android
- [ ] 27. Offline queue + safe sync
- [ ] 28. Android app polish (APK workflow already exists)

## Phase 11 - Testing & Launch
- [ ] 29. Real-database test of every SQL function, TEST_CHECKLIST, GitHub + Cloudflare deploy (Task 7)

## Cross-cutting requirements (apply to every phase)
- [ ] Every list/report page has "Export PDF" (done: Categories, Products, Stock, Sales, Customers, Suppliers, Purchases, Due Management)
- [x] Payment reminder button in Customers and Due Management
- [x] Label printing built (needs real-printer test); Android APK workflow exists

## Optional later: Phase 12 - Online shop (e-commerce)  (owner asked 2026-11-22; start only after the POS is tested live)
- [x] 12a. (done 2026-11-28, see CHANGELOG) Public catalog page (read-only, safe public view: name, price, stock available, category; NO cost) + "Order on WhatsApp" button
- [x] 12b. (done 2026-11-28, see CHANGELOG) Real orders: cart, delivery address and charge, Cash on Delivery, order list inside the POS, order -> sale, stock reserved
- [x] 12c. (done 2026-11-28, see CHANGELOG) Product photos (needs image storage; changes the "no images" rule for online products only)
- [ ] 12d. Online payment gateway (bKash / SSLCommerz, needs a merchant account + server code) and courier integration

## Landing pages for marketing (owner asked 2026-12-01)
- [x] Step 1: `025_landing_pages.sql`, menu "Landing Pages" (choose online product, choose/upload photos, headline, benefits, TikTok Pixel ID, on/off, copy link), customer page `lp.html` with order form (COD), orders per page, backup/restore. Local tests pass; LIVE test on Supabase + Cloudflare still pending.
- [ ] Step 2 (ideas, only if the owner wants): "Duplicate page" button; more blocks (video link, customer reviews, FAQ); several products on one page; short links; Facebook link preview picture per page (needs a server, the page is built in the browser).
- [ ] Check that the TikTok event name (CompletePayment) is the one the owner's TikTok campaign optimises for; change in `public/js/shop/landing.js` if not.
- [ ] Known: the Meta Pixel ID in `public/js/shop/pixel.js` (2244874232760505) differs from the one in CHANGELOG (1473976929545429); owner to confirm which is right.
