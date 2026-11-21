/* =====================================================
   JR FASHION POS - SAFE BACKUP / RESTORE
   Supabase-first. Backup ফাইল আগে সেভ হয়।
===================================================== */
"use strict";
const SALES_KEY="jrSales", CUSTOMERS_KEY="jrCustomers", INVOICE_SETTINGS_KEY="jrInvoiceSettings";
const BACKUP_EXCLUDE=new Set(["jr_pos_online_sync_meta","jr_pos_online_sync_pending","jr_pos_instance_id","jr_pos_cloud_versions","jr_pos_cloud_first_mode_done","jr_supabase_session","jrPOSLoggedIn","supabase.auth.token","sb-access-token","sb-refresh-token"]);
function isBackupKey(key){if(!key||BACKUP_EXCLUDE.has(key))return false;const k=String(key).trim().toLowerCase();if(k.startsWith("mosque_")||k.startsWith("mosque-")||k.startsWith("mosquemanagement_"))return false;return !(k.includes("password")||k.includes("auth_token")||k.includes("access_token")||k.includes("refresh_token"));}
function collectBackupData(){const data={};for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(isBackupKey(key))data[key]=localStorage.getItem(key);}return data;}
document.addEventListener("DOMContentLoaded",()=>console.log("JR POS Data Management Ready"));

function backupAllData(){
  try{
    if(window.JRDueCore&&typeof window.JRDueCore.syncStoredCustomerDue==="function")window.JRDueCore.syncStoredCustomerDue();
    const allData=collectBackupData();
    if(Object.keys(allData).length===0){alert("ব্যাকআপ করার মতো কোনো POS ডাটা পাওয়া যায়নি।");return;}
    const now=new Date();
    const pad=n=>String(n).padStart(2,"0");
    const filename=`JR-POS-Full-Backup-${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.json`;
    const backup={app:"JR FASHION POS",type:"FULL_BACKUP",version:"3.2",createdAt:now.toISOString(),data:allData};
    const json=JSON.stringify(backup,null,2);

    // IMPORTANT: save locally first. Cloud/network problems must never block backup.
    if(window.AndroidFileSaver&&typeof window.AndroidFileSaver.saveFile==="function"){
      window.AndroidFileSaver.saveFile(filename,json); setTimeout(()=>{if(window.JROnlineSync?.pushLocalNow)window.JROnlineSync.pushLocalNow().catch(()=>{});},0); return;
    }
    const blob=new Blob([json],{type:"application/json;charset=utf-8"});
    const url=URL.createObjectURL(blob);const link=document.createElement("a");link.href=url;link.download=filename;link.style.display="none";document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
    if(window.Capacitor?.isNativePlatform?.()) alert("Backup file download শুরু হয়েছে। যদি Save As না আসে, নতুন APK-তে Android bridge সহ build ব্যবহার করুন।");
    if(window.JROnlineSync?.pushLocalNow)window.JROnlineSync.pushLocalNow().catch(()=>{});
  }catch(error){console.error("Backup error:",error);alert("Backup failed. Please try again.");}
}

