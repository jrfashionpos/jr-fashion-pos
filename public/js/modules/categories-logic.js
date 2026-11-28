/*
FILE: public/js/modules/categories-logic.js
PURPOSE: Pure rules for the Categories page (validation, filtering, counting, error text). No DOM; unit-tested.
STATUS: written (Task 8)
*/
export const normalizeName = s => String(s ?? '').replace(/\s+/g, ' ').trim();

/** existing: [{id,name}], selfId: id being edited (ignored in duplicate check) */
export function validateCategory(v, existing = [], selfId = null) {
  const errors = {};
  const name = normalizeName(v.name);
  const description = String(v.description ?? '').trim();
  const status = v.status || 'active';
  if (!name) errors.name = 'Category name is required.';
  else if (name.length > 60) errors.name = 'Use at most 60 characters.';
  else if (existing.some(c => c.id !== selfId && normalizeName(c.name).toLowerCase() === name.toLowerCase())) errors.name = 'A category with this name already exists.';
  if (description.length > 200) errors.description = 'Use at most 200 characters.';
  if (!['active', 'inactive'].includes(status)) errors.status = 'Choose Active or Inactive.';
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, values: { name, description: description || null, status }, errors: {} };
}

export const productCount = c => (c && c.products && c.products[0] && Number(c.products[0].count)) || 0;

export function filterCategories(list, { q = '', status = 'all' } = {}) {
  const needle = String(q).trim().toLowerCase();
  return list
    .filter(c => status === 'all' || c.status === status)
    .filter(c => !needle || c.name.toLowerCase().includes(needle) || String(c.description ?? '').toLowerCase().includes(needle))
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

export function friendlyDbError(r) {
  const d = (r && r.data) || {};
  if (r && r.networkError) return 'Cannot reach the server. Nothing was saved.';
  if (d.code === '23505' || /duplicate key|categories_name_uq/i.test(d.message || '')) return 'A category with this name already exists.';
  return (r && r.error) || 'Something went wrong.';
}

export function filterSummary({ q = '', status = 'all' } = {}) {
  const parts = [];
  if (status !== 'all') parts.push('Status: ' + (status === 'active' ? 'Active' : 'Inactive'));
  if (String(q).trim()) parts.push('Search: "' + String(q).trim() + '"');
  return parts.join('  ·  ');
}
