// Run: node tests/unit/product.test.mjs   (no dependencies)
import * as P from '../../public/js/modules/product-logic.js';
import { DEFAULT_COST_MAP } from '../../public/js/modules/settings-logic.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const good = { name: ' Cotton  Shirt ', category_id: '', cost_code: 'sLL', selling_price: '1,250.50', opening_stock: '12', low_stock: '3', description: '', status: 'active' };
const v = (o = {}, mode = 'add') => P.validateProduct({ ...good, ...o }, { mode, costMap: DEFAULT_COST_MAP });

t('money plain', P.parseMoney('850').value === 850);
t('money with comma and decimals', P.parseMoney('1,250.50').value === 1250.5);
t('money 3 decimals rejected', !P.parseMoney('1.234').ok);
t('money negative rejected', !P.parseMoney('-5').ok);
t('money letters rejected', !P.parseMoney('abc').ok);
t('money too big rejected', P.parseMoney('99999999').error === 'big');
t('whole empty -> null', P.parseWhole('').value === null);
t('whole decimal rejected', !P.parseWhole('2.5').ok);

t('valid product', v().ok);
t('name cleaned', v().values.name === 'Cotton Shirt');
t('price parsed', v().values.selling_price === 1250.5);
t('category empty -> null', v().values.category_id === null);
t('opening stock number', v().values.opening_stock === 12);
t('opening stock blank -> 0', v({ opening_stock: '' }).values.opening_stock === 0);
t('low stock blank -> null (use default)', v({ low_stock: '' }).values.low_stock === null);
t('name required', v({ name: '' }).errors.name);
t('cost code required', v({ cost_code: '' }).errors.cost_code);
t('cost code with unknown letter', v({ cost_code: 'sXZ' }).errors.cost_code);
t('cost code is case-sensitive', v({ cost_code: 'SLL' }).errors.cost_code === undefined && v({ cost_code: 'sLL' }).ok);
t('price required', v({ selling_price: '' }).errors.selling_price);
t('negative opening stock rejected', v({ opening_stock: '-1' }).errors.opening_stock);
t('edit mode ignores opening stock', v({ opening_stock: 'zzz' }, 'edit').ok);
t('description too long', v({ description: 'x'.repeat(501) }).errors.description);
t('bad status', v({ status: 'x' }).errors.status);

t('barcode = code-costcode', P.buildBarcode('1085', 'sLL') === '1085-sLL');
t('add: database assigns barcode', P.barcodeToSave({ mode: 'add' }) === null);
t('edit: follows new cost code', P.barcodeToSave({ mode: 'edit', productCode: '1006', costCode: 'sLe', currentBarcode: '1006-sLL', keepBarcode: false }) === '1006-sLe');
t('edit: keep ticked keeps barcode', P.barcodeToSave({ mode: 'edit', productCode: '1006', costCode: 'sLe', currentBarcode: '1006-sLL', keepBarcode: true }) === '1006-sLL');
t('preview add uses next code', P.previewBarcode({ mode: 'add', nextCodeText: '1085', costCode: ' sLL ' }) === '1085-sLL');
t('preview empty cost -> null', P.previewBarcode({ mode: 'add', nextCodeText: '1085', costCode: '' }) === null);
t('legacy edit with unchanged cost keeps old barcode string', P.barcodeToSave({ mode: 'edit', productCode: '1006', costCode: 'sLL', currentBarcode: '1006-sLL', keepBarcode: false }) === '1006-sLL');

t('db error: duplicate barcode', P.mapDbError({ error: 'This barcode already exists on another product' }).field === 'cost_code');
t('db error: invalid cost code', P.mapDbError({ error: 'Invalid purchase cost code' }).field === 'cost_code');
t('db error: network', /Cannot reach/.test(P.mapDbError({ networkError: true }).message));
t('db error: unknown passes through', P.mapDbError({ error: 'boom' }).message === 'boom');
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
