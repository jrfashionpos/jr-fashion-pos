import { Capacitor, registerPlugin } from "@capacitor/core";
import { ThermalPrinter } from "@devlas/capacitor-thermal-printer";

const MP58TPrinter = registerPlugin("MP58TPrinter");
const isAndroid = () => Capacitor.getPlatform() === "android";

async function requestPermission(address) {
  if (!isAndroid()) return { granted: true };
  const target = { transport: "bluetooth" };
  if (address) target.address = String(address);
  const result = await ThermalPrinter.requestPermission(target);
  if (result?.granted === false) throw new Error("Bluetooth / Nearby Devices permission দেওয়া হয়নি।");
  return result || { granted: true };
}

window.JRThermalPrinter = {
  async list() {
    await requestPermission();
    const result = await ThermalPrinter.list({ transport: "bluetooth" });
    return Array.isArray(result) ? result : (result?.devices || []);
  },
  async permission(address) { return requestPermission(address); },
  async connect(address) {
    if (!address) throw new Error("Printer address পাওয়া যায়নি।");
    await requestPermission(address);
    const result = await MP58TPrinter.connect({ address: String(address) });
    if (!result?.connected) throw new Error("Bluetooth printer সংযোগ করা যায়নি।");
    return result;
  },
  async disconnect() { return MP58TPrinter.disconnect({}); },
  async isConnected(address) { return MP58TPrinter.isConnected({ address: address ? String(address) : "" }); },
  async print(address, bytes) {
    if (!address) throw new Error("Printer নির্বাচন করুন।");
    await requestPermission(address);
    const data = btoa(Array.from(bytes, b => String.fromCharCode(b)).join(""));
    const result = await MP58TPrinter.print({ address: String(address), data });
    if (!result?.success || Number(result.bytesWritten) !== bytes.length || result.flushCompleted !== true) {
      throw new Error("প্রিন্টারে সম্পূর্ণ ডেটা পাঠানো নিশ্চিত হয়নি।");
    }
    return result;
  }
};
