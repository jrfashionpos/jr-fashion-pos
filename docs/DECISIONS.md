# Owner decisions (approved)
1. New Supabase project; nothing from the old project is reused or touched.
2. One Supabase project per shop; the shop enters its Project URL + Publishable key on the Setup screen.
3. One Setup SQL per shop, safe to re-run. Later features arrive as numbered update SQL files.
4. Barcode = ProductCode-CostCode (e.g. 1085-sLL). Owner accepts cost letters in the barcode (approved exception to "no cost on labels").
5. The 78 legacy products keep their barcodes exactly. Product codes continue from 1085. Prefix JRF- is OFF by default (Settings).
6. Settings -> Cost Code Mapping, default = legacy (R=2 r=1 A=4 a=3 S=6 s=5 E=8 e=7 L=0 l=9). Changing it affects NEW products only.
7. Backup includes everything and never passwords, tokens or PINs.
8. After each task the assistant names the next task.
9. Project must upload to GitHub and deploy on Cloudflare Pages (output dir `public`, no build step).

## Open items from the legacy data
- Customer due totals disagree (sales due 36,430 vs customer currentDue 162,590): confirm before import.
- Old sales rarely linked to products (2 of 382 items): old stock cannot be re-derived from sales.
- One test return (isDiagnosticTest) is skipped.

## Added requirements (owner, 2026-11-22)
10. **PDF everywhere:** every list/report (products, categories, sales, stock, customers, suppliers, dues, returns, expenses, reports) and every single document (invoice, purchase, ledger) has an "Export PDF" button that respects the current search/filters. Method: browser print-to-PDF with a clean print layout (handles Bangla text correctly, no heavy library). Shared code: public/js/core/export.js.
11. **Payment reminders (তাগাদা):** after a sale with due, and from Customers / Due Management, a "Send reminder" button opens WhatsApp or SMS with a ready message (customer name, invoice, due amount, shop name). No paid API. Message template editable in Settings. Bangladesh numbers 01XXXXXXXXX are converted to 8801XXXXXXXXX. Reminders are logged (who, when, channel) so the owner can see what was already sent. Shared code: public/js/core/reminders.js.
12. **Label printer:** owner has an MP58 (58 mm thermal, Bluetooth). Phase 2 = exact label preview + system print + PDF. Direct MP58 printing from a phone needs the Android app (old MP58T plugin as reference), so it is built with Phase 10 unless the owner asks to bring it forward. Owner's old barcode app/ZIP will be reviewed at the start of Phase 2.

## Label printing (owner, 2026-11-22)
13. Owner prints labels from a PHONE on an MP 58T over Bluetooth, so the Android app is built early (GitHub workflow). New app id com.jrfashion.pos (does not touch the old barcode app).
14. Label = 38 x 25 mm (old app). Lines: shop name, product name, Code 128 barcode, barcode text, "Price: 850". No taka sign (printer font is ASCII only). Supersedes the master plan line "PRICE: ৳…".
15. Label top line comes from Settings -> Label name (the owner's printed label says "Jr fashion"; the default SHAFIQ can be changed there).
16. Bangla product names print as "?" on this printer (ASCII font). English names are recommended for labels.

## Invoices (owner, 2026-11-22)
17. Invoice sizes: 58 mm and 80 mm receipt, A4. Default 58 mm. Cost, profit and cost code never appear on an invoice.
18. Receipts are printed through the normal print dialog (and Android print screen / Save as PDF). Receipt printing straight to the MP 58T over Bluetooth is NOT built: it is only known to work in label (TSPL) mode, so it needs a test with the owner's printer first.

## Purchases (2026-11-22)
19. Costing method = last purchase cost. When a purchase is saved with "use these prices as new cost" ticked (default), each product's cost becomes the last unit cost on that purchase, rounded to a whole taka, and its cost code letters are re-encoded with the Settings mapping. Barcodes are NOT changed (printed labels stay valid); editing the product later offers the new barcode.
20. A purchase is never edited: cancel it with a reason and enter it again. Cancelling is refused if some of the purchased items were already sold (unless negative stock is allowed). Money already paid to the supplier is not returned by the system.

## Purchases (decided while building, 2026-11-22 - owner can change)
19. Costing method: product cost stays as set in the product; a purchase line can optionally become the new product cost (whole taka only). Barcodes never change because of a purchase.
20. Supplier payments after purchase are ledger entries (Due Management); purchases.paid = paid at purchase time.
21. A purchase cannot be cancelled once its goods were sold: use a supplier return (later).

## Due Management (decided while building, 2026-11-24 - owner can change)
22. A payment can never be more than the current due (customer or supplier). Advance / credit balances are not created by this screen; use a ledger adjustment later if the owner needs them.
23. Every payment gets a receipt number (RCV-0001 for money received from a customer, PAY-0002 for money paid to a supplier; one shared counter). A saved payment is never edited or deleted: it is cancelled with a reason, which adds a reversing ledger entry and keeps the original visible. The system moves no money by itself.
24. Receipts and vouchers print through the normal print dialog (Save as PDF), like the other documents. They never show cost or profit.
