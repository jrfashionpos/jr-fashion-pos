/* JR POS - Receipt print (Bluetooth thermal printer)
   invoice.html-এর Print Invoice বাটনে চাপ দিলে রসিদ ছবি (bitmap) বানিয়ে
   Bluetooth প্রিন্টারে পাঠায়। ছবি হিসেবে পাঠানো হয় বলে বাংলা লেখাও ঠিকমতো ছাপা হয়।
   অ্যাপের বাইরে (ব্রাউজারে) বা "Browser" বেছে নিলে আগের window.print() চলবে। */
(function () {
  "use strict";

  var PRINTER_KEY = "jr_selected_printer_v1";
  var MODE_KEY = "jr_receipt_mode_v1";   // escpos | tspl | browser
  var WIDTH_KEY = "jr_receipt_dots_v1";  // 384 (58mm) | 576 (80mm)

  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function json(k, fb) { try { var v = JSON.parse(ls(k) || "null"); return v == null ? fb : v; } catch (e) { return fb; } }
  function num(v) { return Number(v) || 0; }
  function pick() { for (var i = 0; i < arguments.length; i++) { var v = arguments[i]; if (v !== undefined && v !== null && v !== "") return v; } return ""; }
  function money(v) {
    var n = Math.round(num(v) * 100) / 100;
    return (Number.isInteger(n) ? String(n) : n.toFixed(2)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  /* ---------- sale data (invoice.js-এর মতো একই নিয়মে) ---------- */
  function currentSale() {
    var sales = json("jrSales", []);
    if (!Array.isArray(sales) || !sales.length) return null;
    var p = new URLSearchParams(window.location.search);
    var id = p.get("id") || p.get("saleId");
    if (id) {
      var f = sales.filter(function (s) { return String(pick(s.id, s.saleId, s.invoiceId)) === String(id); })[0];
      if (f) return f;
    }
    return sales[sales.length - 1];
  }

  function formatDate(v) {
    if (!v) return "-";
    var s = String(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { var a = s.split("-"); return a[2] + "-" + a[1] + "-" + a[0]; }
    var d = new Date(v);
    if (isNaN(d.getTime())) return s;
    return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  }

  function collect(sale) {
    var shop = json("jrShopSettings", {});
    var inv = json("jrInvoiceSettings", {});
    var items = pick(sale.items, sale.cart, sale.products, []);
    if (!Array.isArray(items)) items = [];
    items = items.map(function (it) {
      var q = num(pick(it.quantity, it.qty, 0));
      var pr = num(pick(it.sellingPrice, it.salePrice, it.price, 0));
      return { name: String(pick(it.productName, it.name, it.product, it.title, "Product")), qty: q, price: pr, total: q * pr };
    });
    var calc = items.reduce(function (t, i) { return t + i.total; }, 0);
    var subtotal = num(pick(sale.subtotal, sale.subTotal, calc));
    var discount = num(pick(sale.discount, sale.discountAmount, 0));
    var total = num(pick(sale.grandTotal, sale.total, sale.totalAmount, Math.max(0, subtotal - discount)));
    var paid = num(pick(sale.paidAmount, sale.paid, sale.paymentAmount, 0));
    var stored = pick(sale.dueAmount, sale.due);
    var due = stored !== "" ? Math.max(0, num(stored)) : Math.max(0, total - paid);
    var c = sale.customer;
    var cname = (c && typeof c === "object") ? pick(c.name, c.customerName) : pick(sale.customerName, typeof c === "string" ? c : "");
    var cphone = (c && typeof c === "object") ? pick(c.phone, c.mobile, c.customerPhone) : pick(sale.customerPhone, sale.phone, sale.mobile);
    var ptype = String(pick(sale.paymentType, sale.payment, "cash")).toLowerCase();
    return {
      shopName: String(pick(shop.shopName, shop.businessName, "JR POS")),
      shopPhone: String(pick(shop.shopPhone, shop.phone, shop.mobile, shop.contact)),
      shopAddress: String(pick(shop.shopAddress, shop.address)),
      footer: String(pick(inv.footerMessage, inv.footer, "Thank you for shopping with us.")),
      invoice: String(pick(sale.invoice, sale.invoiceNo, sale.invoiceNumber, sale.ivn, "INV-" + String(pick(sale.id, Date.now())).slice(-6))),
      date: formatDate(pick(sale.saleDate, sale.date, sale.createdAt)),
      customer: String(cname || "Walk-in Customer"),
      phone: String(cphone || ""),
      items: items, subtotal: subtotal, discount: discount, total: total, paid: paid, due: due,
      type: (due > 0 || ptype === "due") ? "DUE" : "CASH"
    };
  }

  /* ---------- receipt -> canvas -> 1-bit bitmap ---------- */
  var FONT = "'Noto Sans Bengali','Hind Siliguri','Noto Sans',system-ui,sans-serif";
  function font(size, bold) { return (bold ? "bold " : "") + size + "px " + FONT; }

  function layout(d, W) {
    var PAD = 6, maxW = W - PAD * 2;
    var m = document.createElement("canvas").getContext("2d");
    var ops = [];
    function wrap(text, size, bold) {
      m.font = font(size, bold);
      var out = [], cur = "";
      String(text).split(/\s+/).forEach(function (w) {
        if (!w) return;
        var t = cur ? cur + " " + w : w;
        if (m.measureText(t).width <= maxW) { cur = t; return; }
        if (cur) out.push(cur);
        cur = "";
        while (m.measureText(w).width > maxW && w.length > 1) {
          var k = w.length - 1;
          while (k > 1 && m.measureText(w.slice(0, k)).width > maxW) k--;
          out.push(w.slice(0, k)); w = w.slice(k);
        }
        cur = w;
      });
      if (cur) out.push(cur);
      return out;
    }
    function text(t, size, bold, align) {
      if (!t) return;
      wrap(t, size, bold).forEach(function (l) { ops.push({ k: "t", s: l, size: size, bold: bold, align: align || "l", h: Math.round(size * 1.35) }); });
    }
    function pair(l, r, size, bold) { ops.push({ k: "p", l: l, r: r, size: size, bold: bold, h: Math.round(size * 1.4) }); }
    function rule() { ops.push({ k: "r", h: 14 }); }
    function gap(h) { ops.push({ k: "g", h: h }); }

    text(d.shopName, 30, true, "c");
    text(d.shopPhone, 20, false, "c");
    text(d.shopAddress, 20, false, "c");
    rule();
    text("Invoice: " + d.invoice, 21, true);
    text("Date: " + d.date, 21, false);
    text("Customer: " + d.customer, 21, false);
    text(d.phone ? "Phone: " + d.phone : "", 21, false);
    rule();
    d.items.forEach(function (it) {
      text(it.name, 22, true);
      pair(money(it.qty) + " x " + money(it.price), money(it.total), 22, false);
    });
    rule();
    pair("Subtotal", money(d.subtotal), 22, false);
    if (d.discount > 0) pair("Discount", "-" + money(d.discount), 22, false);
    pair("TOTAL", money(d.total), 28, true);
    pair("Paid", money(d.paid), 22, false);
    if (d.due > 0) pair("DUE", money(d.due), 24, true);
    pair("Payment", d.type, 22, false);
    rule();
    text(d.footer, 20, false, "c");
    gap(36);

    var y = 8;
    ops.forEach(function (o) { o.y = y; y += o.h; });
    return { ops: ops, height: y, pad: PAD };
  }

  function drawCanvas(d, W) {
    var L = layout(d, W);
    var cv = document.createElement("canvas");
    cv.width = W; cv.height = L.height;
    var ctx = cv.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, L.height);
    ctx.fillStyle = "#000"; ctx.strokeStyle = "#000"; ctx.textBaseline = "top";
    L.ops.forEach(function (o) {
      if (o.k === "r") {
        ctx.setLineDash([4, 3]); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(L.pad, o.y + 6); ctx.lineTo(W - L.pad, o.y + 6); ctx.stroke();
        return;
      }
      if (o.k === "g") return;
      ctx.font = font(o.size, o.bold);
      if (o.k === "t") {
        ctx.textAlign = o.align === "c" ? "center" : "left";
        ctx.fillText(o.s, o.align === "c" ? W / 2 : L.pad, o.y);
      } else {
        ctx.textAlign = "left"; ctx.fillText(o.l, L.pad, o.y);
        ctx.textAlign = "right"; ctx.fillText(o.r, W - L.pad, o.y);
      }
    });
    return cv;
  }

  // black = bit 1 (MSB first)
  function pack(imageData, W, H) {
    var wb = W / 8, out = new Uint8Array(wb * H), px = imageData.data;
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var i = (y * W + x) * 4;
        var gray = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        if (gray < 160) out[y * wb + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
    return out;
  }

  function concat(parts) {
    var n = 0; parts.forEach(function (p) { n += p.length; });
    var out = new Uint8Array(n), o = 0;
    parts.forEach(function (p) { out.set(p, o); o += p.length; });
    return out;
  }
  function ascii(s) { var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255; return a; }

  function escposBytes(bits, W, H) {
    var wb = W / 8, parts = [Uint8Array.of(0x1b, 0x40)];
    for (var y = 0; y < H; y += 128) {
      var h = Math.min(128, H - y);
      parts.push(Uint8Array.of(0x1d, 0x76, 0x30, 0, wb & 255, wb >> 8, h & 255, h >> 8));
      parts.push(bits.subarray(y * wb, (y + h) * wb));
    }
    parts.push(Uint8Array.of(0x1b, 0x64, 4));
    return concat(parts);
  }

  // TSPL BITMAP-এ 0 = কালো, তাই বিট উল্টে পাঠানো হয়
  function tsplBytes(bits, W, H) {
    var inv = new Uint8Array(bits.length);
    for (var i = 0; i < bits.length; i++) inv[i] = bits[i] ^ 0xff;
    var wb = W / 8, mmW = W === 384 ? 58 : 80, mmH = Math.ceil(H / 8) + 2;
    var head = "SIZE " + mmW + " mm," + mmH + " mm\r\nGAP 0 mm,0 mm\r\nDIRECTION 1\r\nCLS\r\nBITMAP 0,0," + wb + "," + H + ",0,";
    return concat([ascii(head), inv, ascii("\r\nPRINT 1,1\r\n")]);
  }

  window.JRReceipt = { _pack: pack, _escpos: escposBytes, _tspl: tsplBytes, _collect: collect, _money: money };

  /* ---------- UI + print ---------- */
  var btn = document.getElementById("printInvoiceBtn");
  if (!btn) return;

  function toast(msg, bad) {
    var t = document.getElementById("jrReceiptToast");
    if (!t) {
      t = document.createElement("div"); t.id = "jrReceiptToast";
      t.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;color:#fff;font:600 14px/1.4 sans-serif;padding:10px 16px;border-radius:14px;max-width:90vw;text-align:center";
      document.body.appendChild(t);
    }
    t.style.background = bad ? "#b91c1c" : "#1f2937";
    t.textContent = msg; t.style.display = "block";
    clearTimeout(t._h); t._h = setTimeout(function () { t.style.display = "none"; }, bad ? 6000 : 3500);
  }

  function addControls() {
    var host = btn.parentNode;
    if (!host || document.getElementById("jrReceiptCtl")) return;
    var box = document.createElement("div");
    box.id = "jrReceiptCtl";
    box.style.cssText = "margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;font:14px sans-serif";
    function sel(id, label, opts, key, def) {
      var w = document.createElement("label");
      w.style.cssText = "flex:1;min-width:140px;display:flex;flex-direction:column;gap:4px;color:#475569";
      w.textContent = label;
      var s = document.createElement("select"); s.id = id;
      s.style.cssText = "padding:10px;border-radius:12px;border:1px solid #cbd5e1;background:#fff;font-size:14px";
      opts.forEach(function (o) { var e = document.createElement("option"); e.value = o[0]; e.textContent = o[1]; s.appendChild(e); });
      s.value = ls(key) || def;
      if (s.value !== (ls(key) || def)) s.value = def;
      s.addEventListener("change", function () { lsSet(key, s.value); });
      w.appendChild(s); return w;
    }
    box.appendChild(sel("rcMode", "Receipt print", [["escpos", "Bluetooth (ESC/POS)"], ["tspl", "Bluetooth (TSPL)"], ["browser", "Browser print"]], MODE_KEY, "escpos"));
    box.appendChild(sel("rcWidth", "Paper width", [["384", "58 mm"], ["576", "80 mm"]], WIDTH_KEY, "384"));
    host.appendChild(box);
  }
  addControls();

  var busy = false;
  btn.addEventListener("click", async function (e) {
    var cap = window.Capacitor;
    var native = !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
    var mode = ls(MODE_KEY) || "escpos";
    if (!native || mode === "browser" || !window.JRThermalPrinter) return; // আগের window.print() চলবে
    e.stopImmediatePropagation(); e.preventDefault();
    if (busy) return;
    var sel = json(PRINTER_KEY, null);
    if (!sel || !sel.address) { toast("আগে Printer Settings থেকে প্রিন্টার Connect করুন।", true); return; }
    var sale = currentSale();
    if (!sale) { toast("কোনো বিক্রি পাওয়া যায়নি।", true); return; }
    busy = true;
    try {
      toast("রসিদ তৈরি হচ্ছে...");
      if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (_) {} }
      var W = Number(ls(WIDTH_KEY)) === 576 ? 576 : 384;
      var cv = drawCanvas(collect(sale), W);
      var bits = pack(cv.getContext("2d").getImageData(0, 0, W, cv.height), W, cv.height);
      var bytes = mode === "tspl" ? tsplBytes(bits, W, cv.height) : escposBytes(bits, W, cv.height);
      toast("প্রিন্টারে পাঠানো হচ্ছে...");
      try { await window.JRThermalPrinter.disconnect(); } catch (_) {}
      await window.JRThermalPrinter.connect(sel.address);
      await window.JRThermalPrinter.print(sel.address, bytes);
      toast("রসিদ প্রিন্টের জন্য পাঠানো হয়েছে (" + bytes.length + " bytes)");
    } catch (err) {
      toast("প্রিন্ট হয়নি: " + String((err && err.message) || err).slice(0, 120), true);
    } finally { busy = false; }
  }, true);
})();
