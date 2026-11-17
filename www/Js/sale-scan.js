/* =========================================================
   JR FASHION POS - SALE PAGE BARCODE SCAN
   Adds a "Scan Barcode" box to the Sale page.
   A scanned product goes straight into the cart; the price can be
   changed afterwards with the normal cart Edit button.

   Works with:
     - Bluetooth / USB barcode scanners (they type the code + Enter)
     - typing the code by hand + Enter
     - phone camera (only if the phone's WebView supports BarcodeDetector)
========================================================= */
(function () {
  "use strict";

  const P = window.JRProducts;
  if (!P) return;

  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const qtyText = n => (Math.round(num(n) * 100) / 100).toString();

  /* ---------------------------------------------------------
     STOCK CHECK  (used by the scan box and by Add Product)
     Never blocks a sale silently: it asks, and the shop owner decides.
  --------------------------------------------------------- */
  function confirmStock(productId, wantedQty, ignoreCartIndex) {
    try {
      const product = P.getById(productId);
      if (!product) return true;                       // deleted from catalog -> behave like a normal item
      const excludeSale = (typeof editingSaleId !== "undefined" && editingSaleId !== null) ? editingSaleId : null;
      const stock = P.stockOf(productId, { excludeSaleId: excludeSale });
      if (stock === null) return true;

      let inCart = 0;
      (typeof cart !== "undefined" && Array.isArray(cart) ? cart : []).forEach((item, index) => {
        if (index !== ignoreCartIndex && String(item.productId) === String(productId)) inCart += num(item.quantity);
      });

      const available = stock - inCart;
      if (num(wantedQty) <= available) return true;

      const text = available <= 0
        ? "\"" + product.name + "\" এর স্টক নেই (স্টক: " + qtyText(stock) + ")।"
        : "\"" + product.name + "\" এর স্টক আছে মাত্র " + qtyText(available) + " টি।";
      return confirm(text + "\n\n" + qtyText(wantedQty) + " টি দিলে স্টক মাইনাসে যাবে। তবুও যোগ করবেন?");
    } catch (e) {
      console.warn("JRSaleScan.confirmStock skipped", e);
      return true;
    }
  }

  /* ---------------------------------------------------------
     ADD A CATALOG PRODUCT TO THE CART
  --------------------------------------------------------- */
  function addToCart(product) {
    const index = cart.findIndex(item =>
      String(item.productId) === String(product.id) && num(item.sellingPrice) === num(product.sellingPrice));
    const newQty = index > -1 ? num(cart[index].quantity) + 1 : 1;

    if (!confirmStock(product.id, newQty, index)) return false;

    if (index > -1) {
      cart[index].quantity = newQty;
    } else {
      cart.push({
        id: Date.now() + Math.random(),
        productId: String(product.id),
        barcode: product.barcode,
        productName: product.name,
        quantity: 1,
        buyingPrice: num(product.buyingPrice),
        buyingCode: product.buyingCode || encodeBuyingPriceCode(product.buyingPrice),
        sellingPrice: num(product.sellingPrice)
      });
    }
    saveCart();
    renderCart();
    calculateTotals();
    return newQty;
  }

  /* ---------------------------------------------------------
     HANDLE ONE SCANNED / TYPED CODE
  --------------------------------------------------------- */
  let msgTimer = null;
  function say(text, kind) {
    const el = document.getElementById("scanMsg");
    if (!el) return;
    el.textContent = text;
    el.className = "scan-msg " + (kind || "");
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => { el.textContent = ""; el.className = "scan-msg"; }, 4000);
  }

  function beep(ok) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = ok ? 1100 : 300;
      gain.gain.value = 0.08;
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + (ok ? 0.08 : 0.25));
      setTimeout(() => ctx.close && ctx.close(), 400);
    } catch (e) { /* sound is optional */ }
  }

  function handleScan(raw) {
    const code = String(raw == null ? "" : raw).trim();
    if (!code) return false;
    const product = P.findByBarcode(code);
    if (!product) {
      say("এই বারকোডে কোনো পণ্য নেই: " + code, "err");
      beep(false);
      return false;
    }
    const qty = addToCart(product);
    if (!qty) return false;
    say("✓ " + product.name + " যোগ হয়েছে (পরিমাণ: " + qtyText(qty) + ")", "ok");
    beep(true);
    return true;
  }

  /* ---------------------------------------------------------
     CAMERA SCANNING (BarcodeDetector, if the phone supports it)
  --------------------------------------------------------- */
  let stream = null, camTimer = null, lastCode = "", lastAt = 0;

  function stopCamera() {
    clearInterval(camTimer); camTimer = null;
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    const overlay = document.getElementById("camOverlay");
    if (overlay) overlay.remove();
  }

  async function applyFocus(st, mode) {
    try {
      const track = st && st.getVideoTracks && st.getVideoTracks()[0];
      if (!track || !track.applyConstraints) return;
      const caps = (track.getCapabilities && track.getCapabilities()) || {};
      if (caps.focusMode && caps.focusMode.indexOf(mode) !== -1) {
        await track.applyConstraints({ advanced: [{ focusMode: mode }] });
      }
    } catch (e) { /* focus control is optional */ }
  }

  async function openCamera() {
    if (!("BarcodeDetector" in window)) {
      say("এই ফোনে ক্যামেরা স্ক্যান চালু করা যাচ্ছে না। বারকোড স্ক্যানার ব্যবহার করুন, অথবা বারকোডের নিচের কোড লিখে ✓ চাপুন।", "err");
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      say("ক্যামেরা ব্যবহারের অনুমতি/সাপোর্ট পাওয়া যায়নি।", "err");
      return;
    }
    let detector;
    try {
      let formats = ["code_128", "ean_13", "ean_8", "upc_a", "upc_e", "code_39", "qr_code"];
      if (BarcodeDetector.getSupportedFormats) {
        const supported = await BarcodeDetector.getSupportedFormats();
        formats = formats.filter(f => supported.includes(f));
      }
      if (!formats.length) throw new Error("no formats");
      detector = new BarcodeDetector({ formats });
    } catch (e) {
      say("এই ফোনে বারকোড ডিটেক্টর চালু নেই।", "err");
      return;
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      await applyFocus(stream, "continuous");
    } catch (e) {
      say("ক্যামেরা চালু করা যায়নি। ফোনের সেটিংসে অ্যাপকে ক্যামেরার অনুমতি দিন।", "err");
      return;
    }

    const overlay = document.createElement("div");
    overlay.id = "camOverlay";
    overlay.innerHTML =
      '<video id="camVideo" playsinline muted></video>' +
      '<div class="cam-frame"></div>' +
      '<p id="camMsg">বারকোডটি ক্যামেরার সামনে ধরুন। ফ্রেমের ঠিক ভেতরে না হলেও চলবে। ঝাপসা হলে একটু দূর থেকে ধরুন বা স্ক্রিনে ট্যাপ করুন।</p>' +
      '<button type="button" id="camDone">Done</button>';
    document.body.appendChild(overlay);
    const video = overlay.querySelector("#camVideo");
    video.srcObject = stream;
    try { await video.play(); } catch (e) { /* autoplay is allowed for muted video */ }
    overlay.querySelector("#camDone").addEventListener("click", stopCamera);
    video.addEventListener("click", async () => {
      await applyFocus(stream, "single-shot");
      setTimeout(() => applyFocus(stream, "continuous"), 1200);
    });

    let busy = false;
    camTimer = setInterval(async () => {
      if (busy || !video.videoWidth) return;
      busy = true;
      try {
        const found = await detector.detect(video);
        if (found && found.length) {
          const code = found[0].rawValue;
          const now = Date.now();
          if (code && (code !== lastCode || now - lastAt > 1800)) {
            lastCode = code; lastAt = now;
            const ok = handleScan(code);
            const msg = overlay.querySelector("#camMsg");
            if (msg) msg.textContent = ok ? "✓ যোগ হয়েছে: " + code : "পণ্য পাওয়া যায়নি: " + code;
          }
        }
      } catch (e) { /* a failed frame is fine, try the next one */ }
      busy = false;
    }, 150);
  }

  /* ---------------------------------------------------------
     UI
  --------------------------------------------------------- */
  function injectStyle() {
    const css = document.createElement("style");
    css.textContent =
      ".scan-row{display:flex;gap:8px;align-items:stretch}" +
      ".scan-row input{flex:1;min-width:0}" +
      ".scan-btn{flex:0 0 48px;border:0;border-radius:12px;background:#1769d2;color:#fff;display:grid;place-items:center;cursor:pointer}" +
      ".scan-btn.alt{background:#eef3fa;color:#183b66}" +
      ".scan-btn .material-icons{font-size:22px}" +
      ".scan-msg{font-size:12.5px;line-height:1.5;margin:8px 2px 0;min-height:0}" +
      ".scan-msg.ok{color:#176b48;font-weight:700}" +
      ".scan-msg.err{color:#b3261e;font-weight:700}" +
      "#camOverlay{position:fixed;inset:0;z-index:9999;background:#000;display:flex;flex-direction:column;align-items:center;justify-content:center}" +
      "#camOverlay video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}" +
      ".cam-frame{position:relative;width:92vw;max-width:520px;height:48vw;max-height:260px;min-height:140px;border:2px dashed #4ade80;border-radius:14px;pointer-events:none}" +
      "#camMsg{position:relative;color:#fff;font-size:14px;pointer-events:none;margin:18px 20px 0;text-align:center;text-shadow:0 1px 4px #000}" +
      "#camDone{position:absolute;bottom:calc(28px + env(safe-area-inset-bottom,0px));left:50%;transform:translateX(-50%);border:0;border-radius:14px;background:#fff;color:#111;font-size:15px;font-weight:800;padding:14px 38px}";
    document.head.appendChild(css);
  }

  function buildUi() {
    const nameInput = document.getElementById("productName");
    const anchor = nameInput && nameInput.closest(".form-group");
    if (!anchor || document.getElementById("scanInput")) return;

    injectStyle();
    const group = document.createElement("div");
    group.className = "form-group";
    group.innerHTML =
      '<label for="scanInput">Scan Barcode</label>' +
      '<div class="scan-row">' +
      '<input type="text" id="scanInput" placeholder="স্ক্যান করুন বা বারকোড লিখে ✓ চাপুন" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done">' +
      '<button type="button" class="scan-btn" id="scanAddBtn" aria-label="Add scanned code"><span class="material-icons">check</span></button>' +
      '<button type="button" class="scan-btn alt" id="scanCamBtn" aria-label="Scan with camera"><span class="material-icons">photo_camera</span></button>' +
      "</div>" +
      '<p class="scan-msg" id="scanMsg"></p>';
    anchor.parentNode.insertBefore(group, anchor);

    const input = group.querySelector("#scanInput");
    const submit = () => {
      const value = input.value;
      input.value = "";
      handleScan(value);
      input.focus();
    };
    input.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); submit(); }
    });
    group.querySelector("#scanAddBtn").addEventListener("click", submit);
    group.querySelector("#scanCamBtn").addEventListener("click", openCamera);
  }

  document.addEventListener("DOMContentLoaded", buildUi);
  window.addEventListener("pagehide", stopCamera);

  window.JRSaleScan = { confirmStock, handleScan, addToCart, openCamera, stopCamera };
})();
