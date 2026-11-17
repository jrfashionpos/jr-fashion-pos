/* JR POS - Label/print command builder.
   MP58T-এর ভাষা (TSPL / ESC-POS / CPCL) মডেলভেদে আলাদা হতে পারে।
   Printer Settings থেকে ভাষা বেছে নিলে সেটা jr_print_lang_v1-এ সেভ হয়,
   আর Products > Label এবং Test Print দুটোই সেই ভাষায় পাঠায়। */
(function () {
  "use strict";
  var KEY = "jr_print_lang_v1";
  var LANGS = { tspl: "TSPL (লেবেল প্রিন্টার)", escpos: "ESC/POS (রসিদ প্রিন্টার)", cpcl: "CPCL" };

  function getLang() {
    var v = "";
    try { v = localStorage.getItem(KEY) || ""; } catch (e) {}
    return LANGS[v] ? v : "tspl";
  }
  function setLang(v) { try { localStorage.setItem(KEY, LANGS[v] ? v : "tspl"); } catch (e) {} }

  function clean(v, max) {
    return String(v == null ? "" : v).replace(/[^\x20-\x7E]/g, "?").replace(/["\\]/g, "").trim().slice(0, max);
  }
  function enc(s) { return new TextEncoder().encode(s); }
  function cat(parts) {
    var n = 0, i; for (i = 0; i < parts.length; i++) n += parts[i].length;
    var out = new Uint8Array(n), o = 0;
    for (i = 0; i < parts.length; i++) { out.set(parts[i], o); o += parts[i].length; }
    return out;
  }
  function center(v, cw) { return Math.max(4, Math.floor((304 - v.length * (cw || 12)) / 2)); }

  /* TSPL: JR_BARCODE_GENERATOR (যে অ্যাপে MP58T-তে ঠিকমতো প্রিন্ট হয়) থেকে
     হুবহু একই লেআউট — একই X/Y অফসেট, বারকোড উচ্চতা ৪৫, module হিসাব। */
  function tspl(d) {
    var cx = function (v) { return Math.max(4, Math.floor((304 - v.length * 12) / 2) - 24); };
    var numeric = /^\d+$/.test(d.barcode);
    var modules = numeric && d.barcode.length >= 2
      ? 11 + Math.floor(d.barcode.length / 2) * 11 + (d.barcode.length % 2 ? 11 : 0) + 11 + 13
      : 11 + d.barcode.length * 11 + 11 + 13;
    var dots = Math.max(1, Math.min(3, Math.floor(288 / modules)));
    var bw = Math.min(288, modules * dots);
    var x = Math.max(8, Math.floor((304 - bw) / 2) - 32);
    var lines = [
      "SIZE 38 mm,25 mm", "GAP 2 mm,0 mm", "DIRECTION 1", "REFERENCE 0,0", "CLS",
      'TEXT ' + cx(d.shop) + ',12,"0",0,1,1,"' + d.shop + '"',
      'TEXT ' + cx(d.name) + ',46,"0",0,1,1,"' + d.name + '"',
      'BARCODE ' + x + ',76,"128",45,0,0,' + dots + ',' + dots + ',"' + d.barcode + '"',
      'TEXT ' + cx(d.barcode) + ',129,"0",0,1,1,"' + d.barcode + '"'
    ];
    if (d.price) lines.push('TEXT ' + cx(d.price) + ',163,"0",0,1,1,"' + d.price + '"');
    lines.push("PRINT 1,1");
    return enc(lines.join("\r\n") + "\r\n");
  }

  function escpos(d) {
    var data = enc("{B" + d.barcode);
    var parts = [
      new Uint8Array([0x1B, 0x40, 0x1B, 0x61, 0x01]),
      enc(d.shop + "\n" + d.name + "\n"),
      new Uint8Array([0x1D, 0x68, 0x50, 0x1D, 0x77, 0x02, 0x1D, 0x48, 0x02, 0x1D, 0x6B, 0x49, data.length]),
      data,
      enc("\n")
    ];
    if (d.price) parts.push(enc(d.price + "\n"));
    // feed + partial cut: অনেক সস্তা প্রিন্টার cut/feed ছাড়া বাফারের ডেটা ছাপে না
    parts.push(new Uint8Array([0x1B, 0x64, 0x03, 0x1D, 0x56, 0x01]));
    return cat(parts);
  }

  function cpcl(d) {
    var lines = [
      "! 0 203 203 200 1", "PAGE-WIDTH 304", "CENTER",
      'TEXT 0 0 0 8 ' + d.shop,
      'TEXT 0 0 0 34 ' + d.name,
      'BARCODE 128 1 1 50 0 62 ' + d.barcode,
      'TEXT 0 0 0 118 ' + d.barcode
    ];
    if (d.price) lines.push('TEXT 0 0 0 146 ' + d.price);
    lines.push("FORM", "PRINT");
    return enc(lines.join("\r\n") + "\r\n");
  }

  /* p: {name, barcode, productCode, sellingPrice}; opts: {lang, showPrice, shop} */
  function build(p, opts) {
    opts = opts || {};
    var raw = String(p.barcode || p.productCode || "").trim();
    if (raw.length > 24) throw new Error("Barcode সর্বোচ্চ ২৪ অক্ষর হতে হবে।");
    var barcode = clean(raw, 24);
    if (!barcode) throw new Error("Barcode পাওয়া যায়নি।");
    var d = {
      shop: clean(opts.shop || (function () { try { return localStorage.getItem("jrShopName"); } catch (e) { return ""; } })() || "JR FASHION", 30),
      name: clean(p.name || "Product", 30),
      barcode: barcode,
      price: opts.showPrice === false ? "" : clean("Price: " + (Number(p.sellingPrice) || 0), 18)
    };
    var lang = opts.lang || getLang();
    if (lang === "escpos") return escpos(d);
    if (lang === "cpcl") return cpcl(d);
    return tspl(d);
  }

  window.JRLabelBytes = {
    langs: LANGS, getLang: getLang, setLang: setLang, build: build,
    calibrate: function () { return enc("SIZE 38 mm,25 mm\r\nGAP 2 mm,0 mm\r\nGAPDETECT\r\n"); }
  };
})();
