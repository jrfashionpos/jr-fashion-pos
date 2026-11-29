/*
FILE: public/js/modules/delete-record.js
PURPOSE: "Delete" button for a record added by mistake. The database refuses when it has history (026_safe_delete.sql).
*/
import { rpc, request } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, confirmDialog } from '../core/ui.js';
import { deletePhoto } from '../core/photo-upload.js';

export function deleteButton(kind, record, onDone) {
  const button = el('button', { class: 'btn btn-sm btn-danger', type: 'button', onclick: async () => {
    const yes = await confirmDialog({ title: `Delete "${record.name}"?`, confirmText: 'Delete',
      message: `This ${kind} will be removed. Use this only for a mistake. It cannot be undone.` });
    if (!yes) return;
    button.disabled = true;
    let photos = [];
    if (kind === 'product') {
      const r = await request('/rest/v1/online_products?select=photos&product_id=eq.' + record.id, { token: await getAccessToken() });
      if (r.ok && r.data[0]) photos = r.data[0].photos || [];
    }
    const r = await rpc('delete_' + kind, { p_id: record.id });
    button.disabled = false;
    if (!r.ok) { toast(r.networkError ? 'Cannot reach the server. Nothing was deleted.' : r.error || 'Not deleted.', 'error'); return; }
    photos.forEach(path => deletePhoto(path).catch(() => {}));
    toast('Deleted.', 'ok');
    await onDone();
  } }, 'Delete');
  return button;
}
