/*
FILE: public/js/core/ui.js
PURPOSE: Small UI helpers: el() builds DOM safely (no innerHTML with data), toast(), confirmDialog().
STATUS: written (Task 5)
*/
/** el('div', {class:'card', onclick: fn}, 'text', childNode, ...) */
export function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'class') n.className = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
}

export function toast(text, kind = '') {
  let area = document.getElementById('toasts');
  if (!area) { area = el('div', { class: 'toast-area', id: 'toasts', 'aria-live': 'polite' }); document.body.append(area); }
  const t = el('div', { class: 'toast ' + kind }, text);
  area.append(t);
  setTimeout(() => t.remove(), 3500);
}

/** Resolves true/false. Use for every destructive action. */
export function confirmDialog({ title, message, confirmText = 'Confirm', danger = true }) {
  return new Promise(resolve => {
    const close = v => { backdrop.remove(); resolve(v); };
    const ok = el('button', { class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), onclick: () => close(true) }, confirmText);
    const backdrop = el('div', { class: 'modal-backdrop', role: 'dialog', 'aria-modal': 'true' },
      el('div', { class: 'modal' },
        el('h2', {}, title), el('p', { class: 'muted' }, message),
        el('div', { class: 'modal-actions' }, el('button', { class: 'btn', onclick: () => close(false) }, 'Cancel'), ok)));
    document.body.append(backdrop);
    ok.focus();
  });
}

/** Modal with a content area and a footer you fill with buttons. Esc/backdrop closes. Returns {close, footer}. */
export function openModal({ title, content = [] }) {
  const footer = el('div', { class: 'modal-actions' });
  const onKey = e => { if (e.key === 'Escape') close(); };
  const backdrop = el('div', { class: 'modal-backdrop', role: 'dialog', 'aria-modal': 'true' },
    el('div', { class: 'modal' }, el('h2', {}, title), ...[].concat(content), footer));
  function close() { document.removeEventListener('keydown', onKey); backdrop.remove(); }
  backdrop.addEventListener('mousedown', e => { if (e.target === backdrop) close(); });
  document.addEventListener('keydown', onKey);
  document.body.append(backdrop);
  const first = backdrop.querySelector('input, select, textarea, button');
  if (first) first.focus();
  return { close, footer };
}
