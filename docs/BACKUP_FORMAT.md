# BACKUP FORMAT (new software)
One button -> one JSON file with EVERYTHING.

```
{
  "app": "JR FASHION POS",
  "type": "FULL_BACKUP",
  "format_version": "2.0",
  "schema_version": "<from app_meta>",
  "created_at": "<UTC time>",
  "counts": { "<table>": <rows>, ... },
  "tables": {
    "settings": [...], "categories": [...], "products": [...], "product_barcode_history": [...],
    "stock_movements": [...], "customers": [...], "customer_ledger": [...],
    "suppliers": [...], "supplier_ledger": [...], "sales": [...], "sale_items": [...],
    "sale_payments": [...], "purchases": [...], "purchase_items": [...], "purchase_payments": [...],
    "returns": [...], "return_items": [...], "expense_categories": [...], "expenses": [...], "due_payments": [...],
    "audit_logs": [...], "import_records": [...], "reminder_log": [...]
  }
}
```
**Never included:** passwords, login tokens, sessions, PIN, Supabase keys.
**Sensitive:** the file contains purchase costs and the cost-code mapping - keep it private.
**Rule:** when a new table is added in an update SQL, it must be added to this list and to the export/restore functions, and tested.

**Restore:** choose file -> preview (counts, what will be added/skipped) -> one database transaction -> if anything fails nothing changes -> repeat restore does not duplicate (import_records).
**Old format:** a file with `type: FULL_BACKUP` and `version: 3.2` and a `data` object (old localStorage dump) is detected automatically and converted using docs/LEGACY_MIGRATION_MAP.md.

## How it works in the app (v0.21.0, Setup SQL 1.17.0)
- **Download full backup** (Backup & Restore page): reads every table above page by page, checks the counts, saves `JR-FASHION-POS-Backup-<date>-<time>.json`, and records the time (shown as "Last backup").
- **Restore**: the same file chooser accepts this app's backup and the old app's (3.x) backup; the type is detected automatically.
  - This app's file -> `restore_all(p, true)` previews what would be added -> `restore_all(p, false)` does it in one transaction.
  - Restore **adds only what is missing** (matched by record id). Existing records are never changed or deleted, so restoring twice does not duplicate. Shop settings from the file replace the current settings, but counters (invoice, product code, receipt numbers...) never go backwards.
  - To really test a restore, restore into a **fresh/empty** Supabase project (same Setup SQL). Restoring into the same database shows "already here" for everything.
- Old app file -> `import_legacy()` (see docs/LEGACY_MIGRATION_MAP.md).
- Limit: the whole file is sent in one request. Fine for a shop of this size; if the file ever becomes very large (many MB) restore will need to be split.
