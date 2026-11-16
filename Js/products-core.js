/* =========================================================
   JR FASHION POS - PRODUCT CATALOG, CODE128 BARCODE & STOCK
   Shared by Pages/products.html and Pages/sale.html

   Storage (localStorage, synced by online-sync.js automatically):
     jrProducts    -> product catalog
     jrStockMoves  -> manual stock in / out entries

   STOCK IS NEVER STORED AS A NUMBER. It is always calculated:
     stock = opening stock
           + manual stock moves (+ / -)
           - quantity sold   (jrSales items that carry a productId)
           + quantity returned (jrSalesReturns)
   So editing, deleting or returning a sale keeps stock correct
   without touching any of the existing sale / return code.
========================================================= */
(function () {
  "use strict";

  const PRODUCTS_KEY = "jrProducts";
  const MOVES_KEY = "jrStockMoves";
  const SALES_KEY = "jrSales";
  const RETURNS_KEY = "jrSalesReturns";
  const BARCODE_PREFIX = "JR";
  const PRODUCT_CODE_START = 1001;
  const PRODUCT_SEQ_KEY = "jrProductCodeSequence";

  /* ---------------------------------------------------------
     SAFE STORAGE HELPERS
  --------------------------------------------------------- */
  function readArray(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(value) ? value.filter(x => x && typeof x === "object") : [];
    } catch (e) {
      console.warn("JRProducts: could not read " + key, e);
      return [];
    }
  }

  function writeArray(key, list) {
    localStorage.setItem(key, JSON.stringify(list));
  }

  const num = v => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  function newId(prefix) {
    return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* ---------------------------------------------------------
     BUYING CODE  (same letter system the Sale page uses)
     R/r = 2/1  A/a = 4/3  S/s = 6/5  E/e = 8/7  L/l = 0/9
  --------------------------------------------------------- */
  const CODE_TO_DIGIT = { R: 2, r: 1, A: 4, a: 3, S: 6, s: 5, E: 8, e: 7, L: 0, l: 9 };
  const DIGIT_TO_CODE = { 0: "L", 1: "r", 2: "R", 3: "a", 4: "A", 5: "s", 6: "S", 7: "e", 8: "E", 9: "l" };

  function decodeBuyingCode(code) {
    const value = String(code == null ? "" : code).trim();
    if (!value || !/^[RrAaSsEeLl]+$/.test(value)) return null;
    const n = Number(value.split("").map(ch => CODE_TO_DIGIT[ch]).join(""));
    return Number.isSafeInteger(n) ? n : null;
  }

  function encodeBuyingCode(price) {
    const n = Number(price);
    if (!Number.isSafeInteger(n) || n < 0) return "";
    return String(n).split("").map(d => DIGIT_TO_CODE[d]).join("");
  }

  /* ---------------------------------------------------------
     CODE 128 ENCODER  (subset B, with subset C for digit runs)
     Output is an SVG string. Works fully offline.
  --------------------------------------------------------- */
  const C128 = [
    "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
    "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
    "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
    "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
    "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
    "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
    "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
    "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
    "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
    "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
    "114131", "311141", "411131", "211412", "211214", "211232", "2331112"
  ];
  const START_B = 104, START_C = 105, STOP = 106, SWITCH_C = 99, SWITCH_B = 100;

  function isPrintable(text) {
    return /^[\x20-\x7e]+$/.test(text);
  }

  /** Returns the array of Code128 symbol values (start ... checksum, stop). */
  function code128Values(text) {
    text = String(text);
    if (!text || !isPrintable(text)) throw new Error("Code128 needs printable ASCII text.");
    const n = text.length;
    const isDigit = i => i < n && text[i] >= "0" && text[i] <= "9";
    const digitRun = pos => { let k = 0; while (isDigit(pos + k)) k++; return k; };
    const vals = [];
    let mode = null;
    let pos = 0;
    while (pos < n) {
      const run = digitRun(pos);
      const need = mode === "C" ? 2 : (pos === 0 || pos + run === n ? 4 : 6);
      if (run >= need) {
        if (mode !== "C") {
          if (run % 2 === 1) {            // odd run: first digit goes in subset B
            if (mode === null) { vals.push(START_B); mode = "B"; }
            vals.push(text.charCodeAt(pos) - 32);
            pos++;
          }
          if (mode === null) vals.push(START_C); else vals.push(SWITCH_C);
          mode = "C";
        }
        while (isDigit(pos) && isDigit(pos + 1)) {
          vals.push(Number(text.substr(pos, 2)));
          pos += 2;
        }
        if (pos < n) { vals.push(SWITCH_B); mode = "B"; }
      } else {
        if (mode === null) { vals.push(START_B); mode = "B"; }
        else if (mode === "C") { vals.push(SWITCH_B); mode = "B"; }
        vals.push(text.charCodeAt(pos) - 32);
        pos++;
      }
    }
    let sum = vals[0];
    for (let i = 1; i < vals.length; i++) sum += vals[i] * i;
    vals.push(sum % 103);
    vals.push(STOP);
    return vals;
  }

  /** Returns array of bar/space widths in modules, starting with a bar. */
  function code128Widths(text) {
    const widths = [];
    code128Values(text).forEach(v => {
      String(C128[v]).split("").forEach(d => widths.push(Number(d)));
    });
    return widths;
  }

  /**
   * SVG for a Code128 barcode.
   * opts: { module: px per module (default 2), height: px (default 60), quiet: modules (default 10) }
   */
  function code128Svg(text, opts) {
    opts = opts || {};
    const mod = opts.module || 2;
    const height = opts.height || 60;
    const quiet = opts.quiet == null ? 10 : opts.quiet;
    const widths = code128Widths(text);
    const total = widths.reduce((a, b) => a + b, 0) + quiet * 2;
    let x = quiet, bar = true, rects = "";
    widths.forEach(w => {
      if (bar) rects += '<rect x="' + x * mod + '" y="0" width="' + w * mod + '" height="' + height + '"/>';
      x += w;
      bar = !bar;
    });
    return '<svg xmlns="http://www.w3.org/2000/svg" class="barcode-svg" viewBox="0 0 ' + total * mod + " " + height +
      '" width="' + total * mod + '" height="' + height + '" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="Barcode ' +
      String(text).replace(/[&<>"']/g, "") + '"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">' + rects + "</g></svg>";
  }

  /* ---------------------------------------------------------
     CATALOG
  --------------------------------------------------------- */
  function getAll() {
    const list = readArray(PRODUCTS_KEY);
    let max = PRODUCT_CODE_START - 1;
    list.forEach(p => {
      const n = Number(p.productCode);
      if (Number.isSafeInteger(n) && n >= PRODUCT_CODE_START) max = Math.max(max, n);
    });
    let changed = false;
    list.forEach(p => {
      if (p.productCode == null || !/^\d+$/.test(String(p.productCode)) || Number(p.productCode) < PRODUCT_CODE_START) {
        p.productCode = String(++max);
        changed = true;
      }
    });
    const savedSequence = Number(localStorage.getItem(PRODUCT_SEQ_KEY) || 0);
    if (max > savedSequence) localStorage.setItem(PRODUCT_SEQ_KEY, String(max));
    if (changed) writeArray(PRODUCTS_KEY, list);
    return list;
  }
  function saveAll(list) { writeArray(PRODUCTS_KEY, list); }
  function getById(id) { return getAll().find(p => String(p.id) === String(id)) || null; }

  function normBarcode(code) { return String(code == null ? "" : code).trim(); }

  function findByBarcode(code) {
    const c = normBarcode(code);
    if (!c) return null;
    const lower = c.toLowerCase();
    return getAll().find(p =>
      normBarcode(p.barcode).toLowerCase() === lower ||
      String(p.productCode || "").trim().toLowerCase() === lower
    ) || null;
  }

  function isBarcodeTaken(code, exceptId) {
    const c = normBarcode(code).toLowerCase();
    if (!c) return false;
    return getAll().some(p => String(p.id) !== String(exceptId) && (
      normBarcode(p.barcode).toLowerCase() === c ||
      String(p.productCode || "").trim().toLowerCase() === c
    ));
  }

  /** Next free auto barcode: JR000001, JR000002 ... */
  function nextBarcode() {
    const list = getAll();
    let max = 0;
    list.forEach(p => {
      const m = new RegExp("^" + BARCODE_PREFIX + "(\\d+)$", "i").exec(normBarcode(p.barcode));
      if (m) max = Math.max(max, Number(m[1]));
    });
    let n = max + 1, code;
    do { code = BARCODE_PREFIX + String(n).padStart(6, "0"); n++; } while (isBarcodeTaken(code));
    return code;
  }

  /** Sequential permanent numeric product identity: 1001, 1002, ... */
  function nextProductCode() {
    const list = getAll();
    let max = Number(localStorage.getItem(PRODUCT_SEQ_KEY) || (PRODUCT_CODE_START - 1));
    if (!Number.isSafeInteger(max) || max < PRODUCT_CODE_START - 1) max = PRODUCT_CODE_START - 1;
    list.forEach(p => {
      const n = Number(p.productCode);
      if (Number.isSafeInteger(n) && n >= PRODUCT_CODE_START) max = Math.max(max, n);
    });
    return String(max + 1);
  }

  function allocateProductCode() {
    const code = nextProductCode();
    localStorage.setItem(PRODUCT_SEQ_KEY, code);
    return code;
  }

  /**
   * Add a product. data: { name, buyingCode, sellingPrice, openingStock, lowStockAlert, barcode? }
   * Returns { ok:true, product } or { ok:false, error }
   */
  function addProduct(data) {
    const v = validate(data, null);
    if (!v.ok) return v;
    const now = new Date().toISOString();
    const productCode = allocateProductCode();
    const product = {
      id: newId("p_"),
      productCode,
      name: v.name,
      barcode: v.barcode || productCode,
      buyingCode: v.buyingCode,
      buyingPrice: v.buyingPrice,
      sellingPrice: v.sellingPrice,
      openingStock: v.openingStock,
      lowStockAlert: v.lowStockAlert,
      createdAt: now,
      updatedAt: now
    };
    const list = getAll();
    list.push(product);
    saveAll(list);
    return { ok: true, product };
  }

  function updateProduct(id, data) {
    const list = getAll();
    const index = list.findIndex(p => String(p.id) === String(id));
    if (index === -1) return { ok: false, error: "পণ্যটি পাওয়া যায়নি।" };
    const v = validate(data, id);
    if (!v.ok) return v;
    const old = list[index];
    list[index] = Object.assign({}, old, {
      name: v.name,
      barcode: v.barcode || old.barcode || old.productCode || nextBarcode(),
      buyingCode: v.buyingCode,
      buyingPrice: v.buyingPrice,
      sellingPrice: v.sellingPrice,
      lowStockAlert: v.lowStockAlert,
      updatedAt: new Date().toISOString()
    });
    saveAll(list);
    return { ok: true, product: list[index] };
  }

  function removeProduct(id) {
    saveAll(getAll().filter(p => String(p.id) !== String(id)));
    writeArray(MOVES_KEY, readArray(MOVES_KEY).filter(m => String(m.productId) !== String(id)));
  }

  function validate(data, exceptId) {
    data = data || {};
    const name = String(data.name || "").trim();
    if (!name) return { ok: false, error: "পণ্যের নাম লিখুন।", field: "name" };

    const buyingCode = String(data.buyingCode || "").trim();
    const buyingPrice = decodeBuyingCode(buyingCode);
    if (buyingPrice === null) {
      return { ok: false, error: "Buying Code ঠিক নয়। শুধু R, A, S, E, L ব্যবহার করুন (বড়/ছোট হাতের অক্ষর গুরুত্বপূর্ণ)।", field: "buyingCode" };
    }

    const sellingPrice = Number(data.sellingPrice);
    if (!Number.isFinite(sellingPrice) || sellingPrice < 0 || data.sellingPrice === "" || data.sellingPrice == null) {
      return { ok: false, error: "বিক্রয় মূল্য সঠিকভাবে লিখুন।", field: "sellingPrice" };
    }

    let openingStock = 0;
    if (data.openingStock !== undefined && data.openingStock !== "" && data.openingStock !== null) {
      openingStock = Number(data.openingStock);
      if (!Number.isFinite(openingStock)) return { ok: false, error: "স্টকের সংখ্যা সঠিক নয়।", field: "openingStock" };
    }

    let lowStockAlert = 0;
    if (data.lowStockAlert !== undefined && data.lowStockAlert !== "" && data.lowStockAlert !== null) {
      lowStockAlert = Number(data.lowStockAlert);
      if (!Number.isFinite(lowStockAlert) || lowStockAlert < 0) return { ok: false, error: "Low stock সংখ্যা সঠিক নয়।", field: "lowStockAlert" };
    }

    const barcode = normBarcode(data.barcode);
    if (barcode) {
      if (!isPrintable(barcode)) return { ok: false, error: "বারকোডে শুধু ইংরেজি অক্ষর, সংখ্যা ও সাধারণ চিহ্ন ব্যবহার করুন।", field: "barcode" };
      if (barcode.length > 40) return { ok: false, error: "বারকোড অনেক বড় (সর্বোচ্চ ৪০ অক্ষর)।", field: "barcode" };
      if (isBarcodeTaken(barcode, exceptId)) return { ok: false, error: "এই বারকোড অন্য একটি পণ্যে আছে।", field: "barcode" };
    }

    return { ok: true, name, buyingCode, buyingPrice, sellingPrice, openingStock, lowStockAlert, barcode };
  }

  /* ---------------------------------------------------------
     STOCK  (calculated, never stored)
  --------------------------------------------------------- */
  function movesFor(productId) {
    return readArray(MOVES_KEY)
      .filter(m => String(m.productId) === String(productId))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  function addMove(productId, qty, note) {
    qty = Number(qty);
    if (!Number.isFinite(qty) || qty === 0) return { ok: false, error: "সংখ্যা সঠিক নয়।" };
    const list = readArray(MOVES_KEY);
    list.push({
      id: newId("m_"),
      productId: String(productId),
      qty,
      note: String(note || "").trim().slice(0, 120),
      date: new Date().toISOString()
    });
    writeArray(MOVES_KEY, list);
    return { ok: true };
  }

  /** Quantity sold / returned per productId, from existing sale + return records. */
  function salesTotals() {
    const sold = new Map();
    const returned = new Map();
    const sales = readArray(SALES_KEY);
    const byId = new Map();
    sales.forEach(sale => {
      byId.set(String(sale.id), sale);
      (Array.isArray(sale.items) ? sale.items : []).forEach(item => {
        if (!item || !item.productId) return;
        const pid = String(item.productId);
        sold.set(pid, (sold.get(pid) || 0) + num(item.quantity ?? item.qty));
      });
    });
    readArray(RETURNS_KEY).forEach(r => {
      const sale = byId.get(String(r.saleId));
      const item = sale && Array.isArray(sale.items) ? sale.items[Number(r.itemIndex)] : null;
      if (!item || !item.productId) return;
      const pid = String(item.productId);
      returned.set(pid, (returned.get(pid) || 0) + Math.max(0, num(r.quantity)));
    });
    return { sold, returned };
  }

  /** Map(productId -> current stock) for every product. */
  function stockMap() {
    const { sold, returned } = salesTotals();
    const moves = new Map();
    readArray(MOVES_KEY).forEach(m => {
      const pid = String(m.productId);
      moves.set(pid, (moves.get(pid) || 0) + num(m.qty));
    });
    const out = new Map();
    getAll().forEach(p => {
      const pid = String(p.id);
      out.set(pid, num(p.openingStock) + (moves.get(pid) || 0) - (sold.get(pid) || 0) + (returned.get(pid) || 0));
    });
    return out;
  }

  /**
   * Current stock for one product.
   * opts.excludeSaleId : ignore that sale (used while editing it, because the
   *                      sale page already holds its items in the cart).
   */
  function stockOf(productId, opts) {
    const product = getById(productId);
    if (!product) return null;
    const pid = String(productId);
    let stock = stockMap().get(pid);
    if (opts && opts.excludeSaleId != null) {
      const sale = readArray(SALES_KEY).find(s => String(s.id) === String(opts.excludeSaleId));
      if (sale && Array.isArray(sale.items)) {
        sale.items.forEach(item => {
          if (item && String(item.productId) === pid) stock += num(item.quantity ?? item.qty);
        });
      }
    }
    return stock;
  }

  function stockStatus(product, stock) {
    if (stock <= 0) return "out";
    if (num(product.lowStockAlert) > 0 && stock <= num(product.lowStockAlert)) return "low";
    return "ok";
  }

  /* ---------------------------------------------------------
     SALE PAGE HELPER: put catalog products first in the picker
  --------------------------------------------------------- */
  function mergeIntoHistory(history) {
    const catalog = getAll();
    if (!catalog.length) return history;
    const stocks = stockMap();
    const names = new Set();
    const mapped = catalog.map(p => {
      names.add(String(p.name).trim().toLowerCase());
      return {
        name: p.name,
        buyingPrice: num(p.buyingPrice),
        buyingCode: p.buyingCode || encodeBuyingCode(p.buyingPrice),
        sellingPrice: num(p.sellingPrice),
        lastUsed: "9999",
        productId: String(p.id),
        productCode: String(p.productCode || ""),
        barcode: p.barcode,
        stock: stocks.get(String(p.id))
      };
    }).sort((a, b) => a.name.localeCompare(b.name));
    const rest = (Array.isArray(history) ? history : []).filter(h => !names.has(String(h.name).trim().toLowerCase()));
    return mapped.concat(rest);
  }

  window.JRProducts = {
    keys: { PRODUCTS_KEY, MOVES_KEY },
    getAll, getById, findByBarcode, isBarcodeTaken, nextBarcode, nextProductCode,
    addProduct, updateProduct, removeProduct,
    addMove, movesFor, stockMap, stockOf, stockStatus,
    salesTotals, mergeIntoHistory,
    decodeBuyingCode, encodeBuyingCode,
    code128Svg, code128Values, code128Widths
  };
})();
