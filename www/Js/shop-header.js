(function () {
  "use strict";
  var KEY = "jrShopSettings";
  function apply() {
    var s = {};
    try { s = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { s = {}; }
    var name = document.getElementById("dashboardShopName");
    var slogan = document.getElementById("dashboardShopSlogan");
    var logo = document.getElementById("dashboardShopLogo");
    if (name) name.textContent = s.shopName || "JR POS";
    if (slogan) slogan.textContent = s.shopSlogan || "Shop Dashboard";
    if (logo && s.shopLogo) logo.src = s.shopLogo;
  }
  apply();
  window.addEventListener("pageshow", apply);
  window.addEventListener("storage", function (e) { if (!e.key || e.key === KEY) apply(); });
  setTimeout(apply, 1500);
  setTimeout(apply, 4000);
})();
