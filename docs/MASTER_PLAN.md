# JR FASHION POS — COMPLETE MASTER PLAN & PERMANENT SPECIFICATION
Version: 1.0 | Prepared: 22 November 2026

## 1. PURPOSE AND SCOPE
Create a practical, fast, mobile-first Point of Sale (POS), inventory, accounting and shop-management system for one clothing shop. This replaces the older software and is designed for the shop owner's daily operations. Keep it simple, reliable and understandable—not an unnecessarily complicated ERP.

**Permanent rules**
- Customer-facing and application UI language: English.
- Explanations, implementation guidance and support to the owner may be in Bangla.
- Currency: Bangladeshi Taka (BDT / ৳).
- Single shop / single owner for the initial release. No multi-shop registration, branch switching, tenant management or complex employee-role system unless explicitly requested later.
- No product images anywhere in the POS (forms, lists, POS, product details, reports, barcode labels, etc.).
- No category images anywhere.
- Product/category interfaces must be text, tables and compact cards. Do not add image-upload controls for products/categories.
- Product Code is automatically generated and unique; normally not editable after creation.
- Barcode Code is supplied by the owner and is used with the Product Code to generate a unique barcode.
- The purchase-cost code is a secret/encoded input method. Do not expose its mapping or decoded purchase cost in ordinary screens, printouts or exports to unauthorized viewers.
- Do not invent or replace legacy cost-code rules: inspect the old project ZIP/source and reproduce the actual mapping exactly before implementation.
- Preserve existing data when migrating. Never silently regenerate old Product Codes or barcodes.
- No fake/demo data in production. Empty screens must show honest empty states.
- Destructive actions require confirmation and should be recoverable where practical.
- Main workflows should be keyboard-friendly and usable on phones, tablets and desktop.

## 2. PLATFORM, TECHNOLOGY AND DELIVERY
Suggested stack, subject to confirmation before implementation:
- Frontend: HTML, CSS and JavaScript; keep the code understandable and modular.
- Database and authentication: Supabase (PostgreSQL, Auth, Row-Level Security).
- Hosting/deployment: Cloudflare Pages or the agreed Cloudflare service, connected to GitHub.
- Android: Capacitor wrapper reusing the same web app.
- Barcode: a genuine barcode-generation library/standard that produces scanner-readable codes; never decorative fake bars.
- Offline: IndexedDB/local queue for permitted offline work, with carefully designed synchronization.
- Online-first launch: make the online workflow dependable first; add and test offline behavior progressively.
- Use HTTPS, environment/config separation and never expose service-role keys in client code.
- Before coding, inspect the latest source ZIP and existing backup formats. Identify reusable code, the old cost-code algorithm, barcode format, schema, and known bugs. Do not overwrite a working feature without documenting and testing the change.

## 3. NAVIGATION / MAIN MENU
Main sidebar/navigation:
1. Dashboard
2. POS / New Sale
3. Sales
4. Products
5. Categories
6. Stock Management
7. Purchases
8. Customers
9. Suppliers
10. Due Management
11. Returns
12. Expenses
13. Reports
14. Backup & Restore
15. Settings

Footer/sidebar utility area:
- Online / Offline indicator
- Last synchronization status/time
- Backup status / last backup time
- Owner profile
- Logout

Navigation must work on desktop and mobile. On mobile use a drawer/menu that opens and closes correctly, closes after selecting a page, and does not cover essential controls. Keep shared header, sidebar, buttons, spacing, typography and color design consistent.

## 4. DASHBOARD (Task 24 implemented locally; live database test pending)
Dashboard uses live data only and follows the owner-approved screenshot style: 2-column compact overview cards, current due strip, monthly cards, then the rest of the business view.

### Today Overview and Month Overview
- Total Sales (the sales `total` field is already discount-net; do not subtract discounts twice)
- Sale Paid, New Due, Due Collection, Cash In, Profit after return adjustment, Expense, Purchase
- Expanded details: Sales Discount, Net Sales (sale total minus returns), Return Value, Refund Paid, Purchase Paid, Purchase Due, Supplier Payment, Cash Out, Net Cash Flow and Net Profit

