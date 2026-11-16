
/* =====================================================
   JR POS - SETTINGS JAVASCRIPT
===================================================== */

"use strict";


/* =====================================================
   OPEN SETTING
===================================================== */

function openSetting(type) {
  
  switch (type) {
    
    case "business":
      alert("Business Settings coming soon.");
      break;
      
    case "sales":
      alert("Sales Settings coming soon.");
      break;
      
    case "due":
      alert("Customer & Due Settings coming soon.");
      break;
      
    case "dashboard":
      alert("Dashboard Settings coming soon.");
      break;
      
    case "reports":
      alert("Report Settings coming soon.");
      break;
      
    case "expense":
      alert("Expense Settings coming soon.");
      break;
      
    case "backup":
      alert("Backup & Restore coming soon.");
      break;
      
    case "reset":
      resetAppData();
      break;
      
    case "appearance":
      alert("Appearance Settings coming soon.");
      break;
      
    case "about":
      showAbout();
      break;
      
    default:
      console.warn("Unknown setting:", type);
  }
}


/* =====================================================
   RESET DATA
===================================================== */

function resetAppData() {
  
  const confirmReset = confirm(
    "Are you sure you want to reset JR POS data?\n\n" +
    "This action cannot be undone."
  );
  
  if (!confirmReset) {
    return;
  }
  
  
  const secondConfirm = confirm(
    "Warning!\n\n" +
    "All saved POS data will be removed.\n\n" +
    "Continue?"
  );
  
  if (!secondConfirm) {
    return;
  }
  
  
  localStorage.clear();
  
  alert(
    "JR POS data has been reset successfully."
  );
  
  window.location.reload();
}


/* =====================================================
   ABOUT
===================================================== */

function showAbout() {
  
  alert(
    "JR POS\n\n" +
    "Version 1.0.0\n" +
    "Professional Shop Management System"
  );
}


/* =====================================================
   PAGE READY
===================================================== */

document.addEventListener(
  "DOMContentLoaded",
  function() {
    
    console.log(
      "JR POS Settings loaded successfully."
    );
    
  }
);


