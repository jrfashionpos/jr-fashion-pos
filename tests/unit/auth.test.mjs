// Run: node tests/unit/auth.test.mjs   (no dependencies)
const store = new Map();
globalThis.localStorage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
const { saveConfig, getConfig } = await import('../../public/js/core/config.js');
const auth = await import('../../public/js/core/auth.js');
const { rpc } = await import('../../public/js/core/supabase-client.js');
saveConfig({ url: 'https://x.supabase.co', key: 'sb_publishable_k' });

let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const calls = [];
const reply = (status, data) => ({ status, ok: status < 300, json: async () => data });
const now = () => Math.floor(Date.now() / 1000);
const tok = (extra = {}) => ({ access_token: 'AT1', refresh_token: 'RT1', expires_in: 3600, user: { id: 'u1', email: 'o@x.com' }, ...extra });
const mock = fn => { globalThis.fetch = async (url, opt) => { calls.push({ url, opt }); return fn(url, opt); }; };

mock(() => reply(200, tok()));
let r = await auth.signIn(' o@x.com ', 'secret123');
t('signIn ok + session saved', r.ok && auth.getSession().access_token === 'AT1');
t('signIn sends trimmed email to password grant', calls.at(-1).url.includes('grant_type=password') && JSON.parse(calls.at(-1).opt.body).email === 'o@x.com');
t('signIn sends apikey header', calls.at(-1).opt.headers.apikey === getConfig().key);

mock(() => reply(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }));
r = await auth.signIn('o@x.com', 'bad');
t('wrong password message', !r.ok && r.error === 'Wrong email or password.');
mock(() => reply(400, { error_code: 'email_not_confirmed', msg: 'Email not confirmed' }));
t('unconfirmed email message', /confirm your email/i.test((await auth.signIn('a@b.c', 'x')).error));
mock(async () => { throw new TypeError('offline'); });
t('network message', /Cannot reach/.test((await auth.signIn('a@b.c', 'x')).error));

mock(() => reply(200, { id: 'u2', email: 'n@x.com' }));
r = await auth.signUp('n@x.com', 'secret123');
t('signUp needs confirmation when no token', r.ok && r.needsConfirmation === true);
mock(() => reply(200, tok()));
t('signUp with auto-confirm gives session', (await auth.signUp('n@x.com', 'secret123')).session.access_token === 'AT1');
mock(() => reply(422, { error_code: 'user_already_exists', msg: 'User already registered' }));
t('signUp duplicate message', /already has an account/.test((await auth.signUp('n@x.com', 'secret123')).error));

// valid token reused, no refresh call
mock(() => reply(200, tok()));
await auth.signIn('o@x.com', 'secret123'); calls.length = 0;
t('fresh token returned without network', (await auth.getAccessToken()) === 'AT1' && calls.length === 0);

// expiring token triggers refresh
store.set('jrpos.session.v1', JSON.stringify({ access_token: 'OLD', refresh_token: 'RT1', expires_at: now() + 10, user: {} }));
mock(() => reply(200, tok({ access_token: 'NEW', refresh_token: 'RT2' })));
t('expiring token refreshed', (await auth.getAccessToken()) === 'NEW' && auth.getSession().refresh_token === 'RT2');

// refresh rejected -> signed out
store.set('jrpos.session.v1', JSON.stringify({ access_token: 'OLD', refresh_token: 'BAD', expires_at: now() - 5, user: {} }));
mock(() => reply(400, { error: 'invalid_grant' }));
t('rejected refresh clears session', (await auth.getAccessToken()) === null && auth.getSession() === null);

// offline refresh keeps session
store.set('jrpos.session.v1', JSON.stringify({ access_token: 'OLD', refresh_token: 'RT', expires_at: now() - 5, user: {} }));
mock(async () => { throw new TypeError('offline'); });
t('offline keeps old session', (await auth.getAccessToken()) === 'OLD');

// rpc sends user token; claim/owner
store.set('jrpos.session.v1', JSON.stringify({ access_token: 'AT9', refresh_token: 'RT', expires_at: now() + 3000, user: {} }));
mock(() => reply(200, true));
await rpc('is_owner');
t('rpc sends Bearer user token', calls.at(-1).opt.headers.Authorization === 'Bearer AT9' && calls.at(-1).url.endsWith('/rpc/is_owner'));
t('isOwner true', (await auth.isOwner()).owner === true);
t('claimOwnership ok', (await auth.claimOwnership()).owner === true);
mock(() => reply(200, false));
t('isOwner false', (await auth.isOwner()).owner === false);

// signOut calls logout and clears
mock(() => reply(204, null)); calls.length = 0;
await auth.signOut();
t('signOut clears session + calls logout', auth.getSession() === null && calls[0].url.endsWith('/auth/v1/logout'));

console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
