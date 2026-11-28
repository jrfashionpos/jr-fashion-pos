/*
FILE: public/js/modules/online-logic.js
PURPOSE: Pure rules of the Online Products page: size choices, photo order, validation, row to save,
         photo address. The database checks the same rules again (013_online_products.sql). Unit-tested.
*/
export const BUCKET = 'product-photos';
export const MAX_PHOTOS = 8;
export const MAX_SIDE = 1200;   // photos are made smaller before upload
export const MAX_SIZES = 30;
export const MAX_SIZE_LENGTH = 20;
/** "M, L, XL" -> ['M','L','XL']: separated by comma or new line, kept in the typed order, no repeats */
export const parseSizes = text => [...new Set(String(text || '').split(/[,،，;\n]+/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean))];

/** saved row (or nothing) -> what the form edits */
export function formFrom(row) {
  const r = row || {};
  return { is_online: !!r.is_online, is_popular: !!r.is_popular, in_slider: !!r.in_slider, offer_price: r.offer_price == null ? '' : String(Number(r.offer_price)), offer_ends: r.offer_ends || '', category: r.online_category || '',
    sizes_text: (r.sizes || []).join(', '), photos: [...(r.photos || [])], description: r.description || '' };
}

export const makeMain = (form, path) => { if (form.photos.includes(path)) form.photos = [path, ...form.photos.filter(p => p !== path)]; };
export const removePhoto = (form, path) => { form.photos = form.photos.filter(p => p !== path); if (!form.photos.length) form.is_online = false; };

/** -> {ok:true, row} or {ok:false, errors[]} */
export function buildRow(productId, form, regularPrice) {
  const errors = [];
  const sizes = parseSizes(form.sizes_text);
  if (sizes.length > MAX_SIZES) errors.push(`Use at most ${MAX_SIZES} sizes.`);
  if (sizes.some(s => s.length > MAX_SIZE_LENGTH)) errors.push(`Each size: at most ${MAX_SIZE_LENGTH} characters. Put a comma between sizes.`);
  const offer = String(form.offer_price ?? '').trim();
  if (offer && !(/^\d{1,9}(\.\d{1,2})?$/.test(offer) && Number(offer) > 0)) errors.push('Offer price: enter an amount above 0, or leave it empty.');
  else if (offer && regularPrice != null && Number(offer) >= Number(regularPrice)) errors.push('Offer price must be lower than the selling price.');
  const category = String(form.category || '').replace(/\s+/g, ' ').trim();
  const description = String(form.description || '').trim();
  if (category.length > 60) errors.push('Category: use at most 60 characters.');
  if (description.length > 2000) errors.push('Description: use at most 2000 characters.');
  if (form.photos.length > MAX_PHOTOS) errors.push(`Use at most ${MAX_PHOTOS} photos.`);
  if (form.is_online && !form.photos.length) errors.push('Add at least one photo before showing the product online.');
  if (errors.length) return { ok: false, errors };
  return { ok: true, row: { product_id: productId, is_online: !!form.is_online, is_popular: !!form.is_popular, in_slider: !!form.in_slider, offer_price: offer ? Number(offer) : null, offer_ends: (offer && form.offer_ends) || null, online_category: category || null,
    size_type: sizes.length ? 'custom' : 'none', sizes, photos: form.photos, description: description || null } };
}

/** new width and height so the longer side is at most MAX_SIDE */
export function fitSize(w, h, max = MAX_SIDE) {
  const k = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

export const photoUrl = (baseUrl, path) => `${baseUrl}/storage/v1/object/public/${BUCKET}/${path}`;