### Current Business Position
- Customer Due and Supplier Due
- Stock Quantity, Stock Value at cost, Stock Retail Value, total/active products, Low Stock and Out of Stock counts
- Sales, Purchase, Return and Expense counts; Customers and Suppliers

### Dashboard sections
- Daily sales trend (month to date)
- Recent Sales, Recent Purchases, Recent Returns, Recent Expenses
- Stock Alerts, Due Alerts and compact Quick Menu (Sales Return, Return History, Sale List, Purchase List, Due List, Customer List, Reports, Expense List, Products, Printer Settings, Low Stock, New Sale)

### Reports
- Sales & Profit, Purchase, Stock valuation, Due, Expenses, Returns, Cash Flow Reconciliation
- Date range filter and PDF export per report
- Cash-flow report summarizes transaction inflows/outflows; opening drawer cash and physical closing balance are not available until a Cash Closing module is implemented.
- Cancelled/voided transactions are excluded from active totals. Sales totals already include discount; reports must not subtract discount a second time.
- Owner-only cost/valuation fields are shown only on authorized pages.

No hard-coded totals.

## 5. PRODUCT MANAGEMENT

### 5.1 Product List
Show no images. Desktop table and mobile compact cards.

Columns:
- Product Name
- Product Code
- Barcode
- Category
- Selling Price
- Stock
- Status (Active/Inactive)
- Actions

Actions for each product:
- **Edit**: opens edit form.
- **View**: opens complete details modal/page.
- **Print**: prints that product's barcode label directly, using the saved product information.

Search:
- Product Name
- Product Code
- Barcode string (scanner input should focus/search and identify product quickly)

Filters:
- All
- Active
- Low Stock
- Out of Stock
- Category
- Date Added / date range

Pagination: 25 / 50 / 100 per page, with page navigation. Sorting by name, code, price, stock, date. No image thumbnails.

### 5.2 Add Product form
Fields and rules:
1. Product Name — required text.
2. Product Code — automatically generated unique code (example prefix `JRF-`, sequence such as `JRF-1001`). The prefix and starting number are configurable. Display it, but do not allow ordinary editing after creation.
3. Category — optional selection from categories; allow quick-add category if permission and workflow allow.
4. Barcode Code — owner-entered text/numeric code. Validate allowed characters/length according to selected barcode standard.
5. Generated Barcode — generated from Product Code + Barcode Code, e.g. `JRF-1001-786521`. Exact encoding/format must be finalized and tested with scanners. It must be unique.
6. Purchase Cost Code — secret code entered by owner. Decode using the verified legacy mapping. Store the decoded cost as a numeric value for internal inventory/accounting. Do not display the decoded price or code in ordinary list/view/label/receipt. Access is owner-only. Do not assume mapping without inspecting legacy code.
7. Selling Price — required numeric BDT amount, visible and editable by owner.
8. Opening Stock — quantity on hand at product creation/migration. Must be numeric, non-negative, and recorded as an opening stock movement.
9. Low Stock Alert — threshold quantity; default from Settings, editable per product.
10. Description / Notes — optional.
11. Status — Active/Inactive (default Active).

No image fields or image upload.

### 5.3 Barcode preview
- Add Product screen shows a live preview as Product Code and Barcode Code are entered.
- Preview must use a real scanner-readable barcode, not a fake illustration.
- Preview string and barcode must match exactly what is saved.
- Validate uniqueness before save.
- If a code changes during edit, warn that printed labels will need replacement. Keep history of prior barcode if practical and prevent accidental duplicate/invalid codes.
- Print preview must match actual label output.

### 5.4 Barcode label specification
Default label content and order:
1. Shop label name: **SHAFIQ** (this exact default is required; make it configurable in Settings if owner later wants to change it).
2. Product Name.
3. Genuine scannable barcode.
4. Barcode number/string beneath it.
5. **PRICE: ৳[Selling Price]** — the literal word `PRICE:` must appear before the price.

Do not print:
- Purchase cost
- Purchase Cost Code
- Internal cost mapping
- Secret fields

