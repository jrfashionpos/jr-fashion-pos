// Run: node tests/unit/track.test.mjs   (no dependencies)
import * as T from '../../public/js/shop/track-logic.js';
import { parseRoute } from '../../public/js/shop/shop-logic.js';
import fs from 'node:fs';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
t('route', parseRoute('#/track').page === 'track');
t('order number', T.normalizeOrderNo('ON-1001') === 1001 && T.normalizeOrderNo('১০০১') === 1001 && T.normalizeOrderNo('abc') === null);
t('form', T.checkTrack({ order: '1001', mobile: '+8801712345678' }).ok && !T.checkTrack({}).ok);
t('steps', T.timeline({ status: 'processing' }).map(x => x.state).join() === 'done,done,now,todo,todo');
t('delivered', T.timeline({ status: 'delivered' }).every(x => x.state === 'done'));
t('cancelled', T.timeline({ status: 'cancelled', history: [] }).map(x => x.state).join() === 'done,stop');
const sql = fs.readFileSync(new URL('../../supabase/updates/019_order_tracking.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
t('no private fields', !/customer_name|address|admin_note|shipping_note|cost/.test(sql));
const { discountPercent } = await import('../../public/js/shop/shop-logic.js');
t('discount percent', discountPercent(750, 650) === 13 && discountPercent(1000, 750) === 25 && discountPercent(500, 500) === 0 && discountPercent(undefined, 5) === 0);
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
