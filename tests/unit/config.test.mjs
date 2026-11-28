// Run: node tests/unit/config.test.mjs   (no dependencies)
import { normalizeUrl, classifyKey, getBuiltInConfig } from '../../public/js/core/config.js';
import { checkSetup } from '../../public/js/core/supabase-client.js';
let fail = 0;
const t = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); if (!cond) fail++; };
const jwt = role => 'h.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.s';

t('built-in: empty = none', getBuiltInConfig({ url: '', key: '' }) === null);
t('built-in: valid used', getBuiltInConfig({ url: 'abcd.supabase.co', key: 'sb_publishable_abc' }).url === 'https://abcd.supabase.co');
t('built-in: secret key refused', getBuiltInConfig({ url: 'abcd.supabase.co', key: 'sb_secret_abc' }) === null);
t('built-in: bad url refused', getBuiltInConfig({ url: 'http://x.supabase.co', key: 'sb_publishable_abc' }) === null);
t('url: bare host gets https', normalizeUrl('abcd.supabase.co').url === 'https://abcd.supabase.co');
t('url: trailing slash ok', normalizeUrl('https://abcd.supabase.co/').url === 'https://abcd.supabase.co');
t('url: http rejected', !normalizeUrl('http://abcd.supabase.co').ok);
t('url: dashboard link rejected', !normalizeUrl('https://supabase.com/dashboard/project/x').ok);
t('url: path rejected', !normalizeUrl('https://abcd.supabase.co/rest/v1').ok);
t('url: empty rejected', !normalizeUrl('  ').ok);

t('key: publishable ok', classifyKey('sb_publishable_AbC-123_x').kind === 'publishable');
t('key: secret rejected', classifyKey('sb_secret_abc').secret === true);
t('key: anon jwt ok', classifyKey(jwt('anon')).kind === 'anon');
t('key: service_role jwt rejected', classifyKey(jwt('service_role')).secret === true);
t('key: garbage rejected', !classifyKey('hello').ok);
t('key: whitespace/newlines stripped', classifyKey(' sb_publishable_abc \n').ok);

const cfg = { url: 'https://x.supabase.co', key: 'sb_publishable_k' };
const mk = (status, body) => async () => ({ status, ok: status >= 200 && status < 300, json: async () => { if (body === undefined) throw new Error('x'); return body; } });
t('check: ok', (await checkSetup(cfg, { fetchImpl: mk(200, { schema_version: '1.0.0', has_owner: false }) })).ok);
t('check: has_owner true', (await checkSetup(cfg, { fetchImpl: mk(200, { schema_version: '1.2.0', has_owner: true }) })).data.has_owner === true);
t('check: bad key 401', (await checkSetup(cfg, { fetchImpl: mk(401, {}) })).code === 'bad_key');
t('check: missing function', (await checkSetup(cfg, { fetchImpl: mk(404, { code: 'PGRST202' }) })).code === 'not_setup');
t('check: wrong project 404', (await checkSetup(cfg, { fetchImpl: mk(404, undefined) })).code === 'wrong_project');
t('check: wrong major version', (await checkSetup(cfg, { fetchImpl: mk(200, { schema_version: '2.0.0' }) })).code === 'version');
t('check: network failure', (await checkSetup(cfg, { fetchImpl: async () => { throw new TypeError('x'); } })).code === 'network');
t('check: no config', (await checkSetup(null)).code === 'no_config');
console.log(fail ? `\n${fail} FAILED` : '\nAll passed');
process.exit(fail ? 1 : 0);