Label is text/barcode only—no product image or category image. Configure label width/height, margins, font size, barcode height and printer options. Support common thermal label printers as practical. The Product List Print action should print immediately or open a clean print dialog. Allow quantity of labels when asked, default one. Ensure barcode scans at actual print size.

### 5.5 Edit Product
- Product Name, Category, Barcode Code (with warning and validation), Purchase Cost Code (owner only), Selling Price, Low Stock Alert, Description, Status.
- Product Code remains immutable under normal editing.
- Stock should not be changed silently in product edit; use Stock Management adjustment.
- Show who/when changed fields if audit history is implemented.
- Validate required fields, price and code uniqueness.

### 5.6 View Product
Complete details without images:
- Product Name, Product Code
- Barcode and preview
- Category
- Selling Price
- Current Stock
- Low Stock Threshold
- Status
- Created/Updated timestamps
- Total purchased, total sold, total returned, current stock
- Stock movement/history
- Purchase history
- Sales history
- Return history
- Owner-only cost information if explicitly permitted
- Edit and Print actions

## 6. CATEGORY MANAGEMENT
No category images.
Category List columns:
- Category Name
- Product Count
- Status
- Description (optional)
- Actions: Edit, Delete, Activate/Deactivate

Add/Edit fields:
- Category Name (required, unique)
- Description (optional)
- Status

Deleting a category must never delete its products or transactions. If products are assigned, warn and allow reassigning to another category or Uncategorized. Prefer deactivate/soft-delete for categories referenced by records.

## 7. STOCK MANAGEMENT
Stock is derived from a ledger of stock movements, not from arbitrary edits.

Movement types:
- Opening Stock
- Purchase Received
- Sale
- Sale Return (restocked only)
- Supplier Return
- Damage / Loss
- Manual Adjustment (+/-)
- Transfer only if a future multi-location feature is approved (not in first version)

Stock screen:
- Product, code, barcode, current quantity, low-stock threshold, status.
- Filters: all, low, zero, negative (negative should normally be prevented), movement type and date.
- Stock In: add stock with reason, date, reference and cost if applicable.
- Stock Adjustment: count actual stock, record difference, reason and responsible user.
- Stock history/ledger: timestamp, movement type, reference, quantity in/out, balance, note.
- Prevent selling more stock than available by default. If owner explicitly enables negative stock in Settings, warn and log.
- Damaged goods must be tracked separately and excluded from sellable stock.
- Stock valuation uses actual recorded cost; clearly define weighted-average or other cost method and use it consistently. Recommended: weighted-average cost unless legacy data requires a different method.
- Never alter stock without a movement record.

## 8. POS / NEW SALE
Fast sales workflow optimized for barcode scanner and touch.

### Product entry
- Search by product name, Product Code or barcode.
- Scanner input should identify barcode and add item immediately.
- Scan same product again increases quantity (or allow duplicate lines only if options require it).
- If product inactive, warn/prevent sale.
- If insufficient stock, warn and prevent unless negative stock is explicitly enabled.

### Cart columns/items
- Product Name
- Product Code/barcode
- Quantity
- Unit Selling Price
- Item Discount (amount or percent, with clear calculation)
- Line Subtotal
- Remove

### Customer
- Optional: existing customer, quick add customer, or Walk-in Customer.
- Selecting customer displays phone and due balance as appropriate.
- Walk-in sales should not create an unnecessary customer record.

### Discounts and totals
- Per-item discount (optional)
- Invoice discount (amount or percent)
- Subtotal
- Total Discount
- Net Total
- Paid Amount
- Due Amount
- Change/return cash if paid exceeds total (cash only; record clearly)
- Validate discounts cannot exceed permitted amounts; configurable permission/limit.

### Payment
Methods: Cash, bKash, Nagad, Bank, Other (configurable).
- Allow one or multiple payment entries if needed.
- Partial payment supported.
- Due is supported.
- Payment reference/transaction ID optional for digital payment.
- Date/time recorded.
- No payment should be silently lost.

