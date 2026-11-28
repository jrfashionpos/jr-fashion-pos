// Run: node tests/unit/settings.test.mjs   (no dependencies)
import * as L from '../../public/js/modules/settings-logic.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };

t('shop ok + trims', L.validateShop({ shop_name: ' JR ', phone: '', address: '' }).values.shop_name === 'JR');
t('shop name required', !L.validateShop({ shop_name: ' ' }).ok);
t('phone bad rejected', L.validateShop({ shop_name: 'a', phone: 'abc' }).errors.phone);
t('phone empty -> null', L.validateShop({ shop_name: 'a', phone: '' }).values.phone === null);

t('label ok', L.validateLabel({ label_shop_name: 'SHAFIQ', label_width_mm: '50', label_height_mm: '30' }).ok);
t('label width too small', L.validateLabel({ label_shop_name: 'S', label_width_mm: 5, label_height_mm: 30 }).errors.label_width_mm);
t('label name required', L.validateLabel({ label_shop_name: '', label_width_mm: 50, label_height_mm: 30 }).errors.label_shop_name);
t('label number as number', L.validateLabel({ label_shop_name: 'S', label_width_mm: '58', label_height_mm: '40' }).values.label_width_mm === 58);

t('invoice ok', L.validateInvoice({ invoice_prefix: 'INV-', invoice_pad: '4', invoice_footer: 'x' }).ok);
t('invoice return policy kept and limited', L.validateInvoice({ invoice_prefix: '', invoice_pad: '4', invoice_footer: '', return_policy: ' Exchange in 7 days ' }).values.return_policy === 'Exchange in 7 days' && !L.validateInvoice({ invoice_prefix: '', invoice_pad: '4', invoice_footer: '', return_policy: 'x'.repeat(301) }).ok);
t('invoice pad must be integer 1-10', L.validateInvoice({ invoice_prefix: '', invoice_pad: '0', invoice_footer: '' }).errors.invoice_pad);
t('invoice pad decimal rejected', !L.validateInvoice({ invoice_prefix: '', invoice_pad: '2.5', invoice_footer: '' }).ok);

t('purchase numbering ok', L.validatePurchaseNumbering({ purchase_prefix: 'PUR-', purchase_pad: '4' }).ok);
t('purchase numbering pad checked', !L.validatePurchaseNumbering({ purchase_prefix: 'P', purchase_pad: '0' }).ok && !L.validatePurchaseNumbering({ purchase_prefix: 'x'.repeat(11), purchase_pad: '4' }).ok);
t('prefix empty ok', L.validateProductCodePrefix('').ok);
t('prefix JRF- ok', L.validateProductCodePrefix('JRF-').ok);
t('prefix with space rejected', !L.validateProductCodePrefix('J R').ok);
t('prefix too long rejected', !L.validateProductCodePrefix('ABCDEFG').ok);

t('reminder ok', L.validateReminder({ reminder_template: 'Due {due}', reminder_channel: 'sms' }).ok);
t('reminder needs {due}', L.validateReminder({ reminder_template: 'Please pay', reminder_channel: 'sms' }).errors.reminder_template);
t('reminder channel checked', L.validateReminder({ reminder_template: '{due}', reminder_channel: 'fax' }).errors.reminder_channel);
t('reminder preview fills all tokens', L.reminderPreview('{customer}|{invoice}|{due}|{shop}|{due}', { customer: 'A', invoice: 'B', due: 'C', shop: 'D' }) === 'A|B|C|D|C');

const def = L.mapToLetters(L.DEFAULT_COST_MAP);
t('default map -> letters by digit', def.join('') === 'LrRaAsSeEl');
const rt = L.lettersToMap(def).map;
t('letters -> default map round trip', Object.keys(L.DEFAULT_COST_MAP).length === 10 && Object.entries(L.DEFAULT_COST_MAP).every(([k, v]) => rt[k] === v));
t('duplicate letter rejected', !L.lettersToMap(['L','r','R','a','A','s','S','e','E','L']).ok);
t('capital and small are different letters', L.lettersToMap(def).ok);
t('digit as letter rejected', !L.lettersToMap(['1','r','R','a','A','s','S','e','E','l']).ok);
t('empty slot rejected', !L.lettersToMap(['', 'r','R','a','A','s','S','e','E','l']).ok);
t('decode sLL = 500 (old default)', L.decodeWithMap('sLL', L.DEFAULT_COST_MAP) === 500);
t('decode unknown letter -> null', L.decodeWithMap('sXZ', L.DEFAULT_COST_MAP) === null);
t('decode empty -> null', L.decodeWithMap('', L.DEFAULT_COST_MAP) === null);
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
