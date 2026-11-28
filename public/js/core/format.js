
/*
FILE: public/js/core/format.js
PURPOSE: Display helpers: BDT money, Asia/Dhaka dates and times, time ago.
STATUS: Task 5.7.1 - Time Zone Error Fix
*/

export const SHOP_TZ = 'Asia/Dhaka';

function safeTimeZone(tz) {
  return typeof tz === 'string' && tz.trim()
    ? tz
    : SHOP_TZ;
}

export function formatBDT(value, { decimals = 'auto' } = {}) {
  const n = Number(value);

  if (!Number.isFinite(n)) return '৳ —';

  const whole = Number.isInteger(n);
  const d = decimals === 'auto'
    ? (whole ? 0 : 2)
    : decimals;

  return '৳ ' + n.toLocaleString('en-IN', {
    minimumFractionDigits: d,
    maximumFractionDigits: d
  });
}

export function formatDateTime(iso, tz = SHOP_TZ) {
  const d = new Date(iso);

  if (isNaN(d)) return '—';

  return new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTimeZone(tz),
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }).format(d);
}

export function formatDate(iso, tz = SHOP_TZ) {
  const d = new Date(iso);

  if (isNaN(d)) return '—';

  return new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTimeZone(tz),
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(d);
}

export function timeAgo(iso, now = Date.now()) {
  const t = new Date(iso).getTime();

  if (!Number.isFinite(t)) return '—';

  const s = Math.max(0, Math.round((now - t) / 1000));

  if (s < 45) return 'just now';

  const m = Math.round(s / 60);
  if (m < 60) return m + ' min ago';

  const h = Math.round(m / 60);
  if (h < 24) return h + ' h ago';

  const days = Math.round(h / 24);

  return days + (days === 1 ? ' day ago' : ' days ago');
}