### Complete Sale
On successful sale, transaction should atomically:
- Create unique invoice number.
- Save sale and line items.
- Save discounts and payments.
- Reduce stock via movement records.
- Update customer ledger/due.
- Calculate/store cost basis and profit using the chosen costing method.
- Save audit information.
- Prevent duplicate completion if button is clicked twice or connection retries.
- Show invoice/receipt and print option.

### Invoice / receipt
Formats: 58mm, 80mm thermal and A4 where practical.
Include:
- Shop name/logo if configured (shop logo is allowed; this ban applies only to product/category images).
- Address/phone
- Invoice number
- Date/time
- Customer name/phone or Walk-in
- Product lines, quantity, unit price, discounts, line total
- Subtotal, total discount, net total
- Paid, due, payment method(s)
- Return/exchange policy if configured
- Thank-you message
Never show secret cost code or purchase cost.

## 9. SALES
Sales List:
- Invoice Number
- Customer
- Total
- Discount
- Paid
- Due
- Date/Time
- Status
- Actions: View, Print, Payment History, Return (where eligible)

Filters:
- Today, yesterday, 7 days, 30 days, month, custom dates
- Paid, Partial, Due, Returned/Adjusted, Cancelled
- Customer and invoice search

Sale Details:
- Invoice, customer, items, qty, price, discounts
- Payments and payment history
- Due balance and ledger link
- Cost/profit only owner-authorized
- Return history
- Print invoice

Cancellation:
- Never delete completed sales as if they never happened.
- Use cancellation/reversal with reason and authorization.
- Reverse stock, payment and customer-ledger entries correctly.
- Preserve audit trail.
- Refund/return rules must avoid double-reversals.

## 10. PURCHASES
Purchase List:
- Purchase Number
- Supplier
- Total
- Paid
- Due
- Date
- Status
- Actions: View, Edit only if safe/unposted, Print, Payment, Return

Add Purchase:
- Supplier (required or explicitly Walk-in supplier if supported)
- Purchase Date
- Supplier Invoice/Reference (optional)
- Product search/barcode
- Product lines: product, quantity, unit cost, line total
- Discount
- Total
- Paid
- Due
- Payment method
- Payment reference
- Note

On receipt/posting:
- Increase stock via movement ledger.
- Update product cost/valuation using defined costing method.
- Update supplier ledger.
- Record payment and due.
- Prevent duplicate posting.
- A posted purchase should be corrected through a reversal/adjustment, not silently overwritten.

Purchase details:
- Supplier, purchase number, date/reference
- Products/qty/cost/discount/total
- Paid/due
- Payment history
- Stock movements
- Supplier ledger
- Print purchase voucher
- Supplier return action if eligible.

## 11. CUSTOMERS
Customer List:
- Name
- Phone
- Total Purchase
- Current Due
- Last Purchase
- Status
- Actions: View, Edit, Receive Payment, Ledger

Add/Edit:
- Name (required)
- Mobile/phone (optional but recommended; validate Bangladesh format)
- Address (optional)
- Opening Balance / Opening Due
- Notes
- Status

Opening balance is a ledger entry, not a sale. It must not increase sales or profit. Import it once only.

Customer Details:
- Contact
- Opening balance
- Total sales
- Total paid
- Current due
- Sales/invoice history
- Payments/collections history
- Returns/refunds
- Ledger

Customer ledger entries:
- Opening Due (debit)
- Sale on credit / sale due (debit)
- Collection (credit)
- Return/refund/adjustment (correct direction)
- Current balance
Balance must reconcile to transaction records.

## 12. SUPPLIERS
Supplier List:
- Name
- Phone
- Total Purchases
- Paid
- Current Due
- Last Purchase
- Actions: View, Edit, Pay, Ledger

Add/Edit:
- Supplier Name (required)
- Phone
- Address
- Opening Balance
- Notes
- Status

Supplier Details:
- Opening balance
- Purchase history
- Payments
- Returns
- Current due
- Ledger

Opening supplier balance is not a new purchase or expense. Import only once.

## 13. DUE MANAGEMENT
Separate tabs:
- Customer Receivables
- Supplier Payables

Summary cards:
- Total Customer Due
- Collected Today
- Total Supplier Due
- Paid to Suppliers Today

