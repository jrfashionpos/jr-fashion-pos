/* JR POS - Printer Settings
   Bluetooth Classic (SPP) label printer: search paired devices, connect,
   disconnect and print a 38x25 mm TSPL test label.
   Requires Js/native-printer.js (window.JRThermalPrinter) inside the Android APK. */
(function () {
  "use strict";

  var KEY = "jr_selected_printer_v1";
  var $ = function (id) { return document.getElementById(id); };

  var statusEl = $("status");
  var msgEl = $("msg");
  var devicesEl = $("devices");
  var btnSearch = $("search");
  var btnConnect = $("connect");
  var btnDisconnect = $("disconnect");
  var btnTest = $("test");

  var devices = [];
  var selected = loadSelected();
  var connected = false;
  var busy = false;

  /* ---------- helpers ---------- */
  function loadSelected() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || "null");
      return v && v.address ? v : null;
    } catch (e) { return null; }
  }

  function saveSelected(d) {
    selected = { name: d.name, address: d.address };
    try { localStorage.setItem(KEY, JSON.stringify(selected)); } catch (e) {}
  }

  function isNative() {
    return !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
  }

  function bridge() { return window.JRThermalPrinter || null; }

  function errText(e) {
    if (!e) return "অজানা সমস্যা হয়েছে।";
    var detail = (e.data && e.data.message) || e.message || String(e);
    if (e.code === "permission_denied") {
      return "Bluetooth permission দেওয়া নেই। Android Settings > Apps > JR Fashion POS > Permissions > Nearby devices চালু করুন। (" + detail + ")";
    }
    return detail;
  }

  function setStatus(text, ok) {
    statusEl.textContent = text;
    statusEl.className = "status " + (ok ? "ok" : "bad");
  }

  function setMsg(text, isErr) {
    msgEl.textContent = text || "";
    msgEl.className = "muted msg" + (isErr ? " err" : "");
  }

  function refreshButtons() {
    btnSearch.disabled = busy;
    btnConnect.disabled = busy || !selected;
    btnDisconnect.disabled = busy || !connected;
    btnTest.disabled = busy || !selected;
  }

  function setBusy(flag) { busy = flag; refreshButtons(); }

  function updateConnected(flag) {
    connected = !!flag;
    if (connected && selected) setStatus("Connected: " + selected.name, true);
    else if (selected) setStatus("Disconnected (" + selected.name + ")", false);
    else setStatus("Disconnected", false);
    refreshButtons();
  }

  function guard() {
    if (!isNative()) {
      setMsg("এই ফিচার শুধু Android APK অ্যাপে কাজ করে, ব্রাউজারে নয়।", true);
      return false;
    }
    if (!bridge()) {
      setMsg("Printer bridge লোড হয়নি। অ্যাপ বন্ধ করে আবার খুলুন, তারপরও না হলে নতুন APK ইনস্টল করুন।", true);
      return false;
    }
    return true;
  }

  function norm(d) {
    return {
      name: d.name || d.deviceName || d.label || "Unknown printer",
      address: String(d.address || d.macAddress || d.mac || d.id || "")
    };
  }

  /* ---------- device list ---------- */
  function renderDevices() {
    devicesEl.textContent = "";
    if (!devices.length) {
      var p = document.createElement("p");
      p.className = "muted";
      p.textContent = "প্রথমে Android Bluetooth Settings থেকে প্রিন্টার Pair করুন, তারপর Search চাপুন।";
      devicesEl.appendChild(p);
      return;
    }
    devices.forEach(function (d) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "device" + (selected && selected.address === d.address ? " sel" : "");
      var n = document.createElement("strong");
      n.textContent = d.name;
      var a = document.createElement("span");
      a.textContent = d.address;
      b.appendChild(n);
      b.appendChild(a);
      b.addEventListener("click", function () {
        if (busy) return;
        if (selected && selected.address !== d.address) connected = false;
        saveSelected(d);
        renderDevices();
        updateConnected(connected);
        setMsg("\"" + d.name + "\" বাছা হয়েছে। Connect চাপুন।");
      });
      devicesEl.appendChild(b);
    });
  }

  /* ---------- actions ---------- */
  async function search() {
    if (!guard()) return;
    setBusy(true);
    setMsg("Paired প্রিন্টার খোঁজা হচ্ছে...");
    try {
      var list = await bridge().list();
      devices = (list || []).map(norm).filter(function (d) { return d.address; });
      renderDevices();
      if (!devices.length) {
        setMsg("কোনো Paired প্রিন্টার পাওয়া যায়নি। Android Bluetooth Settings থেকে প্রিন্টার Pair করে আবার চেষ্টা করুন।", true);
      } else {
        setMsg(devices.length + "টি প্রিন্টার পাওয়া গেছে। একটি বেছে Connect চাপুন।");
      }
    } catch (e) {
      setMsg(errText(e), true);
    } finally {
      setBusy(false);
    }
  }

  async function connect() {
    if (!selected) { setMsg("আগে একটি প্রিন্টার বেছে নিন।", true); return; }
    if (!guard()) return;
    setBusy(true);
    setMsg("Connect হচ্ছে... প্রিন্টার চালু আছে কি না দেখে নিন।");
    try {
      await bridge().connect(selected.address);
      saveSelected(selected);
      updateConnected(true);
      setMsg("সংযোগ সফল। এখন Print Test Label চাপুন।");
    } catch (e) {
      updateConnected(false);
      setMsg(errText(e), true);
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!guard()) return;
    setBusy(true);
    try {
      await bridge().disconnect();
      updateConnected(false);
      setMsg("Disconnect করা হয়েছে।");
    } catch (e) {
      setMsg(errText(e), true);
    } finally {
      setBusy(false);
    }
  }

  function ascii(v, max) {
    return String(v == null ? "" : v).replace(/[^\x20-\x7E]/g, "?").replace(/["\\]/g, "").trim().slice(0, max);
  }

  function testLabelBytes() {
    var shop = ascii(localStorage.getItem("jrShopName") || "JR FASHION", 30);
    var title = "TEST PRINT";
    var code = "1001";
    var center = function (v) { return Math.max(4, Math.floor((304 - v.length * 12) / 2)); };
    var modules = 11 + Math.ceil(code.length / 2) * 11 + 24;
    var moduleDots = Math.max(1, Math.min(3, Math.floor(288 / modules)));
    var barcodeX = Math.max(8, Math.floor((304 - Math.min(288, modules * moduleDots)) / 2));
    var lines = [
      "SIZE 38 mm,25 mm", "GAP 2 mm,0 mm", "DIRECTION 1", "REFERENCE 0,0", "CLS",
      'TEXT ' + center(shop) + ',8,"0",0,1,1,"' + shop + '"',
      'TEXT ' + center(title) + ',34,"0",0,1,1,"' + title + '"',
      'BARCODE ' + barcodeX + ',62,"128",42,0,0,' + moduleDots + ',' + moduleDots + ',"' + code + '"',
      'TEXT ' + center(code) + ',111,"0",0,1,1,"' + code + '"',
      "PRINT 1,1"
    ];
    return new TextEncoder().encode(lines.join("\r\n") + "\r\n");
  }

  async function testPrint() {
    if (!selected) { setMsg("আগে একটি প্রিন্টার বেছে নিন।", true); return; }
    if (!guard()) return;
    setBusy(true);
    setMsg("Test label পাঠানো হচ্ছে...");
    try {
      var bytes = testLabelBytes();
      var r = await bridge().print(selected.address, bytes);
      updateConnected(true);
      setMsg("Test label পাঠানো হয়েছে (" + r.bytesWritten + " bytes)। প্রিন্ট না হলে প্রিন্টারের লেবেল সাইজ/গ্যাপ ঠিক আছে কি না দেখুন।");
    } catch (e) {
      updateConnected(false);
      setMsg("Print ব্যর্থ: " + errText(e), true);
    } finally {
      setBusy(false);
    }
  }

  async function checkConnection() {
    if (!selected || !isNative() || !bridge()) return;
    try {
      var r = await bridge().isConnected(selected.address);
      updateConnected(!!(r && r.connected));
    } catch (e) {
      updateConnected(false);
    }
  }

  /* ---------- init ---------- */
  btnSearch.addEventListener("click", search);
  btnConnect.addEventListener("click", connect);
  btnDisconnect.addEventListener("click", disconnect);
  btnTest.addEventListener("click", testPrint);

  if (selected) devices = [selected];
  renderDevices();
  updateConnected(false);
  if (!isNative()) setMsg("এই পেজ ব্রাউজারে দেখা যাচ্ছে। Bluetooth প্রিন্টার শুধু Android APK অ্যাপে কাজ করবে।", true);
  checkConnection();
})();
