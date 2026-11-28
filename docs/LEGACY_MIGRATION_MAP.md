# LEGACY -> NEW mapping (from JR-POS-Full-Backup-2026-11-21, version 3.2)

| Old key (localStorage) | Old count | New table / field | Notes |
|---|---|---|---|
| jrProducts | 78 | products | legacy_id=id, product_code=productCode, barcode=barcode (kept exactly), cost_code=buyingCode, purchase_cost=buyingPrice, selling_price, low_stock_alert |
| jrProducts.openingStock | - | stock_movements (opening) | one movement per product |
| jrStockMoves | 36 | stock_movements | signed qty -> adjustment_in / adjustment_out |
| jrProductCodeSequence | 1084 | settings.product_code_next | set to 1085 (max code + 1) |
| jrCustomers | 101 | customers + customer_ledger(opening) | **owner must confirm which due figure is right** (currentDue total 162,590 vs sales due 36,430) |
| jrSales | 205 | sales + sale_items (+ sale_payments) | legacy_id=id; most items have no productId -> imported by name, stock not touched |
| jrDuePayments | 24 | customer_ledger (collection, negative) | |
| purchases | 20 | purchases + suppliers (by name) + supplier_ledger | |
| jr_pos_expenses | 67 | expenses + expense_categories | |
| jrSalesReturns | 2 | returns + return_items | skip rows with isDiagnosticTest = true |
| jrInvoiceSettings | - | settings.invoice_prefix / invoice_next | next number 225 |
| jrShopSettings / jr_fashion_store_settings | - | settings.shop_name, phone, address | logo not imported |

**Not imported (not part of this POS):** all other `jr_fashion_*` keys (online-shop: hero slides, subscribers, wishlist, cart, orders, promotions, banners, footer, newsletter), jrFashionProducts (1 online-shop item with images), appearance, printer choice.
**Never imported (secrets):** `sb-...-auth-token`, `jr_fashion_admin_session_v1`, `jr_fashion_customer_session_v1`, `jrPinSettings`.
**Rules:** product codes and barcodes are copied exactly; importing twice must not duplicate (import_records); old opening dues are opening balances, not sales.
