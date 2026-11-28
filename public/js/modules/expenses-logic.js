/* Pure validation/query helpers for Expenses. */
export const METHODS = { cash:'Cash', bkash:'bKash', nagad:'Nagad', bank:'Bank', card:'Card', other:'Other' };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export function validateExpense(raw, { today } = {}) {
  const e = {};
  const title = String(raw.title || '').trim();
  const amount = Number(raw.amount);
  const date = String(raw.date || '');
  const method = String(raw.method || '');
  const reference = String(raw.reference || '').trim();
  const note = String(raw.note || '').trim();
  if (!title || title.length > 120) e.title = 'Enter a title (1–120 characters).';
  if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) e.amount = 'Enter a valid amount greater than zero (up to 2 decimals).';
  if (!DATE.test(date) || (today && date > today)) e.date = 'Choose a valid date, not in the future.';
  if (!Object.keys(METHODS).includes(method)) e.method = 'Choose a payment method.';
  if (reference.length > 80) e.reference = 'Reference must be 80 characters or less.';
  if (note.length > 500) e.note = 'Note must be 500 characters or less.';
  return Object.keys(e).length ? { ok:false, errors:e } : { ok:true, values:{ title, amount:Number(amount.toFixed(2)), date, method, reference, note, categoryId:raw.categoryId || null } };
}
export function buildQuery(v={}) {
 const p=['select=id,title,amount,expense_date,category_id,category_name,payment_method,reference,note,status,void_reason,voided_at,created_at','order=expense_date.desc,created_at.desc'];
 if(v.status==='active'||v.status==='voided') p.push('status=eq.'+v.status);
 if(v.category) p.push('category_id=eq.'+v.category);
 if(v.from && DATE.test(v.from)) p.push('expense_date=gte.'+v.from);
 if(v.to && DATE.test(v.to)) p.push('expense_date=lte.'+v.to);
 const q=String(v.q||'').replace(/[,()*%"\\]/g,' ').trim(); if(q) p.push('or='+encodeURIComponent(`(title.ilike.*${q}*,reference.ilike.*${q}*,note.ilike.*${q}*)`));
 const size=[25,50,100].includes(Number(v.pageSize))?Number(v.pageSize):25; const page=Math.max(1,Number(v.page)||1); p.push('limit='+size,'offset='+(page-1)*size); return '/rest/v1/expenses_view?'+p.join('&');
}
export function sumAmounts(rows, status='active') { return rows.filter(x=>x.status===status).reduce((s,x)=>s+Math.round(Number(x.amount)*100),0)/100; }
