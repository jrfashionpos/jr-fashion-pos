// Run: node tests/unit/backup.test.mjs   (no dependencies)
import * as B from '../../public/js/modules/backup-logic.js';
import fs from 'node:fs';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const bk = B.buildBackup({ schemaVersion: '1.17.0', createdAt: '2026-11-26T10:00:00Z', tables: { products: [{ id: 'a' }, { id: 'b' }], customers: [{ id: 'c' }] } });
t('build: format, counts, every table present', bk.type === 'FULL_BACKUP' && bk.format_version === '2.0' && bk.counts.products === 2 && bk.counts.customers === 1 && bk.counts.sales === 0 && B.BACKUP_TABLES.every(k => Array.isArray(bk.tables[k])));
t('detect: new / old / unknown', B.detectBackupKind(bk) === 'new' && B.detectBackupKind({ type: 'FULL_BACKUP', version: '3.2', data: {} }) === 'old' && B.detectBackupKind({}) === 'unknown' && B.detectBackupKind(null) === 'unknown');
t('validate: good file', B.validateNewBackup(bk).ok);
t('validate: count mismatch refused', !B.validateNewBackup({ ...bk, counts: { ...bk.counts, products: 5 } }).ok);
t('validate: table not a list refused', !B.validateNewBackup({ ...bk, tables: { ...bk.tables, sales: {} } }).ok);
t('validate: wrong format refused', !B.validateNewBackup({ ...bk, format_version: '9.0' }).ok);
t('file name uses Dhaka time', B.backupFileName(new Date('2026-11-26T18:30:05Z')) === 'JR-FASHION-POS-Backup-2026-11-27-003005.json');
t('no secrets tables in the list', !B.BACKUP_TABLES.some(k => /owner|auth|session|pin|token|meta/.test(k)));
const res = { dry_run: true, settings: true, tables: { products: { in_file: 78, new: 70, added: 0 }, customers: { in_file: 102, new: 0, added: 0 }, sales: { in_file: 0, new: 0, added: 0 } } };
const rows = B.restoreRows(res);
t('preview rows: only tables with records', rows.length === 2 && rows[0].key === 'products' && rows[0].add === 70 && rows[0].skip === 8 && rows[1].add === 0 && rows[1].skip === 102);
t('total to add', B.totalToAdd(res) === 70);
t('done rows use "added"', B.restoreRows({ tables: { products: { in_file: 10, new: 9, added: 9 } } }, { done: true })[0].add === 9);
// every backed-up table exists in the setup SQL and restore_all restores the same list
const sql = fs.readFileSync(new URL('../../supabase/setup/JR_POS_SETUP.sql', import.meta.url), 'utf8');
t('every backup table exists in the setup SQL', B.BACKUP_TABLES.every(k => sql.includes(`create table if not exists public.${k} (`)));
const fn = sql.slice(sql.indexOf('function public.restore_all'));
const listed = [...fn.slice(fn.indexOf('array['), fn.indexOf('];')).matchAll(/'(\w+)'/g)].map(m => m[1]);
t('restore_all restores exactly the backed-up tables (settings handled separately)', JSON.stringify(listed) === JSON.stringify(B.BACKUP_TABLES.filter(k => k !== 'settings')));
t('restore_all defined once', sql.split('create or replace function public.restore_all(').length === 2);
console.log(fail ? `${fail} FAILED` : 'ALL PASSED'); process.exit(fail ? 1 : 0);
