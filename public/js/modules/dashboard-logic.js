export const cents = n => Math.round((Number(n)||0)*100);
export const money = centsN => centsN/100;
export const sum = (rows,key) => (rows||[]).reduce((a,r)=>a+cents(r[key]),0)/100;
export const active = rows => (rows||[]).filter(r=>r.status==='completed'||r.status==='received'||r.status==='active');
export function summarize({sales=[],salePayments=[],purchases=[],purchasePayments=[],returns=[],returnItems=[],expenses=[],duePayments=[],products=[],stock=[],customerBalances=[],supplierBalances=[]}={}){
 const s=active(sales),p=active(purchases),ret=active(returns),ex=active(expenses),dp=active(duePayments);
 const salePay=salePayments.filter(x=>s.some(r=>r.id===x.sale_id)); const purchasePay=purchasePayments.filter(x=>p.some(r=>r.id===x.purchase_id));
 const customerCollections=dp.filter(x=>x.party_type==='customer');const supplierPays=dp.filter(x=>x.party_type==='supplier');
 const retIds=new Set(ret.map(r=>r.id));const ri=returnItems.filter(x=>retIds.has(x.return_id));
 const returnValue=ri.reduce((n,r)=>n+cents(Number(r.qty)*Number(r.unit_price)),0)/100;
 const returnedCost=ri.reduce((n,r)=>n+cents(Number(r.qty)*Number(r.unit_cost)),0)/100;
 const salesTotal=sum(s,'total'),discount=sum(s,'discount'),salePaid=sum(s,'paid'),newDue=sum(s,'due'),saleProfit=sum(s,'profit');
 const refund=sum(ret,'refund_amount'),dueAdjust=sum(ret,'due_adjustment'),expense=sum(ex,'amount');
 const purchasesTotal=sum(p,'total'),purchasePaid=sum(p,'paid'),purchaseDue=sum(p,'due');
 const saleCashIn=sum(salePay,'amount'),collectionIn=sum(customerCollections,'amount'),supplierPayment=sum(supplierPays,'amount');
 const purchaseCashOut=sum(purchasePay,'amount'),expenseOut=expense,refundOut=refund;
 const stockQty=(stock||[]).reduce((n,r)=>n+Number(r.stock||0),0);
 const stockValue=(stock||[]).reduce((n,r)=>n+cents(Number(r.stock||0)*Number(r.purchase_cost||0)),0)/100;
 const stockRetail=(stock||[]).reduce((n,r)=>n+cents(Number(r.stock||0)*Number(r.selling_price||0)),0)/100;
 const low=(products||[]).filter(r=>r.is_low),out=(products||[]).filter(r=>r.is_out);
 return {salesTotal,discount,netSales:salesTotal-returnValue,salePaid,newDue,saleCashIn,collectionIn,cashIn:saleCashIn+collectionIn,
 returnValue,refund,dueAdjust,returnedCost,profit:saleProfit-returnValue+returnedCost,expense,purchasesTotal,purchasePaid,purchaseDue,purchaseCashOut,supplierPayment,
 cashOut:purchaseCashOut+supplierPayment+expenseOut+refundOut,netCashFlow:saleCashIn+collectionIn-purchaseCashOut-supplierPayment-expenseOut-refundOut,
 customerDue:sum((customerBalances||[]).filter(r=>Number(r.due)>0),'due'),supplierDue:sum((supplierBalances||[]).filter(r=>Number(r.payable)>0),'payable'),stockQty,stockValue,stockRetail,low,out,productCount:(products||[]).length,activeProductCount:(products||[]).filter(r=>r.status==='active').length,
 salesCount:s.length,purchaseCount:p.length,returnCount:ret.length,expenseCount:ex.length,profitAfterExpense:saleProfit-returnValue+returnedCost-expense,
 salePayments:salePay,customerCollections,supplierPayments:supplierPays,allSales:s,allPurchases:p,allReturns:ret,allExpenses:ex,allReturnItems:ri};
}
export function inRange(rows,dateKey,from,to){return(rows||[]).filter(r=>{const d=String(r[dateKey]||'').slice(0,10);return d>=from&&d<=to;});}
