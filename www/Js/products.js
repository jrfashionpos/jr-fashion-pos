/* =========================================================
   JR FASHION POS - PRODUCTS PAGE
   Add / edit products, automatic Code128 barcode, stock, labels
========================================================= */
(function () {
  "use strict";

  const P = window.JRProducts;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = n => "৳" + (Number(n) || 0).toLocaleString("en-BD", { maximumFractionDigits: 2 });
  const fmtQty = n => (Math.round((Number(n) || 0) * 100) / 100).toString();

  let filter = "all";
  let query = "";
  let editingId = null;
  let stockProductId = null;
  let stockDir = "in";
  let labelProductId = null;

  /* ---------- tiny helpers ---------- */
  let toastTimer = null;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  function openModal(id) { $(id).hidden = false; document.body.style.overflow = "hidden"; }
  function closeModals() {
    document.querySelectorAll(".modal").forEach(m => { m.hidden = true; });
    document.body.style.overflow = "";
  }

  function showError(id, msg) {
    const el = $(id);
    if (!msg) { el.hidden = true; el.textContent = ""; return; }
    el.textContent = msg;
    el.hidden = false;
  }

  /* ---------- list ---------- */
  function render() {
    const products = P.getAll();
    const stocks = P.stockMap();

    let units = 0, low = 0, out = 0, costValue = 0, saleValue = 0;
    products.forEach(p => {
      const s = stocks.get(String(p.id)) || 0;
      units += Math.max(0, s);
      costValue += Math.max(0, s) * (Number(p.buyingPrice) || 0);
      saleValue += Math.max(0, s) * (Number(p.sellingPrice) || 0);
      const st = P.stockStatus(p, s);
      if (st === "out") out++; else if (st === "low") low++;
    });
    $("sumProducts").textContent = products.length;
    $("sumUnits").textContent = fmtQty(units);
    $("sumCostValue").textContent = money(costValue);
    $("sumSaleValue").textContent = money(saleValue);
    $("sumLow").textContent = low;
    $("sumOut").textContent = out;

    const q = query.trim().toLowerCase();
    const shown = products
      .filter(p => {
        const s = stocks.get(String(p.id)) || 0;
        const st = P.stockStatus(p, s);
        if (filter === "low" && st !== "low") return false;
        if (filter === "out" && st !== "out") return false;
        if (!q) return true;
        return String(p.name).toLowerCase().includes(q) || String(p.productCode || "").toLowerCase().includes(q) || String(p.barcode || "").toLowerCase().includes(q);
      })
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

    $("listCount").textContent = shown.length + (shown.length === 1 ? " item" : " items");
    const box = $("productList");

    if (!products.length) {
      box.innerHTML = '<div class="empty">এখনো কোনো পণ্য নেই।<br>উপরের <b>+ New</b> বাটনে চেপে প্রথম পণ্য যোগ করুন।<br>বারকোড নিজে থেকেই তৈরি হয়ে যাবে।</div>';
      return;
    }
    if (!shown.length) {
      box.innerHTML = '<div class="empty">কোনো পণ্য পাওয়া যায়নি।</div>';
      return;
    }

    box.innerHTML = shown.map(p => {
      const s = stocks.get(String(p.id)) || 0;
      const st = P.stockStatus(p, s);
      const label = st === "out" ? "Out of stock" : (st === "low" ? "Low: " + fmtQty(s) : "Stock: " + fmtQty(s));
      let svg = "";
      try { svg = P.code128Svg(p.barcode, { module: 2, height: 46 }); } catch (e) { svg = ""; }
      return '<article class="p-card" data-id="' + esc(p.id) + '">' +
        '<div class="p-top"><div class="p-name">' + esc(p.name) + '</div><div class="p-price">' + money(p.sellingPrice) + '</div></div>' +
        '<div class="p-meta"><span class="product-code-pill">Product: ' + esc(p.productCode || "") + '</span><span class="code-pill">Barcode: ' + esc(p.barcode) + '</span>' +
        '<span class="stock-badge ' + st + '">' + esc(label) + '</span>' +
        (p.buyingCode ? '<span>Code: ' + esc(p.buyingCode) + '</span>' : "") + '</div>' +
        (svg ? '<div class="p-barcode">' + svg + '</div>' : "") +
        '<div class="p-actions">' +
        '<button type="button" class="act" data-act="edit"><span class="material-icons">edit</span>Edit</button>' +
        '<button type="button" class="act" data-act="stock"><span class="material-icons">inventory_2</span>Stock</button>' +
        '<button type="button" class="act" data-act="label"><span class="material-icons">qr_code_2</span>Label</button>' +
        '<button type="button" class="act del" data-act="delete" aria-label="Delete"><span class="material-icons">delete</span></button>' +
        '</div></article>';
    }).join("");
  }

  /* ---------- add / edit ---------- */
  function openProductForm(id) {
    editingId = id || null;
    showError("formError", "");
    const p = id ? P.getById(id) : null;
    $("productModalTitle").textContent = p ? "Edit Product" : "New Product";
    $("fName").value = p ? p.name : "";
    $("fProductCode").value = p ? String(p.productCode || "") : P.nextProductCode();
    $("fBuyingCode").value = p ? (p.buyingCode || P.encodeBuyingCode(p.buyingPrice)) : "";
    $("fSelling").value = p ? p.sellingPrice : "";
    $("fLow").value = p ? (p.lowStockAlert || 0) : 0;
    $("fOpening").value = 0;
    $("openingField").hidden = !!p;               // stock of an existing product is changed from the Stock button
    $("fBarcode").value = p ? (p.barcode || p.productCode || "") : P.nextProductCode();
    $("barcodeHint").textContent = p
      ? "Product Code স্থায়ী। Barcode আলাদা করলে পুরোনো লেবেল আর কাজ করবে না।"
      : "ডিফল্টভাবে Product Code-ই Barcode হবে। চাইলে আলাদা Barcode লিখতে পারবেন।";
    $("saveProductBtn").textContent = p ? "Update Product" : "Save Product";
    openModal("productModal");
    setTimeout(() => $("fName").focus(), 60);
  }

  function submitProduct(event) {
    event.preventDefault();
    const data = {
      name: $("fName").value,
      buyingCode: $("fBuyingCode").value,
      sellingPrice: $("fSelling").value,
      openingStock: $("fOpening").value,
      lowStockAlert: $("fLow").value,
      barcode: $("fBarcode").value
    };
    const res = editingId ? P.updateProduct(editingId, data) : P.addProduct(data);
    if (!res.ok) {
      showError("formError", res.error);
      if (res.field) {
        const map = { name: "fName", buyingCode: "fBuyingCode", sellingPrice: "fSelling", openingStock: "fOpening", lowStockAlert: "fLow", barcode: "fBarcode" };
        const el = $(map[res.field]);
        if (el) el.focus();
      }
      return;
    }
    const wasEdit = !!editingId;
    closeModals();
    render();
    toast(wasEdit ? "পণ্য আপডেট হয়েছে" : "সংরক্ষণ হয়েছে • বারকোড: " + res.product.barcode);
  }

  /* ---------- stock ---------- */
  function openStock(id) {
    const p = P.getById(id);
    if (!p) return;
    stockProductId = id;
    stockDir = "in";
    $("stockModalTitle").textContent = p.name;
    $("sQty").value = "";
    $("sNote").value = "";
    showError("stockError", "");
    document.querySelectorAll(".seg-btn").forEach(b => b.classList.toggle("active", b.dataset.dir === "in"));
    refreshStockModal();
    openModal("stockModal");
  }

  function refreshStockModal() {
    const p = P.getById(stockProductId);
    if (!p) return;
    const current = P.stockOf(stockProductId);
    $("stockNow").textContent = fmtQty(current);
    const rows = [];
    if (Number(p.openingStock)) {
      rows.push('<div class="h-row"><div>Opening stock<small>' + esc((p.createdAt || "").slice(0, 10)) + '</small></div><span class="q plus">' + fmtQty(p.openingStock) + "</span></div>");
    }
    P.movesFor(stockProductId).slice(0, 30).forEach(m => {
      const plus = Number(m.qty) > 0;
      rows.push('<div class="h-row"><div>' + esc(m.note || (plus ? "Stock added" : "Stock reduced")) +
        "<small>" + esc((m.date || "").slice(0, 10)) + '</small></div><span class="q ' + (plus ? "plus" : "minus") + '">' +
        (plus ? "+" : "−") + fmtQty(Math.abs(m.qty)) + "</span></div>");
    });
    $("stockHistory").innerHTML = rows.length ? rows.join("") : '<div class="h-empty">এখনো কোনো স্টক এন্ট্রি নেই। বিক্রি হলে স্টক নিজে থেকে কমে যাবে।</div>';
  }

  function saveStock() {
    const qty = Number($("sQty").value);
    if (!Number.isFinite(qty) || qty <= 0) { showError("stockError", "১ বা তার বেশি সংখ্যা লিখুন।"); return; }
    if (stockDir === "out") {
      const current = P.stockOf(stockProductId);
      if (qty > current && !confirm("স্টক এখন " + fmtQty(current) + "। এর চেয়ে বেশি কমালে স্টক মাইনাসে যাবে। তবুও করবেন?")) return;
    }
    const res = P.addMove(stockProductId, stockDir === "in" ? qty : -qty, $("sNote").value);
    if (!res.ok) { showError("stockError", res.error); return; }
    showError("stockError", "");
    $("sQty").value = "";
    $("sNote").value = "";
    refreshStockModal();
    render();
    toast("স্টক সংরক্ষণ হয়েছে");
  }

  /* ---------- label ---------- */
  function labelHtml(p, showPrice) {
    let svg = "";
    try { svg = P.code128Svg(p.barcode, { module: 2, height: 60, quiet: 6 }); } catch (e) { svg = ""; }
    return '<div class="label"><div class="l-name">' + esc(p.name) + "</div>" + svg +
      '<div class="l-code">' + esc(p.barcode) + "</div>" +
      (showPrice ? '<div class="l-price">' + money(p.sellingPrice) + "</div>" : "") + "</div>";
  }

  function openLabel(id) {
    const p = P.getById(id);
    if (!p) return;
    labelProductId = id;
    $("lCopies").value = 1;
    $("lShowPrice").checked = true;
    refreshLabelPreview();
    openModal("labelModal");
  }

  function refreshLabelPreview() {
    const p = P.getById(labelProductId);
    if (!p) return;
    $("labelPreview").innerHTML = labelHtml(p, $("lShowPrice").checked);
  }

  function tsplLabelBytes(p, showPrice) {
    const clean = (v, max=35) => String(v ?? "").replace(/[^\x20-\x7E]/g, "?").replace(/["\\]/g, "").trim().slice(0,max);
    const shop = clean(localStorage.getItem("jrShopName") || "JR FASHION", 30);
    const product = clean(p.name || "Product", 30);
    const rawBarcode = String(p.barcode || p.productCode || "").trim();
    if (rawBarcode.length > 24) throw new Error("MP58T 38×25 mm label-এর Barcode সর্বোচ্চ ২৪ অক্ষর হতে হবে।");
    const barcode = clean(rawBarcode, 24);
    if (!barcode) throw new Error("Barcode পাওয়া যায়নি।");
    const price = clean("Price: " + (Number(p.sellingPrice)||0), 18);
    const center = (v, cw=12) => Math.max(4, Math.floor((304-v.length*cw)/2));
    const numeric = /^\d+$/.test(barcode);
    const modules = numeric ? 11 + Math.ceil(barcode.length/2)*11 + 24 : 11 + barcode.length*11 + 24;
    const moduleDots = Math.max(1, Math.min(3, Math.floor(288/modules)));
    const barcodeWidth = Math.min(288, modules*moduleDots);
    const barcodeX = Math.max(8, Math.floor((304-barcodeWidth)/2));
    const lines = [
      "SIZE 38 mm,25 mm","GAP 2 mm,0 mm","DIRECTION 1","REFERENCE 0,0","CLS",
      `TEXT ${center(shop)},8,"0",0,1,1,"${shop}"`,
      `TEXT ${center(product)},34,"0",0,1,1,"${product}"`,
      `BARCODE ${barcodeX},62,"128",42,0,0,${moduleDots},${moduleDots},"${barcode}"`,
      `TEXT ${center(barcode)},111,"0",0,1,1,"${barcode}"`
    ];
    if (showPrice) lines.push(`TEXT ${center(price)},145,"0",0,1,1,"${price}"`);
    lines.push("PRINT 1,1");
    return new TextEncoder().encode(lines.join("\r\n")+"\r\n");
  }

  async function printLabels() {
    const p = P.getById(labelProductId);
    if (!p) return;
    let copies = parseInt($("lCopies").value, 10);
    if (!Number.isFinite(copies) || copies < 1) copies = 1;
    if (copies > 200) copies = 200;
    const selected = (() => { try { return JSON.parse(localStorage.getItem("jr_selected_printer_v1") || "null"); } catch (_) { return null; } })();
    const isNativeApp = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
    if (isNativeApp && !window.JRThermalPrinter) {
      alert("Bluetooth printer bridge লোড হয়নি। অ্যাপ বন্ধ করে আবার খুলুন, তারপরও না হলে নতুন APK ইনস্টল করুন।");
      return;
    }
    if (isNativeApp && !selected?.address) {
      alert("আগে Printer Settings থেকে প্রিন্টার বেছে Connect করুন।");
      return;
    }
    if (window.JRThermalPrinter && selected?.address) {
      try {
        const bytes = tsplLabelBytes(p, $("lShowPrice").checked);
        for (let i=0; i<copies; i++) {
          const result = await window.JRThermalPrinter.print(selected.address, bytes);
          if (!result?.success || Number(result.bytesWritten) !== bytes.length) throw new Error("প্রিন্টারে সম্পূর্ণ ডেটা পাঠানো যায়নি।");
        }
        closeModals();
        toast(copies + "টি Barcode Label প্রিন্টের জন্য পাঠানো হয়েছে");
        return;
      } catch (err) {
        alert("Bluetooth প্রিন্ট ব্যর্থ: " + (err?.message || err));
        return;
      }
    }
    const one = labelHtml(p, $("lShowPrice").checked);
    $("labelSheet").innerHTML = new Array(copies).fill(one).join("");
    document.body.classList.add("printing-labels");
    window.print();
    setTimeout(() => document.body.classList.remove("printing-labels"), 500);
  }

  /* ---------- events ---------- */
  function bind() {
    const goHome = () => {
      const modal = $("productModal");
      const hasUnsaved = modal && !modal.hidden && ["fName","fBuyingCode","fSelling","fOpening","fLow","fBarcode"]
        .some(id => String($(id)?.value || "").trim() !== "");
      if (hasUnsaved && !window.confirm("আপনার Product Form-এ কিছু তথ্য আছে। Save না করে Home-এ যাবেন?")) return;
      window.location.href = "dashboard.html";
    };
    $("backBtn").addEventListener("click", goHome);
    $("homeBtn")?.addEventListener("click", goHome);
    $("productHomeBtn")?.addEventListener("click", goHome);
    $("addProductBtn").addEventListener("click", () => openProductForm(null));
    $("printerSettingsBtn")?.addEventListener("click", () => { window.location.href = "printer-settings.html"; });
    $("productForm").addEventListener("submit", submitProduct);
    $("searchInput").addEventListener("input", e => { query = e.target.value; render(); });

    document.querySelectorAll(".chip").forEach(chip => chip.addEventListener("click", () => {
      filter = chip.dataset.filter;
      document.querySelectorAll(".chip").forEach(c => c.classList.toggle("active", c === chip));
      render();
    }));

    document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", closeModals));
    document.querySelectorAll(".modal").forEach(m => m.addEventListener("click", e => { if (e.target === m) closeModals(); }));

    $("productList").addEventListener("click", e => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const card = btn.closest(".p-card");
      const id = card && card.dataset.id;
      if (!id) return;
      const act = btn.dataset.act;
      if (act === "edit") openProductForm(id);
      else if (act === "stock") openStock(id);
      else if (act === "label") openLabel(id);
      else if (act === "delete") {
        const p = P.getById(id);
        if (p && confirm('"' + p.name + '" মুছে ফেলবেন?\n\nআগের বিক্রির হিসাব অক্ষত থাকবে, কিন্তু এই পণ্যের স্টক ও বারকোড আর থাকবে না।')) {
          P.removeProduct(id);
          render();
          toast("পণ্য মুছে ফেলা হয়েছে");
        }
      }
    });

    document.querySelectorAll(".seg-btn").forEach(b => b.addEventListener("click", () => {
      stockDir = b.dataset.dir;
      document.querySelectorAll(".seg-btn").forEach(x => x.classList.toggle("active", x === b));
    }));
    $("saveStockBtn").addEventListener("click", saveStock);
    $("lShowPrice").addEventListener("change", refreshLabelPreview);
    $("printLabelBtn").addEventListener("click", printLabels);

    document.addEventListener("keydown", e => { if (e.key === "Escape") closeModals(); });
    window.addEventListener("pageshow", render);
    window.addEventListener("jr-online-sync-complete", render);
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (!P) { document.body.innerHTML = "<p style='padding:20px'>products-core.js লোড হয়নি।</p>"; return; }
    if (location.hash === "#low") {
      filter = "low";
      document.querySelectorAll(".chip").forEach(c => c.classList.toggle("active", c.dataset.filter === "low"));
    }
    bind();
    render();
  });
})();
