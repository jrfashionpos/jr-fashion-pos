/* JR POS Return Core — shared, non-destructive return calculations. */
(function(){
  "use strict";
  const SALES_KEY="jrSales", RETURNS_KEY="jrSalesReturns";
  const num=v=>{const n=Number(v);return Number.isFinite(n)?n:0;};
  function records(){try{const x=JSON.parse(localStorage.getItem(RETURNS_KEY)||"[]");return Array.isArray(x)?x:[]}catch(_){return []}}
  function forSale(sale){const id=sale&&sale.id;return records().filter(r=>String(r.saleId)===String(id))}
  function totals(sale){return forSale(sale).reduce((a,r)=>{const q=Math.max(0,num(r.quantity));const item=Array.isArray(sale&&sale.items)?sale.items[Number(r.itemIndex)]:null;const fallbackCost=num(item&&(item.buyingPrice??item.buyPrice))*q;a.amount+=Math.max(0,num(r.returnAmount));a.cost+=Math.max(0,num(r.returnCost??r.buyingPrice??fallbackCost));a.quantity+=q;return a},{amount:0,cost:0,quantity:0})}
  function rawTotal(s){return Math.max(0,num(s&& (s.grandTotal??s.totalAmount??s.total)))}
  function rawPaid(s){return Math.max(0,num(s&&(s.paidAmount??s.paid)))}
  function rawDue(s){return Math.max(0,num(s&&(s.dueAmount??s.due)))}
  function adjustedTotal(s){return Math.max(0,rawTotal(s)-totals(s).amount)}
  function adjustedDue(s){return Math.max(0,rawDue(s)-totals(s).amount)}
  function adjustedPaid(s){const t=totals(s);return Math.max(0,rawPaid(s)-Math.max(0,t.amount-rawDue(s)))}
  function adjustedProfit(s){const saved=s&&s.profit!==undefined&&s.profit!==null&&s.profit!==""?num(s.profit):rawTotal(s)-((Array.isArray(s&&s.items)?s.items:[]).reduce((n,i)=>n+num(i.buyingPrice??i.buyPrice)*num(i.quantity??i.qty),0));const t=totals(s);return saved-t.amount+t.cost}
  function returnedQty(saleId,index){return records().filter(r=>String(r.saleId)===String(saleId)&&Number(r.itemIndex)===Number(index)).reduce((n,r)=>n+Math.max(0,num(r.quantity)),0)}
  window.JRReturnCore={records,forSale,totals,rawTotal,rawPaid,rawDue,adjustedTotal,adjustedDue,adjustedPaid,adjustedProfit,returnedQty};
})();