Customer due list:
- Customer, phone, total due, last payment/date, Receive, View, Ledger.
Receive Payment form:
- Customer
- Amount (required; cannot exceed due unless advance-credit is supported)
- Method (Cash/bKash/Nagad/Bank/Other)
- Date/time
- Transaction/reference
- Note
- Save
On save: record payment, reduce balance, update ledger, print receipt optionally.

Supplier due list:
- Supplier, due, last payment/date, Pay, View, Ledger.
Supplier Payment:
- Supplier
- Amount
- Method
- Date/time
- Reference
- Note
On save: record payment and reduce payable, ledger and optional voucher.

Opening balances must be shown in ledgers and must not be duplicated during imports.

## 14. RETURNS / EXCHANGES
Return list:
- Return Number
- Original Invoice
- Customer
- Products
- Quantity
- Refund/adjustment amount
- Date
- Condition
- Status
- View/Print

Return entry:
- Locate original invoice.
- Select product and quantity; prevent returning more than sold minus previously returned.
- Reason
- Item condition: Sellable / Damaged / Other
- Refund amount/method or adjust customer due.
- Note and date.

Stock:
- Sellable return adds to sellable stock through a return movement.
- Damaged return is recorded but excluded from sellable stock.
Financial:
- Record refund or reduce customer's due appropriately.
- Update sales-return and profit reporting.
- Keep original sale and return records linked.
- Avoid returning an item twice or double-refunding.

## 15. EXPENSES
Expense List:
- Expense Name
- Category
- Amount
- Payment Method
- Date
- Note
- Actions: View/Edit (safe), Delete/reverse with confirmation

Add Expense:
- Name/description (required)
- Category
- Amount (positive numeric)
- Date/time
- Payment method
- Reference
- Note

Default categories:
- Rent
- Electricity
- Transport
- Salary
- Food/refreshments
- Shop supplies
- Maintenance
- Other
Owner may add categories. Expenses affect net profit, not product stock or customer/supplier due unless specifically linked.

## 16. REPORTS
All reports support date range, search/filter, print and export where possible (CSV/Excel/PDF).

### Sales Report
- Gross sales
- Discounts
- Net sales
- Paid
- Due
- Sales by date/product/customer/payment method

### Profit Report
Clearly distinguish:
- Gross sales
- Sales discounts
- Sales returns
- Net sales
- Cost of goods sold (COGS)
- Gross profit
- Expenses
- Net profit
Use consistent costing method and return accounting. Do not count customer collections as new sales. Do not count opening balances as sales.

### Purchase Report
- Purchase totals
- Paid/due
- Supplier/product/date breakdown

### Stock Report
- Current quantity
- Stock valuation at cost (owner-only)
- Stock valuation at selling price (optional)
- Low/out-of-stock
- Stock movements
- Damage/loss
- Product/category filter

### Customer Due Report
- Total receivable
- Customer-wise opening due, new credit, collections, returns/adjustments and current due.

### Supplier Due Report
- Total payable
- Supplier-wise opening, purchases, payments, returns/adjustments and current due.

### Expense Report
- Total expenses
- Category/date breakdown

### Return Report
- Return count/amount
- Product quantities
- Sellable/damaged
- Refund/adjustments

Reports must reconcile with ledgers and source transactions. Include clear definitions and generated date/time.

## 17. SETTINGS
### Shop information
- Shop name
- Optional logo (shop logo only; product/category images prohibited)
- Address
- Phone
- Facebook/website
- Receipt footer/thank-you text

### Product settings
- Product Code prefix (default JRF)
- Starting sequence number
- Auto-generation on/off (auto should be default)
- Default low-stock threshold
- Barcode standard and format
- Barcode label shop name (default SHAFIQ)
- Barcode label dimensions, margins, font and barcode height
- Print quantity default

### Cost-code settings
- Legacy cost-code mapping/rules must be inspected and copied accurately.
- Rules for uppercase/lowercase/digits and input validation.
- Decoding tests and permissions.
- Keep mapping/secret configuration protected; do not expose in client bundle or public database reads.
- Purchase cost visible only to owner-authorized screen.
- Code input should be masked or otherwise protected where appropriate.