function restoreAllData(event){
  const file=event.target.files?.[0];if(!file)return;
  if(!confirm("এই ব্যাকআপ Restore করবেন?\n\n⚠️ Supabase-এর বর্তমান POS data এই ব্যাকআপ দিয়ে বদলে যাবে (ব্যাকআপে যা নেই তা Supabase থেকেও মুছে যাবে)।")){event.target.value="";return;}
  const reader=new FileReader();
  reader.onload=function(){
    let rollback=null,paused=false;
    try{
      const backup=JSON.parse(reader.result);
      if(!backup||backup.type!=="FULL_BACKUP"||!backup.data||typeof backup.data!=="object"||Array.isArray(backup.data))throw new Error("Invalid JR POS backup file.");
      rollback=collectBackupData();
      if(window.JROnlineSync?.pause)window.JROnlineSync.pause();paused=true;
      // Do not clear auth/sync metadata; restore only actual POS data.
      const currentKeys=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(isBackupKey(k))currentKeys.push(k);}currentKeys.forEach(k=>localStorage.removeItem(k));
      Object.entries(backup.data).forEach(([key,value])=>{if(isBackupKey(key))localStorage.setItem(key,String(value??""));});
      if(window.JRDueCore?.syncStoredCustomerDue)window.JRDueCore.syncStoredCustomerDue();
      if(window.JROnlineSync?.resumeAndMerge)window.JROnlineSync.resumeAndMerge().catch(()=>{});
      paused=false; alert("All data restored successfully. Supabase data আপডেট হচ্ছে।"); window.location.reload();
    }catch(error){
      console.error("Restore error:",error);
      if(rollback){try{const keys=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(isBackupKey(k))keys.push(k);}keys.forEach(k=>localStorage.removeItem(k));Object.entries(rollback).forEach(([k,v])=>localStorage.setItem(k,v));}catch(e){console.error("Rollback failed",e);}}
      if(paused&&window.JROnlineSync?.resumeAndMerge)window.JROnlineSync.resumeAndMerge().catch(()=>{});
      alert("Restore failed. আগের local data যতটা সম্ভব ফিরিয়ে দেওয়া হয়েছে।");
    }finally{event.target.value="";}
  };
  reader.onerror=()=>{alert("Unable to read backup file.");event.target.value="";};reader.readAsText(file);
}
function clearSalesData(){if(!confirm("Are you sure you want to delete ALL sales data?\n\n⚠️ Supabase থেকেও মুছে যাবে।\n\nIt is recommended to create a backup first."))return;if(!confirm("FINAL WARNING!\n\nAll sales and invoices will be permanently deleted."))return;localStorage.removeItem(SALES_KEY);localStorage.removeItem("jrSaleCart");localStorage.removeItem("selectedSaleCustomer");alert("Sales data cleared successfully.");}
function clearDueData(){if(!confirm("Are you sure you want to clear Due data?\n\n⚠️ Supabase থেকেও মুছে যাবে।\n\nCustomer due and due payment related data may be removed."))return;if(!confirm("FINAL WARNING!\n\nDue related data will be permanently deleted."))return;const keysToRemove=[];for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!key)continue;const lowerKey=key.toLowerCase();const isDueKey=lowerKey.includes("due"),isPaymentHistoryKey=lowerKey.includes("payment")&&(lowerKey.includes("history")||lowerKey.includes("collection")),isDueHistoryKey=lowerKey.includes("history")&&lowerKey.includes("due");if(isDueKey||isPaymentHistoryKey||isDueHistoryKey)keysToRemove.push(key);}keysToRemove.forEach(key=>{if(key!==SALES_KEY&&key!==CUSTOMERS_KEY&&key!==INVOICE_SETTINGS_KEY)localStorage.removeItem(key);});resetCustomerDue();alert("Due data cleared successfully.");}
function resetCustomerDue(){try{const saved=localStorage.getItem(CUSTOMERS_KEY);if(!saved)return;const customers=JSON.parse(saved);if(!Array.isArray(customers))return;customers.forEach(c=>{if(c&&typeof c==="object")c.totalDue=0;});localStorage.setItem(CUSTOMERS_KEY,JSON.stringify(customers));}catch(error){console.error("Customer due reset error:",error);}}
function resetAllData(){if(!confirm("⚠️ RESET ALL JR POS DATA\n\nOnly JR Fashion POS data will be removed (Supabase থেকেও মুছে যাবে). Mosque Management and other app data will be preserved.\n\nCreate a backup before continuing."))return;if(!confirm("FINAL CONFIRMATION\n\nAre you absolutely sure?\n\nTHIS ACTION CANNOT BE UNDONE."))return;const remove=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(isBackupKey(k))remove.push(k);}remove.forEach(k=>localStorage.removeItem(k));localStorage.setItem("jrPOSSetupRequired","true");alert("JR Fashion POS data has been reset. Other app data was preserved.");window.location.reload();}
