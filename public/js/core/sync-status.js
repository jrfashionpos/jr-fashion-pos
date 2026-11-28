/*
FILE: public/js/core/sync-status.js
PURPOSE: Online/offline state + "last synced" time for the sidebar footer.
         "Synced" = the last time the app successfully talked to the server.
STATUS: written (Task 5)  (offline queue = Phase 10)
*/
const KEY = 'jrpos.lastSync';

export function isOnline() { return typeof navigator === 'undefined' ? true : navigator.onLine !== false; }
export function getLastSync() { try { return localStorage.getItem(KEY); } catch { return null; } }
export function markSynced() { try { localStorage.setItem(KEY, new Date().toISOString()); } catch { /* ignore */ } }

/** Calls cb(isOnlineNow) now and whenever the browser goes online/offline. */
export function watchOnline(cb) {
  cb(isOnline());
  window.addEventListener('online', () => cb(true));
  window.addEventListener('offline', () => cb(false));
}
