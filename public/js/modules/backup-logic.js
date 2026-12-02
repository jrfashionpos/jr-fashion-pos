/*
FILE: public/js/modules/backup-logic.js
PURPOSE: Rules for the new app's own FULL backup file (docs/BACKUP_FORMAT.md): which tables, how the file is built,
         how a file is recognised (this app / old app 3.x / something else), file name, preview rows.
         Pure functions, no network.
PHASE: 9   STATUS: written (v0.21.0)
*/
export const APP_NAME = 'JR FASHION POS';
export const FORMAT_VERSION = '2.0';

/** Order matters: parents before children. Never includes passwords, tokens, PIN or keys (none of these tables hold them). */
export const BACKUP_TABLES = [
  'settings', 'categories', 'products', 'online_products', 'landing_pages', 'online_shop', 'online_orders', 'online_order_items', 'landing_orders', 'shop_reviews', 'shop_videos', 'shop_slides', 'product_barcode_history', 'stock_movements',
  'customers', 'customer_ledger', 'suppliers', 'supplier_ledger',
  'sales', 'sale_items', 'sale_payments', 'purchases', 'purchase_items', 'purchase_payments',
  'returns', 'return_items', 'expense_categories', 'expenses', 'due_payments',
  'audit_logs', 'import_records', 'reminder_log',
];

export const TABLE_LABEL = {
  settings: 'Settings', categories: 'Categories', products: 'Products', online_products: 'Online products', landing_pages: 'Landing pages', landing_orders: 'Landing page orders', shop_reviews: 'Customer reviews', shop_videos: 'Shop videos', shop_slides: 'Shop slider', online_shop: 'Online shop settings', online_orders: 'Online orders', online_order_items: 'Online order items', product_barcode_history: 'Old barcodes',
  stock_movements: 'Stock movements', customers: 'Customers', customer_ledger: 'Customer ledger',
  suppliers: 'Suppliers', supplier_ledger: 'Supplier ledger', sales: 'Sales', sale_items: 'Sale items',
  sale_payments: 'Sale payments', purchases: 'Purchases', purchase_items: 'Purchase items',
  purchase_payments: 'Purchase payments', returns: 'Returns', return_items: 'Return items',
  expense_categories: 'Expense categories', expenses: 'Expenses', due_payments: 'Due payments / receipts',
  audit_logs: 'Activity log', import_records: 'Import records', reminder_log: 'Reminders sent',
};

export function buildBackup({ schemaVersion, createdAt, tables }) {
  const counts = {};
  const out = {};
  for (const t of BACKUP_TABLES) { out[t] = Array.isArray(tables[t]) ? tables[t] : []; counts[t] = out[t].length; }
  return { app: APP_NAME, type: 'FULL_BACKUP', format_version: FORMAT_VERSION, schema_version: schemaVersion || '0.0.0', created_at: createdAt, counts, tables: out };
}

/** JR-FASHION-POS-Backup-2026-11-26-153045.json  (Dhaka time) */
export function backupFileName(now = new Date()) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(now).reduce((o, x) => (o[x.type] = x.value, o), {});
  return `JR-FASHION-POS-Backup-${p.year}-${p.month}-${p.day}-${p.hour}${p.minute}${p.second}.json`;
}

/** 'new' = made by this app, 'old' = old app version 3.x, 'unknown' otherwise */
export function detectBackupKind(obj) {
  if (!obj || typeof obj !== 'object') return 'unknown';
  if (obj.type === 'FULL_BACKUP' && obj.format_version && obj.tables && typeof obj.tables === 'object') return 'new';
  if (obj.type === 'FULL_BACKUP' && /^3\./.test(String(obj.version ?? '')) && obj.data) return 'old';
  return 'unknown';
}

export function validateNewBackup(obj) {
  if (detectBackupKind(obj) !== 'new') return { ok: false, error: 'This is not a full backup file of this app.' };
  if (String(obj.format_version) !== FORMAT_VERSION) return { ok: false, error: `Backup format ${obj.format_version} is not supported (need ${FORMAT_VERSION}).` };
  for (const t of BACKUP_TABLES) if (obj.tables[t] != null && !Array.isArray(obj.tables[t])) return { ok: false, error: `The backup is damaged: "${t}" is not a list.` };
  const bad = BACKUP_TABLES.filter(t => Array.isArray(obj.tables[t]) && obj.counts && obj.counts[t] != null && obj.counts[t] !== obj.tables[t].length);
  if (bad.length) return { ok: false, error: `The backup is damaged: the record count of ${bad.map(t => TABLE_LABEL[t]).join(', ')} does not match. Download the backup again.` };
  return { ok: true };
}

/** result of restore_all() -> rows for the preview / result table (only tables that have records in the file) */
export function restoreRows(result, { done = false } = {}) {
  const t = (result && result.tables) || {};
  return BACKUP_TABLES.filter(k => k !== 'settings' && t[k] && t[k].in_file > 0).map(k => {
    const added = done ? t[k].added : t[k].new;
    return { key: k, label: TABLE_LABEL[k], inFile: t[k].in_file, add: added, skip: t[k].in_file - added };
  });
}
export const totalToAdd = (result, opts) => restoreRows(result, opts).reduce((s, r) => s + r.add, 0);
