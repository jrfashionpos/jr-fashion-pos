/* =========================================================
   JR FASHION POS - SUPABASE-FIRST STORAGE LAYER (v2)

   Supabase  = মূল ডাটাবেস (source of truth)
   LocalStorage = শুধু দ্রুত cache (app-এর synchronous কোড চালানোর জন্য)

   1) প্রতিটি page খোলার সময় (অন্য সব script চলার আগে) Supabase থেকে
      ডাটা এনে LocalStorage cache নতুন করে সাজানো হয়।
   2) কোনো কিছু add/edit (setItem) বা delete (removeItem/clear) করলে
      সাথে সাথে Supabase-এ যায়।
   3) ইন্টারনেট না থাকলে/Supabase fail করলে পরিবর্তন queue-তে থাকে
      এবং পরের সুযোগে (বা পরের page load-এ) আগে Supabase-এ পাঠানো হয়।

   এই ফাইল অবশ্যই প্রতিটি page-এর <head>-এ সবার আগে load করতে হবে।
========================================================= */
(function () {
  "use strict";
  if (window.JROnlineSync && window.JROnlineSync.__v === 2) return;

  const META_KEY = "jr_pos_online_sync_meta";
  const PENDING_KEY = "jr_pos_online_sync_pending";
  const INSTANCE_KEY = "jr_pos_instance_id";
  const VERSIONS_KEY = "jr_pos_cloud_versions";
  const MIGRATED_KEY = "jr_pos_cloud_first_mode_done";
  const SESSION_KEY = "jr_supabase_session"; // Supabase লগইন সেশন (ডিভাইসের নিজস্ব)
  const FAIL_KEY = "jr_pos_cloud_fail_at"; // sessionStorage
  const FAIL_COOLDOWN_MS = 20000;
  const TIMEOUT_MS = 15000;

  // এই key-গুলো প্রতিটি ডিভাইসের নিজস্ব; Supabase-এ যায় না।
  const EXCLUDE = new Set([
    META_KEY, PENDING_KEY, INSTANCE_KEY, VERSIONS_KEY, MIGRATED_KEY, SESSION_KEY,
    "jrPOSLoggedIn", "supabase.auth.token", "sb-access-token", "sb-refresh-token",
    "jrSaleCart", "selectedSaleCustomer", "jr_selected_printer_v1"
  ]);

  const ls = window.localStorage;
  const origSet = Storage.prototype.setItem;
  const origRemove = Storage.prototype.removeItem;
  const origClear = Storage.prototype.clear;

  const cfg = (window.JR_SUPABASE_URL && window.JR_SUPABASE_PUBLISHABLE_KEY)
    ? { url: String(window.JR_SUPABASE_URL).replace(/\/$/, ""), key: String(window.JR_SUPABASE_PUBLISHABLE_KEY) }
    : null;

  let paused = false, syncing = false, flushTimer = null, seq = 0;
  let lastError = "", offlineMode = false, loadedFromCloud = false;
  const pending = new Map(); // key -> { op: "set"|"del", n: number }
  let versions = {};          // key -> cloud updated_at (ms) যা এই ডিভাইসে আছে

  /* ---------- helpers ---------- */
  function instanceId() {
    const fixed = String(window.JR_POS_INSTANCE_ID || "").trim();
    if (fixed) return fixed;
    let id = ls.getItem(INSTANCE_KEY);
    if (!id) {
      id = (window.crypto && typeof window.crypto.randomUUID === "function")
        ? window.crypto.randomUUID()
        : "jr-" + Date.now() + "-" + Math.random().toString(16).slice(2);
      origSet.call(ls, INSTANCE_KEY, id);
    }
    return id;
  }
  function isOtherAppKey(key) {
    const k = String(key || "").trim().toLowerCase();
    return k.startsWith("mosque_") || k.startsWith("mosque-") || k.startsWith("mosquemanagement_");
  }
  function shouldSync(key) {
    if (!key || EXCLUDE.has(String(key)) || isOtherAppKey(key)) return false;
    const k = String(key).toLowerCase();
    return !(k.includes("password") || k.includes("auth_token") || k.includes("access_token") || k.includes("refresh_token"));
  }
  function apiUrl(path) { return cfg.url + "/rest/v1/jr_pos_cloud_store" + path; }
  /* ---------- Supabase Auth (email + password) ---------- */
  function readSession() {
    try {
      const o = JSON.parse(ls.getItem(SESSION_KEY) || "null");
      return (o && o.access_token && o.refresh_token) ? o : null;
    } catch (e) { return null; }
  }
  function writeSession(d, fallbackEmail) {
    const s = {
      access_token: d.access_token,
      refresh_token: d.refresh_token,
      expires_at: Date.now() + (Number(d.expires_in) || 3600) * 1000,
      email: (d.user && d.user.email) || fallbackEmail || ""
    };
    origSet.call(ls, SESSION_KEY, JSON.stringify(s));
    return s;
  }
  function clearSession() { try { origRemove.call(ls, SESSION_KEY); } catch (_) {} }
  function authUrl(p) { return cfg.url + "/auth/v1/" + p; }
  function authXhr(path, bodyObj) {
    const x = new XMLHttpRequest();
    x.open("POST", authUrl(path), false);
    x.setRequestHeader("apikey", cfg.key);
    x.setRequestHeader("Content-Type", "application/json");
    x.send(JSON.stringify(bodyObj));
    let data = null; try { data = JSON.parse(x.responseText); } catch (_) {}
    return { status: x.status, data };
  }
  /* access token নতুন করা। সার্ভার স্পষ্টভাবে অস্বীকার করলে (refresh token অচল) সেশন মুছে ফেলা হয়;
     ইন্টারনেট না থাকলে সেশন রেখে দেওয়া হয় যাতে অফলাইনে কাজ চলে। */
  function refreshSync() {
    const s = readSession(); if (!s || !cfg) return false;
    try {
      const r = authXhr("token?grant_type=refresh_token", { refresh_token: s.refresh_token });
      if (r.status >= 200 && r.status < 300 && r.data && r.data.access_token) { writeSession(r.data, s.email); return true; }
      if (r.status === 400 || r.status === 401 || r.status === 403) clearSession();
    } catch (e) { /* offline */ }
    return false;
  }
  function accessToken() {
    const s = readSession(); if (!s) return null;
    if (s.expires_at - 60000 > Date.now()) return s.access_token;
    if (navigator.onLine && refreshSync()) { const n = readSession(); if (n) return n.access_token; }
    return s.access_token;
  }
  function loginErrorText(res, data) {
    const raw = String((data && (data.error_description || data.msg || data.message || data.error)) || "");
    if (/invalid login|invalid_credentials|invalid grant/i.test(raw)) return "ইমেইল বা পাসওয়ার্ড ভুল।";
    if (/email not confirmed/i.test(raw)) return "এই ইমেইল এখনো confirm করা হয়নি (Supabase-এ Confirm user করুন)।";
    if (res.status === 429) return "অনেকবার চেষ্টা হয়েছে, কিছুক্ষণ পরে আবার চেষ্টা করুন।";
    return raw || ("লগইন ব্যর্থ (HTTP " + res.status + ")");
  }
  function hdrs(extra) {
    return Object.assign({ apikey: cfg.key, Authorization: "Bearer " + (accessToken() || cfg.key), "Content-Type": "application/json" }, extra || {});
  }
  function rowBody(key, value, ts) {
    return JSON.stringify({
      instance_id: instanceId(),
      storage_key: String(key),
      storage_value: value == null ? "" : String(value),
      updated_at: new Date(ts).toISOString()
    });
  }
  const UPSERT_PATH = "?on_conflict=instance_id%2Cstorage_key";
  function delPath(key) {
    return "?instance_id=eq." + encodeURIComponent(instanceId()) + "&storage_key=eq." + encodeURIComponent(String(key));
  }

  function loadVersions() {
    try { const o = JSON.parse(ls.getItem(VERSIONS_KEY) || "{}"); versions = (o && typeof o === "object") ? o : {}; }
    catch (e) { versions = {}; }
  }
  function saveVersions() { try { origSet.call(ls, VERSIONS_KEY, JSON.stringify(versions)); } catch (e) {} }
  function loadPending() {
    try {
      const raw = ls.getItem(PENDING_KEY); if (!raw) return;
      const obj = JSON.parse(raw);
      if (obj && typeof obj === "object") Object.entries(obj).forEach(([k, v]) => {
        if (!shouldSync(k) || !v) return;
        const op = (v.op === "del" || v.deleted === true) ? "del" : "set"; // পুরনো format-ও চলবে
        pending.set(k, { op, n: ++seq });
      });
    } catch (e) { console.warn("JR pending load failed", e); }
  }
  function savePending() {
    try {
      if (pending.size) {
        const o = {}; pending.forEach((v, k) => { o[k] = { op: v.op }; });
        origSet.call(ls, PENDING_KEY, JSON.stringify(o));
      } else origRemove.call(ls, PENDING_KEY);
    } catch (e) { console.warn("JR pending save failed", e); }
  }
  function localSnapshot() {
    const out = [];
    for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (shouldSync(k)) out.push({ key: k, value: ls.getItem(k) }); }
    return out;
  }
  function recentFail() {
    try { const t = Number(sessionStorage.getItem(FAIL_KEY) || 0); return t && (Date.now() - t) < FAIL_COOLDOWN_MS; } catch (e) { return false; }
  }
  function markFail(e) {
    lastError = String((e && e.message) || e || "error");
    try { sessionStorage.setItem(FAIL_KEY, String(Date.now())); } catch (_) {}
  }
  function clearFail() { lastError = ""; try { sessionStorage.removeItem(FAIL_KEY); } catch (_) {} }

  /* ---------- synchronous transport (page load-এ ব্যবহৃত) ---------- */
  function xhrSync(method, path, body, extra, retried) {
    const x = new XMLHttpRequest();
    x.open(method, apiUrl(path), false);
    const h = hdrs(extra); Object.keys(h).forEach(k => x.setRequestHeader(k, h[k]));
    x.send(body == null ? null : body);
    if (x.status === 401 && !retried && readSession() && refreshSync()) return xhrSync(method, path, body, extra, true);
    if (x.status < 200 || x.status >= 300) throw new Error("HTTP " + x.status + " " + String(x.responseText || "").slice(0, 200));
    if (x.status === 204 || !x.responseText) return null;
    try { return JSON.parse(x.responseText); } catch (e) { return null; }
  }
  function putSync(key, value) {
    const ts = Date.now();
    xhrSync("POST", UPSERT_PATH, rowBody(key, value, ts), { Prefer: "resolution=merge-duplicates,return=minimal" });
    versions[key] = ts;
  }
  function delSync(key) { xhrSync("DELETE", delPath(key), null, { Prefer: "return=minimal" }); delete versions[key]; }

  function flushSync() {
    for (const [key, item] of Array.from(pending.entries())) {
      const v = ls.getItem(key);
      if (item.op === "del" || v === null) delSync(key); else putSync(key, v);
      if (pending.get(key) === item) pending.delete(key);
    }
    savePending(); saveVersions();
  }

  function listCloudMetaSync() {
    const id = encodeURIComponent(instanceId()); let off = 0; const all = [];
    for (;;) {
      const rows = xhrSync("GET", "?select=storage_key,updated_at&instance_id=eq." + id + "&order=storage_key&limit=1000&offset=" + off) || [];
      all.push.apply(all, rows);
      if (rows.length < 1000) break; off += 1000;
    }
    return all;
  }
  function fetchValuesSync(keys) {
    const id = encodeURIComponent(instanceId()); const out = [];
    for (let i = 0; i < keys.length; i += 10) {
      const chunk = keys.slice(i, i + 10).map(k => encodeURIComponent('"' + String(k).replace(/"/g, '\\"') + '"')).join(",");
      const rows = xhrSync("GET", "?select=storage_key,storage_value,updated_at&instance_id=eq." + id + "&storage_key=in.(" + chunk + ")") || [];
      out.push.apply(out, rows);
    }
    return out;
  }

  /* Supabase -> LocalStorage cache. Supabase-ই জেতে। */
  function pullSync() {
    const meta = listCloudMetaSync().filter(r => shouldSync(r.storage_key));
    const first = !ls.getItem(MIGRATED_KEY);
    const local = localSnapshot();

    // Supabase একদম খালি হলে ফোনের ডাটা কখনো মুছি না — বরং Supabase-এ তুলে দিই।
    if (meta.length === 0) {
      for (const row of local) putSync(row.key, row.value);
      saveVersions(); origSet.call(ls, MIGRATED_KEY, "1");
      return { mode: "bootstrap", cloudRows: 0 };
    }

    const cloudKeys = new Set(meta.map(r => String(r.storage_key)));
    const changed = [];
    for (const r of meta) {
      const k = String(r.storage_key), ms = Date.parse(r.updated_at);
      if (versions[k] !== ms || ls.getItem(k) === null) changed.push(k);
    }
    if (changed.length) {
      for (const row of fetchValuesSync(changed)) {
        const k = String(row.storage_key);
        origSet.call(ls, k, row.storage_value == null ? "" : String(row.storage_value));
        versions[k] = Date.parse(row.updated_at);
      }
    }
    // Supabase-এ নেই কিন্তু ফোনে আছে:
    //  - প্রথমবার (পুরনো build থেকে migrate): Supabase-এ তুলে দিই যাতে ডাটা না হারায়।
    //  - এরপর: অন্য ডিভাইস/Supabase থেকে delete হয়েছে ধরে ফোন থেকেও মুছি।
    for (const row of local) {
      if (cloudKeys.has(row.key) || pending.has(row.key)) continue;
      if (first) putSync(row.key, row.value);
      else { origRemove.call(ls, row.key); delete versions[row.key]; }
    }
    saveVersions(); origSet.call(ls, MIGRATED_KEY, "1");
    return { mode: "pull", cloudRows: meta.length, changed: changed.length };
  }

  /* ---------- asynchronous transport (চলার সময় write/delete) ---------- */
  async function request(path, options, keepalive) {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), TIMEOUT_MS);
    try {
      const build = () => {
        const o = Object.assign({}, options, { headers: hdrs(options && options.headers), signal: c.signal });
        if (keepalive) o.keepalive = true;
        return o;
      };
      let res = await fetch(apiUrl(path), build());
      if (res.status === 401 && readSession() && refreshSync()) res = await fetch(apiUrl(path), build());
      if (!res.ok) { let d = "HTTP " + res.status; try { d += " " + (await res.text()).slice(0, 200); } catch (_) {} throw new Error(d); }
      return null;
    } finally { clearTimeout(t); }
  }
  async function putAsync(key, value) {
    const ts = Date.now(); const body = rowBody(key, value, ts);
    await request(UPSERT_PATH, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body }, body.length < 60000);
    versions[key] = ts;
  }
  async function delAsync(key) {
    await request(delPath(key), { method: "DELETE", headers: { Prefer: "return=minimal" } }, true);
    delete versions[key];
  }

  function queue(key, op) {
    key = String(key);
    if (!cfg || !shouldSync(key)) return;
    pending.set(key, { op, n: ++seq });
    savePending(); updatePill();
    if (paused) return;
    clearTimeout(flushTimer); flushTimer = setTimeout(flush, 0);
  }

  async function flush() {
    if (!cfg || paused || syncing || pending.size === 0) return pending.size === 0;
    if (!readSession()) return false; // লগইন ছাড়া cloud-এ পাঠানো হয় না; পরিবর্তন queue-তে থাকে
    if (!navigator.onLine) { offlineMode = true; updatePill(); return false; }
    syncing = true;
    const hadAny = pending.size > 0;
    try {
      let guard = 0;
      while (pending.size && guard++ < 50) {
        let failed = false;
        for (const [key, item] of Array.from(pending.entries())) {
          try {
            const v = ls.getItem(key);
            if (item.op === "del" || v === null) await delAsync(key); else await putAsync(key, v);
            if (pending.get(key) === item) pending.delete(key); // নতুন write এসে থাকলে রেখে দিই
            clearFail(); offlineMode = false;
          } catch (e) { failed = true; markFail(e); console.warn("JR Supabase write failed:", key, e); }
        }
        savePending(); saveVersions(); updatePill();
        if (failed) { clearTimeout(flushTimer); flushTimer = setTimeout(flush, 5000); break; }
      }
    } finally { syncing = false; }
    if (hadAny && pending.size === 0) markSaved();
    updatePill();
    return pending.size === 0;
  }

  /* ---------- LocalStorage patch: add/edit/delete -> Supabase ---------- */
  function patchStorage() {
    if (Storage.prototype.__jrOnlineSyncPatched) return;
    Storage.prototype.__jrOnlineSyncPatched = true;
    Storage.prototype.setItem = function (key, value) {
      origSet.call(this, key, value);
      if (this === ls) queue(key, "set");
    };
    Storage.prototype.removeItem = function (key) {
      origRemove.call(this, key);
      if (this === ls) queue(key, "del");
    };
    Storage.prototype.clear = function () {
      const keys = [];
      if (this === ls) for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (shouldSync(k)) keys.push(k); }
      origClear.call(this);
      if (this === ls) keys.forEach(k => queue(k, "del"));
    };
  }

  /* ---------- status pill ---------- */
  let pill = null, okUntil = 0, okTimer = null;
  function markSaved() {
    okUntil = Date.now() + 3500;
    clearTimeout(okTimer); okTimer = setTimeout(updatePill, 3600);
  }
  /* স্ট্যাটাস বার্তা: কী অবস্থা, কতগুলো বাকি, কী করণীয় — সহজ বাংলায় */
  function pillState() {
    const n = pending.size;
    const offline = offlineMode || !navigator.onLine;
    if (n > 0 && offline) return { c: "#b45309", t: "📴 নেট নেই • " + n + "টি ফোনে সেভ আছে, নেট এলে Supabase-এ যাবে" };
    if (n > 0 && lastError) return { c: "#b91c1c", t: "⚠️ পাঠানো যাচ্ছে না • " + n + "টি বাকি (ট্যাপ করে আবার চেষ্টা)", d: lastError };
    if (n > 0) return { c: "#1d4ed8", t: "⏳ Supabase-এ সেভ হচ্ছে… (" + n + ")" };
    if (Date.now() < okUntil) return { c: "#15803d", t: "✅ Supabase-এ সেভ হয়েছে" };
    if (lastError) return { c: "#b91c1c", t: "⚠️ Supabase সংযোগ হয়নি (ট্যাপ করে আবার চেষ্টা)", d: lastError };
    if (offline) return { c: "#475569", t: "📴 অফলাইন • পাঠানোর কিছু বাকি নেই" };
    return null;
  }
  function updatePill() {
    if (!document.body) return;
    if (!cfg || !readSession()) { if (pill) pill.style.display = "none"; return; }
    const st = pillState();
    if (!st) { if (pill) pill.style.display = "none"; return; }
    if (!pill) {
      pill = document.createElement("div");
      pill.setAttribute("role", "status");
      pill.style.cssText = "position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 8px);transform:translateX(-50%);z-index:2147483647;color:#fff;font:600 12px/1.35 sans-serif;padding:6px 12px;border-radius:12px;opacity:.96;box-shadow:0 4px 14px rgba(0,0,0,.28);max-width:92vw;text-align:center;cursor:pointer";
      pill.addEventListener("click", function () {
        okUntil = 0; clearFail();
        if (pending.size) flush(); else if (navigator.onLine) window.JROnlineSync.syncNow();
        updatePill();
      });
      document.body.appendChild(pill);
    }
    pill.style.display = "block";
    pill.style.background = st.c;
    pill.textContent = st.t;
    if (st.d) {
      const sm = document.createElement("div");
      sm.style.cssText = "font-weight:400;font-size:11px;opacity:.85;margin-top:2px";
      sm.textContent = String(st.d).slice(0, 80);
      pill.appendChild(sm);
    }
  }

  /* ---------- startup (page load-এ, সবার আগে) ---------- */
  function startup() {
    patchStorage(); loadVersions(); loadPending();
    if (!cfg) return;
    if (!readSession()) {
      // Supabase লগইন হয়নি: index.html-এ লগইন ফর্ম দেখাবে; অন্য পেজ খুললে লগইন পেজে ফেরত পাঠানো হয়।
      if (/\/Pages\//i.test(String(window.location.pathname || ""))) window.location.replace("../index.html");
      return;
    }
    if (!navigator.onLine || recentFail()) { offlineMode = true; return; }
    try {
      const hadPending = pending.size > 0;
      if (pending.size) flushSync();          // আগে ফোনের অপেক্ষমাণ পরিবর্তন Supabase-এ
      if (hadPending) markSaved();
      const r = pullSync();                    // তারপর Supabase থেকে cache নতুন করা
      loadedFromCloud = true; offlineMode = false; clearFail();
      try { origSet.call(ls, META_KEY, JSON.stringify(Object.assign({ at: new Date().toISOString(), pending: pending.size }, r))); } catch (_) {}
      setTimeout(function () {
        window.dispatchEvent(new CustomEvent("jr-online-sync-complete", { detail: { count: r.cloudRows, pending: pending.size } }));
      }, 0);
    } catch (e) {
      offlineMode = true; markFail(e);
      console.warn("JR Supabase load failed; local cache ব্যবহার হচ্ছে:", e);
    }
  }

  /* ---------- public API (পুরনো নামগুলো বজায় রাখা হয়েছে) ---------- */
  window.JROnlineSync = {
    __v: 2,
    auth: {
      needsLogin: function () { return !!cfg && !readSession(); },
      isSignedIn: function () { return !!readSession(); },
      email: function () { const s = readSession(); return s ? (s.email || "") : ""; },
      signIn: async function (email, password) {
        if (!cfg) throw new Error("Supabase কনফিগার করা নেই।");
        let res, data = null;
        try {
          res = await fetch(authUrl("token?grant_type=password"), {
            method: "POST",
            headers: { apikey: cfg.key, "Content-Type": "application/json" },
            body: JSON.stringify({ email: String(email || "").trim(), password: String(password || "") })
          });
          try { data = await res.json(); } catch (_) {}
        } catch (e) { throw new Error("ইন্টারনেট সংযোগ পাওয়া যায়নি। প্রথমবার লগইনে ইন্টারনেট লাগবে।"); }
        if (!res.ok || !data || !data.access_token) throw new Error(loginErrorText(res, data));
        writeSession(data, String(email || "").trim());
        return true;
      },
      signOut: async function () {
        const s = readSession();
        if (s && navigator.onLine) {
          try { await fetch(authUrl("logout"), { method: "POST", headers: { apikey: cfg.key, Authorization: "Bearer " + s.access_token } }); } catch (_) {}
        }
        clearSession();
        return true;
      }
    },
    start: async function () { return flush(); },
    pushKey: async function (key, value) {
      key = String(key);
      if (!cfg || !shouldSync(key)) return false;
      if (value !== undefined && ls.getItem(key) !== String(value)) origSet.call(ls, key, String(value));
      queue(key, "set");
      return (await flush()) && !pending.has(key);
    },
    syncNow: async function () {
      if (!cfg || !navigator.onLine || !readSession()) return false;
      try { flushSync(); const r = pullSync(); clearFail(); offlineMode = false; updatePill();
        window.dispatchEvent(new CustomEvent("jr-online-sync-complete", { detail: { count: r.cloudRows, pending: pending.size } })); return true; }
      catch (e) { markFail(e); updatePill(); return false; }
    },
    pushLocalNow: async function () {
      if (!cfg || !navigator.onLine) return false;
      localSnapshot().forEach(r => pending.set(r.key, { op: "set", n: ++seq })); savePending();
      return flush();
    },
    healthCheck: async function () {
      const res = { configured: !!cfg, online: navigator.onLine, instanceId: instanceId(), localKeys: localSnapshot().length,
        pending: pending.size, cloudReachable: false, cloudRows: 0, checkedAt: new Date().toISOString(), status: "unknown" };
      if (!cfg) { res.status = "not-configured"; return res; }
      if (!navigator.onLine) { res.status = "offline"; return res; }
      try { const rows = listCloudMetaSync(); res.cloudReachable = true; res.cloudRows = rows.length; res.status = "ok"; }
      catch (e) { res.status = "error"; res.error = String((e && e.message) || e); }
      return res;
    },
    repairMissingCloudOnly: async function () {
      if (!cfg || !navigator.onLine) return { ok: false, reason: "offline" };
      const keys = new Set(listCloudMetaSync().map(r => String(r.storage_key))); let uploaded = 0;
      for (const row of localSnapshot()) { if (!keys.has(row.key)) { pending.set(row.key, { op: "set", n: ++seq }); uploaded++; } }
      savePending(); await flush();
      return { ok: true, uploaded, cloudRows: keys.size };
    },
    // Backup restore / reset-এর সময় অনেক পরিবর্তন জমিয়ে একসাথে পাঠানোর জন্য।
    pause: function () { paused = true; clearTimeout(flushTimer); },
    resumeAndMerge: async function () { paused = false; return flush(); },
    status: function () {
      return { configured: !!cfg, connected: !!cfg && navigator.onLine && !offlineMode, ready: loadedFromCloud, pending: pending.size, instanceId: instanceId(), lastError };
    }
  };

  startup();
  window.addEventListener("online", function () { offlineMode = false; clearFail(); flush(); updatePill(); });
  window.addEventListener("offline", function () { offlineMode = true; updatePill(); });
  setInterval(function () { if (pending.size && !paused) flush(); }, 15000);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", updatePill); else updatePill();
})();