### Invoice settings
- Invoice prefix and sequence
- Paper size 58mm/80mm/A4
- Shop details/logo
- Footer/thank-you text
- Print behavior

### General
- Currency BDT
- Local timezone Bangladesh (Asia/Dhaka)
- Date/time format
- Default payment method
- Discount settings
- Negative-stock policy
- Low-stock alerts
- Backup and synchronization settings

## 18. BACKUP & RESTORE
Full JSON backup must include all necessary operational data:
- Products, Product Codes, Barcode Codes, full barcode strings, categories, status, cost data (protected in backup), selling price, stock, thresholds
- Stock movements
- Customers, contacts, opening balances, ledger/payment history
- Sales, invoices, sale lines, discounts, payments
- Purchases, purchase lines, supplier references, payments
- Suppliers, opening balances, ledgers
- Returns/refunds
- Expenses/categories
- Settings, invoice/barcode sequences
- Other essential operational records

Backup:
- Downloadable JSON file.
- Filename example: `JR-FASHION-FULL-BACKUP-YYYY-MM-DD.json`.
- Optional online backup, clearly show success/failure and timestamp.
- Owner can create backup manually and before risky migrations/imports.
- Do not include passwords, session tokens, access tokens, service-role secrets or unnecessary authentication data.

Restore/import:
- Select backup file.
- Parse and validate format/version.
- Preview counts: products, customers, suppliers, sales, purchases, returns, expenses, barcode count, duplicates, customer due, supplier due.
- Show what will be added/updated/skipped and any warnings.
- Offer backup of current data before restore.
- Import transactionally: if validation/import fails, do not leave partial data.
- Reconcile references and ledger balances.
- Deduplicate using stable IDs/external IDs/invoice IDs and a documented matching strategy.
- Repeated import must not duplicate opening balances, payments, sales or stock.
- Keep existing legacy product IDs, Product Codes and barcodes unchanged.
- Support legacy JSON backup such as `JR-POS-Full-Backup-2026-11-21-184615.json` and its data format after inspecting the real file.
- Import operational data, not login sessions or tokens.
- Explain conflicts and allow safe choices.

Known legacy backup characteristics to investigate/handle:
- JSON envelope has app/type/version metadata and many localStorage-style serialized fields.
- Previously inspected sample contained approximately 101 customers, 78 products, 205 sales, 24 due payments, 20 purchases, 2 returns, 67 expenses and 36 stock movements. These are sample-file observations, not expected live totals.
- Customer due in that sample was approximately ৳162,590; validate against actual file before relying on it.
- Legacy products may contain product IDs, productCode, barcode, buyingCode, buyingPrice, sellingPrice, openingStock, lowStockAlert.
- Old cost-code algorithm must be discovered from source; never guess it.

## 19. LOGIN, SECURITY AND PERMISSIONS
- Initial system is owner-only/single-shop.
- Secure login, password reset, session expiry/management, logout.
- Use Supabase Auth and database RLS.
- Protect all data against access by other accounts.
- No service-role key in browser/mobile code.
- Server-side privileged operations only through secure functions/Edge Functions where necessary.
- Purchase cost, cost-code mapping, stock valuation at cost and profit details owner-restricted.
- Confirm destructive actions (delete, restore, cancel, return, stock adjustment).
- Record audit log for important actions: sale completion, refund, purchase posting, payment, stock adjustment, settings change, import/restore, deletion.
- Never store plaintext passwords.
- Backups must be protected; downloaded backup contains sensitive business data.
- Error messages should be understandable without leaking secrets.

## 20. OFFLINE AND SYNCHRONIZATION
Initial priority: dependable online operation. Offline features may be phased in.

Potential offline capabilities:
- Cached product list and barcode lookup.
- Draft cart.
- Locally queued sale only if safely supported.
- Local receipt generation.
- Limited stock view.

