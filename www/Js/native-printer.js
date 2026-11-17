/* JR POS - Bluetooth label/receipt printer bridge (MP58TPrinter native plugin).
   এই ফাইল সবসময় window.JRThermalPrinter তৈরি করে। Capacitor/plugin লোড হয়েছে কি না
   তা প্রতিটি কলের সময় দেখা হয় (আগে ফাইল লোডের মুহূর্তে দেখা হতো, তাই remote server.url
   মোডে Capacitor দেরিতে ইনজেক্ট হলে bridge তৈরিই হতো না)। */
(function () {
  "use strict";

  function cap() { return window.Capacitor || null; }
  function isNative() {
    var c = cap();
    return !!(c && typeof c.isNativePlatform === "function" && c.isNativePlatform());
  }
  function plugin() {
    var c = cap();
    if (!c) return null;
    if (c.Plugins && c.Plugins.MP58TPrinter) return c.Plugins.MP58TPrinter;
    if (typeof c.registerPlugin === "function") {
      try { return (window.__jrMP58T = window.__jrMP58T || c.registerPlugin("MP58TPrinter")); }
      catch (e) { return null; }
    }
    return null;
  }
  function need() {
    if (!isNative()) throw new Error("এই ফিচার শুধু Android APK অ্যাপে কাজ করে।");
    var p = plugin();
    if (!p) throw new Error("MP58TPrinter native plugin পাওয়া যায়নি। নতুন APK ইনস্টল করুন।");
    return p;
  }
  function toBase64(bytes) {
    var u8 = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
    var s = "";
    for (var i = 0; i < u8.length; i += 0x8000) {
      s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    }
    return btoa(s);
  }
  async function permission() {
    var r = await need().requestBluetoothPermission();
    if (r && r.granted === false) throw new Error("Bluetooth / Nearby Devices permission দেওয়া হয়নি।");
    return r || { granted: true };
  }

  window.JRThermalPrinter = {
    async list() {
      await permission();
      var r = await need().list();
      return Array.isArray(r) ? r : ((r && r.devices) || []);
    },
    permission: permission,
    async connect(address) {
      if (!address) throw new Error("Printer address পাওয়া যায়নি।");
      await permission();
      var r = await need().connect({ address: String(address) });
      if (!r || !r.connected) throw new Error("Bluetooth printer সংযোগ করা যায়নি।");
      return r;
    },
    disconnect: function () { return need().disconnect({}); },
    isConnected: function (address) {
      return need().isConnected({ address: address ? String(address) : "" });
    },
    async print(address, bytes) {
      if (!address) throw new Error("Printer নির্বাচন করুন।");
      await permission();
      var p = need();
      var st = await p.isConnected({ address: String(address) });
      if (!st || !st.connected) {
        await p.connect({ address: String(address) });
        // Fresh Bluetooth socket: many label printers drop data written
        // immediately after connect. Give the printer a moment to settle.
        await new Promise(function (res) { setTimeout(res, 900); });
      }
      var r = await p.print({ address: String(address), data: toBase64(bytes) });
      if (!r || !r.success || Number(r.bytesWritten) !== bytes.length || r.flushCompleted !== true) {
        throw new Error("প্রিন্টারে সম্পূর্ণ ডেটা পাঠানো নিশ্চিত হয়নি।");
      }
      return r;
    }
  };
})();
