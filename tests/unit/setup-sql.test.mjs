// Run: node tests/unit/setup-sql.test.mjs   (no dependencies)
import fs from 'node:fs';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const root = new URL('../../supabase/', import.meta.url);
const read = f => fs.readFileSync(new URL(f, root), 'utf8');
const setup = read('setup/JR_POS_SETUP.sql').toLowerCase();
const names = sql => [...sql.toLowerCase().matchAll(/^create (?:or replace )?(?:table(?: if not exists)?|view|function)\s+(public\.\w+)/gm)].map(m => m[1]);
const missing = fs.readdirSync(new URL('updates/', root)).flatMap(f => names(read('updates/' + f))).filter(n => !setup.includes(n));
t('setup has every table, view and function of the updates ' + missing.join(), !missing.length);
t('no begin/commit lines', !/^(begin|commit);/m.test(setup));
process.exit(fail ? 1 : 0);
