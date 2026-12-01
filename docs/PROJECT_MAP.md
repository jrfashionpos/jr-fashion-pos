# PROJECT MAP - what lives where
Every file below already exists as a placeholder with a header comment (FILE / PURPOSE / PHASE / DEPENDS ON).
Status "placeholder" means it is not written yet.

| File | Purpose | Phase |
|---|---|---|
| `public/js/core/app.js` | Boot file: loads config, checks Supabase connection, enforces login, builds the shared shell (sidebar/header), starts the page module | 1 |
| `public/js/core/config.js` | Reads/saves this shop's Supabase URL + Publishable key in the browser (set once on the Setup screen). Never stores secret keys | 1 |
| `public/js/core/supabase-client.js` | Creates the Supabase client from config.js; calls get_setup_status() to verify the Setup SQL was run | 1 |
| `public/js/core/auth.js` | Sign up / sign in / sign out, claim_ownership(), session guard for every page | 1 |
| `public/js/core/router.js` | Menu definition (15 items) + active-page highlight + mobile drawer open/close | 1 |
| `public/js/core/ui.js` | Toasts, modals, confirm dialogs (destructive actions), loading and honest empty states | 1 |
| `public/js/core/format.js` | BDT (৳) money formatting, Asia/Dhaka date/time display, safe number helpers (no float math for money) | 1 |
| `public/js/core/cost-code.js` | Preview-only cost-code check using the mapping from Settings. The real decode runs in the database (decode_cost_code) | 1-2 |
| `public/js/core/barcode.js` | Real Code128 barcode generator (scanner-readable SVG) for preview and labels | 2 |
| `public/js/core/print.js` | Label printing (SHAFIQ / name / barcode / PRICE: ৳) and invoice printing; clean print dialog; label quantity | 2,4 |
| `public/js/core/export.js` | Shared "Export PDF" for any list/report/document (print layout, Bangla-safe) | 2-8 |
| `public/js/core/reminders.js` | Build reminder message, open WhatsApp/SMS, log reminders sent | 4-6 |
| `public/js/core/sync-status.js` | Online/offline indicator, last sync time, last backup time shown in the sidebar footer | 1,10 |
| `public/js/core/offline-queue.js` | IndexedDB queue for permitted offline work + safe synchronisation | 10 |
| `public/js/modules/login.js` | Logic of the Login / create-owner screen (written) | 1 |
| `public/js/modules/settings-logic.js` | Pure Settings rules: validation, cost-code mapping, reminder preview (written, tested) | 1 |
| `public/js/modules/setup.js` | Logic of the Setup screen (written) | 1 |
| `public/js/modules/categories-logic.js` | Pure category rules: validation, filter, counts, error text (written, tested) | 2 |
| `public/pages/product-form.html` | Add / Edit Product page (written) | 2 |
| `public/js/modules/product-form.js` | Product form logic: category quick-add, live barcode preview, save via create_product / update_product (written) | 2 |
| `public/js/modules/product-logic.js` | Pure product rules: money/number parsing, validation, barcode building (written, tested) | 2 |
| `public/js/modules/products-logic.js` | Pure list rules: search sanitising, query building (filters/sort/paging), Content-Range, stock badges (written, tested) | 2 |
| `public/js/modules/stock-logic.js` | Pure stock rules: Stock In / Count / Damage validation, history query, Dhaka date (written, tested) | 3 |
| `public/js/core/label.js` | TSPL label commands for the label printer (written, parity-tested with the old app) | 2 |
| `public/js/core/native-printer.js` | Android Bluetooth printer bridge, no bundler (written, tested with a fake runtime) | 2,10 |
| `public/js/core/print.js` | Label dialog + browser print (written) | 2 |
| `.github/workflows/build-apk.yml` | Builds the Android APK on GitHub | 10 |
| `android/template/*.java`, `android/scripts/prepare-android.sh` | MP58T Bluetooth plugin and Android setup (from the old working app) | 10 |
| `public/js/modules/pos-logic.js` | Pure POS rules: cart, discounts, totals in paisa, payments, validation, post_sale payload (written, tested) | 4 |
| `public/js/core/phone.js` | Bangladesh mobile normalising / WhatsApp number (written, tested) | 4-6 |
| `public/js/core/invoice.js` | Load, show and print an invoice (58/80 mm, A4); no cost ever (written, tested) | 4 |
| `public/js/core/page-print.js` | Opens the print dialog; in the Android app uses the PagePrint plugin (written) | 4,10 |
| `android/template/PagePrintPlugin.java` | Android print screen / Save as PDF for the WebView (written, not compiled here) | 10 |
| `public/js/modules/sales-logic.js` | Pure sales-list rules: date presets, filters, query, pay status, cancel reason (written, tested) | 4 |
| `public/js/modules/customers-logic.js` | Pure customer rules: validation, search by name/mobile, list query, ledger rows (written, tested) | 5 |
| `public/js/modules/customer-form.js` | Add/Edit customer dialog (written) | 5 |
| `public/js/modules/customer.js` + `public/pages/customer.html` | One customer: summary, sales, ledger, reminders (written) | 5 |
| `public/js/core/reminders.js` | Reminder message, WhatsApp/SMS link, reminder log (written, tested) | 5 |
| `public/js/modules/suppliers-logic.js` | Pure supplier rules: validation, list query, ledger rows (written, tested) | 5 |
| `public/js/modules/supplier-form.js`, `suppliers.js`, `supplier.js` + `public/pages/supplier.html` | Supplier dialog, list and detail page (written) | 5 |
| `public/js/modules/purchase-logic.js` | Pure New Purchase rules: lines, discount, totals in paisa, payments, validation, payload (written, tested) | 6 |
| `public/js/modules/purchase-form.js` + `public/pages/purchase-form.html` | New Purchase screen (written) | 6 |
| `public/js/modules/purchases-logic.js`, `purchases.js` | Purchases list, view, voucher PDF, cancel (written, tested) | 6 |
| `public/js/modules/purchase-logic.js` | Pure New Purchase rules: lines, discount, payments, cost-code preview, payload (written, tested) | 6 |
| `public/js/modules/purchases-logic.js` | Pure Purchases list query and filters (written, tested) | 6 |
| `public/js/modules/purchase-new.js` + `public/pages/purchase-new.html` | New Purchase screen (written) | 6 |
| `public/js/modules/dashboard.js` | Dashboard cards, charts, recent sales, low/out-of-stock lists, quick actions (real data only) | 8 |
| `public/js/modules/pos.js` | New Sale screen: search/scan, cart, discount, payment, due, post_sale RPC with idempotency key | 4 |
| `public/js/modules/sales.js` | Sales list, sale details, reprint, void/reversal | 4 |
| `public/js/modules/products.js` | Product list (search, filters, 25/50/100 paging), Add/Edit/View, Print action. No images | 2 |
| `public/js/modules/categories.js` | Category list and add/edit/deactivate (text only, no images) | 2 |
| `public/js/modules/stock.js` | Stock overview, Stock In, adjustment, damage, low/out-of-stock, movement history | 3 |
| `public/js/modules/purchases.js` | Purchase entry, receive stock exactly once, purchase payments | 6 |
| `public/js/modules/customers.js` | Customer profiles, opening balance, ledger, history | 5 |
| `public/js/modules/suppliers.js` | Supplier profiles, opening payable, ledger, history | 5 |
| `public/js/modules/dues.js` + `public/pages/dues.html` | Due Management: Customers / Suppliers / Payments tabs, totals, Export PDF (written) | 6 |
| `public/js/modules/dues-logic.js` | Pure rules: payment validation (paisa), list queries, receipt rows (written, tested) | 6 |
| `public/js/modules/due-payment-form.js` | Receive payment / Pay supplier dialog + receipt view, shared with the Customer and Supplier pages (written) | 6 |
| `public/js/modules/returns-logic.js` | Pure return rules: exact value maths in paisa, settlement, validation, payload, list query (written, tested) | 7 |
| `public/js/modules/return-new.js` + `public/pages/return-new.html` | New Return screen (written) | 7 |
| `public/js/modules/returns.js` | Returns linked to a sale: quantity limit, refund, sellable vs damaged | 7 |
| `public/js/modules/expenses.js` | Expense entry, expense categories, voiding | 7 |
| `public/js/modules/reports.js` | Sales, profit, purchase, stock, due, expense, return reports + reconciliation report | 8 |
| `public/js/modules/backup.js` | One-button FULL backup (all tables, no secrets), restore with preview, legacy v3.2 import | 9 |
| `public/js/modules/settings.js` | Shop info, label name (SHAFIQ), label size, invoice settings, Cost Code Mapping, product-code prefix | 1 |
| `public/js/vendor/README.md` | Third-party libraries copied locally with pinned versions (supabase-js, barcode lib). Note the version and licence of each | 1 |
| `public/css/tokens.css` | Design tokens: colors, spacing, radii, font sizes (light/dark) | 1 |
| `public/css/base.css` | Reset, typography, forms, buttons | 1 |
| `public/css/layout.css` | App shell: sidebar, header, mobile drawer, page grid, safe-area insets | 1 |
| `public/css/components.css` | Tables, compact cards, modals, toasts, badges, pagination | 1 |
| `public/css/print-label.css` | Exact label size/margins for barcode label printing | 2 |
| `public/css/print-invoice.css` | Invoice / receipt print layout | 4 |
| `public/pages/setup.html` | First-run Setup screen: Project URL + Publishable key + connection check | 1 |
| `public/pages/login.html` | Sign in / first-time owner sign up | 1 |
| `public/pages/dashboard.html` | Dashboard | 8 |
| `public/pages/pos.html` | POS / New Sale | 4 |
| `public/pages/sales.html` | Sales | 4 |
| `public/pages/products.html` | Products | 2 |
| `public/pages/categories.html` | Categories | 2 |
| `public/pages/stock.html` | Stock Management | 3 |
| `public/pages/purchases.html` | Purchases | 6 |
| `public/pages/customers.html` | Customers | 5 |
| `public/pages/suppliers.html` | Suppliers | 5 |
| `public/pages/dues.html` | Due Management | 6 |
| `public/pages/returns.html` | Returns | 7 |
| `public/pages/expenses.html` | Expenses | 7 |
| `public/pages/reports.html` | Reports | 8 |
| `public/pages/backup.html` | Backup & Restore | 9 |
| `public/pages/settings.html` | Settings | 1 |
| `supabase/setup/JR_POS_SETUP.sql` | ONE-TIME setup per shop: all tables, security, defaults, create_product (WRITTEN, v1.0.0) | 1 |
| `supabase/updates/002_products_stock_rpc.sql` | update_product, stock_in/adjust/damage RPCs, low-stock views | 2-3 |
| `supabase/updates/003_pos_post_sale.sql` | post_sale (atomic, idempotent), void_sale, invoice numbering | 4 |
| `supabase/updates/004_customers_suppliers.sql` | Ledger posting RPCs, balance views | 5 |
| `supabase/updates/005_purchases_dues.sql` | post_purchase, receive customer due, pay supplier | 6 |
| `supabase/updates/006_returns_expenses.sql` | post_return (limits, restock/damage), void_expense | 7 |
| `supabase/updates/007_reports_views.sql` | Task 24 reporting views (sales, purchases, returns, stock valuation and daily aggregates) | 8 |
| `supabase/updates/008_backup_restore.sql` | export_all(), transactional restore function (uses jr.allow_restore), import_records dedupe | 9 |
| `supabase/updates/025_landing_pages.sql` | landing_pages + landing_orders tables, shop_landing(), place_landing_order(), landing_stats(), restore_all with the new tables (also in JR_POS_SETUP.sql) | 12 |
| `public/pages/landing-pages.html` + `public/js/modules/landing-pages.js` | Admin menu "Landing Pages": list with orders per page, editor (product, photos, texts, address, TikTok ID, on/off, copy link) | 12 |
| `public/js/modules/landing-logic.js` | Pure rules: page address (slug), benefits, photo choice, row to save, link, offer countdown, order payload (tested) | 12 |
| `public/lp.html` + `public/js/shop/landing.js` + `public/css/landing.css` | Customer landing page `/lp.html?s=<address>` with order form (cash on delivery) | 12 |
