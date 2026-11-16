/* JR POS - native Bluetooth printer bridge (plain script, no build step).
   Works inside the Android APK (also when the pages are loaded from GitHub Pages).
   In a normal browser it does nothing, so window.JRThermalPrinter stays undefined. */
(function () {
  "use strict";
  var cap = window.Capacitor;
  if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) return;

  var P = cap.registerPlugin("MP58TPrinter");

  function toBase64(bytes) {
    var u8 = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
    var s = "";
    for (var i = 0; i < u8.length; i += 0x8000) {
      s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    }
    return btoa(s);
  }

  async function permission() {
    var r = await P.requestBluetoothPermission();
    if (r && r.granted === false) throw new Error("Bluetooth / Nearby Devices permission দেওয়া হয়নি।");
    return r || { granted: true };
  }

  window.JRThermalPrinter = {
    async list() {
      await permission();
      var r = await P.list();
      return Array.isArray(r) ? r : ((r && r.devices) || []);
    },
    permission: permission,
    async connect(address) {
      if (!address) throw new Error("Printer address পাওয়া যায়নি।");
      await permission();
      var r = await P.connect({ address: String(address) });
      if (!r || !r.connected) throw new Error("Bluetooth printer সংযোগ করা যায়নি।");
      return r;
    },
    disconnect: function () { return P.disconnect({}); },
    isConnected: function (address) { return P.isConnected({ address: address ? String(address) : "" }); },
    async print(address, bytes) {
      if (!address) throw new Error("Printer নির্বাচন করুন।");
      await permission();
      var r = await P.print({ address: String(address), data: toBase64(bytes) });
      if (!r || !r.success || Number(r.bytesWritten) !== bytes.length || r.flushCompleted !== true) {
        throw new Error("প্রিন্টারে সম্পূর্ণ ডেটা পাঠানো নিশ্চিত হয়নি।");
      }
      return r;
    }
  };
})();