Sync rules:
- Unique transaction IDs/idempotency keys prevent duplicate sales/payments.
- Show Pending Sync, Synced, Failed, Conflict statuses.
- Never claim synced until server confirms.
- Retry network failures safely.
- Resolve stock conflicts with clear warning and owner workflow.
- Keep an understandable sync log.
- IndexedDB preferred for structured offline data; localStorage should not be used as the authoritative store for business data.
- Online data remains authoritative after successful sync.

## 21. ANDROID APP
- Wrap the same responsive web app using Capacitor.
- Reuse code and database logic.
- Android barcode scanning via supported camera/scanner plugin if needed; physical USB/Bluetooth scanners should work as keyboard input.
- Support safe navigation/back behavior, printer connectivity where supported, network status and offline queue.
- Test on actual Android devices and different screen sizes.
- App ID/package and signing/build instructions must be documented.
- Do not build a separate divergent Android business logic.

## 22. UX / DESIGN
- Clean, modern, practical retail interface.
- Mobile-first responsive layout.
- English UI.
- Consistent shared header/sidebar, colors, typography, buttons and dialogs.
- No product/category images or image upload.
- Use tables on desktop and compact cards on mobile.
- Loading states, empty states, validation, confirmation and success/error feedback.
- Avoid hidden critical actions; buttons must work.
- Search should be fast and scanner-compatible.
- Accessible contrast, labels, keyboard navigation and sensible focus.
- Avoid over-designed animations that slow checkout.

## 23. DATABASE / DATA MODEL (PROPOSED)
Final schema must be reviewed against legacy data before migrations. Likely entities:
- app_settings
- products
- categories
- barcode records or barcode fields
- stock_movements
- customers
- customer_ledger
- sales
- sale_items
- sale_payments
- suppliers
- supplier_ledger
- purchases
- purchase_items
- purchase_payments
- returns
- return_items
- expenses
- expense_categories
- audit_logs
- backup/import jobs or import records
- sync queue/device metadata if offline is enabled

Requirements:
- UUID primary keys where suitable; unique invoice/product/barcode identifiers.
- Foreign keys and indexes for search/filter fields.
- Money stored in safe numeric/decimal types, not floating-point calculations.
- Quantities and money validated.
- Ledger and stock movements are append-only or corrected by reversal records wherever practical.
- Transactions for sale/purchase/payment/return posting.
- Row-Level Security and ownership isolation.
- Avoid redundant balance fields unless maintained transactionally and reconciled against ledger.
- Keep timestamps in UTC internally and display Bangladesh local time.

## 24. ACCOUNTING RULES / RECONCILIATION
Define and implement these consistently:
- Sale total = line totals minus discounts.
- Sale payment reduces receivable; it is not a second sale.
- Customer due = opening balance + credit sales − collections − applicable credit adjustments/returns.
- Supplier due = opening payable + purchases on credit − supplier payments − supplier-return adjustments.
- Stock = opening + received purchases + sellable returns − sales − supplier returns − damage/loss ± adjustments.
- COGS uses the chosen costing method.
- Gross profit = net sales after discounts/returns − COGS.
- Net profit = gross profit − operating expenses (plus/minus explicitly defined adjustments).
- Opening customer/supplier balances are not sales/purchases/expenses.
- Cash received/paid and due balances must reconcile to payment records.
- Never delete accounting history to make totals appear correct; use reversals and adjustment entries.
- Provide reconciliation/diagnostic report.

## 25. DEVELOPMENT PHASES
Phase 0 — Inspect and plan:
- Inspect latest ZIP/source and backup JSON.
- Map old features/data/schema.
- Identify legacy cost-code logic, barcode format and migration rules.
- List issues and create migration plan.
- Confirm final master specification.

Phase 1 — Foundation:
- Project structure, design system, responsive navigation.
- Supabase connection/auth.
- Schema, RLS, settings, audit basics.
- Deployment pipeline.

Phase 2 — Product & Barcode:
- Categories.
- Add/Edit/View/List products.
- Unique Product Code.
- Secret cost-code decoding.
- Selling price, opening stock.
- Live genuine barcode preview and label print.
- No images.

Phase 3 — Stock:
- Movement ledger.
- Stock In, adjustment, damage.
- Low/out-of-stock.

