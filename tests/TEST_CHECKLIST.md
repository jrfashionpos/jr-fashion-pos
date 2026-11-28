# JR Fashion POS test checklist

## Task 23 — Expenses (local tests passed; live Supabase pending)
- [ ] Run `supabase/updates/009_expenses_management.sql` in the connected project's SQL Editor.
- [ ] Reload app; Expense list loads with starter categories.
- [ ] Add category; duplicate case-insensitive name is rejected.
- [ ] Delete unused category; used category cannot be deleted.
- [ ] Add expense with title, amount, date, category, payment method, reference and note.
- [ ] Reject empty title, zero/negative, 3+ decimal places, future date and bad method.
- [ ] Verify active expense is counted in totals and list.
- [ ] Filter by status/category/date/search and paginate.
- [ ] Export filtered report to PDF.
- [ ] View expense details.
- [ ] Cancel expense with reason; active total drops, cancelled total rises; history remains.
- [ ] Cancel again is rejected; reason is present in audit log.
- [ ] Verify non-owner cannot call `void_expense` or read/write expense rows.

## Task 22 — Customer Returns (live Supabase still pending)
- [ ] Test `post_return` quantity limit, stock effect, due/refund and return receipt.
- [ ] Test `void_return` reverses stock/due correctly and refuses second reversal.


## Task 24 — Dashboard & Reports (local tests passed; live Supabase pending)
- [ ] Run updated `supabase/updates/007_reports_views.sql` after the base setup and other updates.
- [ ] Confirm Task 23 migration `supabase/updates/009_expenses_management.sql` is installed (Dashboard reads the expense view).
- [ ] Confirm Dashboard loads all real records without demo values.
- [ ] Verify Today and Month filters use Asia/Dhaka dates.
- [ ] Confirm voided sales/purchases/returns/payments/expenses are excluded from operational totals.
- [ ] Compare Sales, Paid, Due, Return, Discount and Profit figures against Sales list and invoices.
- [ ] Verify return profit uses returned item value less returned item cost.
- [ ] Verify cash-in/out reports do not count due collection as a new sale.
- [ ] Confirm Current Customer Due and Supplier Due match Due Management.
- [ ] Confirm stock quantity and stock valuations match Stock/Product lists.
- [ ] Confirm low/out-of-stock alert click-throughs.
- [ ] Confirm recent sales, purchases, returns and expenses links/rows.
- [ ] Verify all seven Reports tabs and custom date range.
- [ ] Export each report to PDF and check Bangla/BDT rendering.
- [ ] Confirm cash report is cash-flow only (opening drawer cash/closing cash is not recorded by this app yet).
- [ ] Check mobile layout and refresh button.