Phase 4 — POS & Sales:
- Search/scanner/cart/discount/payment/due.
- Invoice and print.
- Transaction-safe posting.
- Sales list/detail and reversal.

Phase 5 — Customers & Suppliers:
- Profiles, opening balances, ledgers, history.

Phase 6 — Purchases & Due:
- Purchase entry/posting, supplier payments.
- Customer collection and supplier payment workflows.

Phase 7 — Returns & Expenses:
- Linked returns/refunds/restock/damage.
- Expense management.

Phase 8 — Reports:
- Sales, profit, purchase, stock, customer due, supplier due, expenses, returns.

Phase 9 — Backup & Restore:
- Full JSON backup.
- Legacy import, preview, dedupe, transactional restore and reconciliation.

Phase 10 — Offline & Android:
- Offline cache/queue and synchronization.
- Capacitor Android packaging and device tests.

Phase 11 — Launch:
- Full test checklist, security review, backup/restore test, live deployment, owner guide.

## 26. TESTING CHECKLIST
Test at minimum:
- Product creation generates unique code.
- Barcode preview and printed label scan correctly.
- Duplicate product/barcode rejected.
- Cost code maps exactly as legacy behavior; invalid code rejected; secret never exposed.
- Product edit does not accidentally alter stock/Product Code.
- Category delete does not delete products.
- Purchase receipt increases stock exactly once.
- Sale decreases stock exactly once, including double-click/network retry.
- Sale discount and payment math correct.
- Partial payment and due ledger correct.
- Customer collection reduces due correctly.
- Supplier payment reduces payable correctly.
- Opening balances import once and are not profit/sales.
- Return quantity limit enforced; refund and stock handled correctly.
- Damaged return not sellable.
- Expense impacts net profit once.
- Reports reconcile with source transactions.
- Cancel/reversal preserves audit trail and reverses correctly.
- Backup contains all necessary records and no credentials.
- Restore preview accurate; failed restore leaves data unchanged.
- Repeat import does not duplicate records/balances.
- Legacy IDs/Product Codes/barcodes preserved.
- RLS blocks other accounts.
- Cost/profit screens protected.
- Mobile menu, forms, scanner, printing, pagination work.
- Offline status and sync failures honest.
- Android app works on real device.
- No product/category images anywhere.
- No demo data in production.

## 27. IMPLEMENTATION WORK RULES FOR FUTURE CHATGPT
When this master copy is provided in a future conversation:
1. Treat it as the approved baseline specification for JR FASHION POS.
2. Before changing code, inspect the latest ZIP/repository files supplied in that conversation. Do not assume previous source is still current.
3. Do not start coding until the user confirms which phase/task to begin, unless they explicitly request implementation.
4. Explain in Bangla, but keep the app UI in English.
5. Prefer complete, copy-paste-ready code with exact file paths when requested; avoid vague snippets. If file delivery is requested, provide verified downloadable files.
6. Preserve working functionality; identify files affected and explain migration risks.
7. Never invent the old purchase-cost-code mapping. Inspect the old code/ZIP first.
8. No product images and no category images—do not add these later.
9. Do not change the barcode label's default shop name SHAFIQ or the required `PRICE:` text unless the owner explicitly changes it.
10. Keep Product List actions Edit / View / Print.
11. Never regenerate legacy Product Codes/barcodes during migration/import.
12. Do not use demo/fake business data as if real.
13. For database changes, provide migration SQL and explain backup/rollback.
14. Test each phase against the checklist before moving forward.
15. Ask only necessary clarification questions; do not repeatedly ask for decisions already settled in this master plan.
16. Maintain a change log and update this master plan only when the owner approves a requirement change.

## 28. APPROVAL / CHANGE CONTROL
This document is the master baseline, not a claim that every technical detail is already implemented. During development, any unavoidable technical choice (barcode standard, costing method, schema, offline conflict behavior, printer specifics) must be documented and explained before it changes a business rule. Proposed changes must identify:
- Existing rule
- Reason for change
- Impact on data/workflow
- Migration/testing required
Proceed only after owner approval for material changes.

END OF MASTER PLAN
