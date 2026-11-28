/*
FILE: public/js/core/native-plugin.js
PURPOSE: One safe way to reach a native Capacitor plugin from plain JS (no bundler).
         Fixes: "globalThis.Capacitor.registerPlugin is not a function".
         In the Android app the injected `window.Capacitor` does not always have registerPlugin(); the native bridge
         always exposes every plugin under `Capacitor.Plugins.<Name>`, so we try registerPlugin() first and fall back to that.
STATUS: written (Task 25)
*/
const cache = {};

export const isNative = () => {
  const c = globalThis.Capacitor;
  return !!c && typeof c.getPlatform === 'function' && c.getPlatform() === 'android';
};

export function getPlugin(name) {
  if (cache[name]) return cache[name];
  const c = globalThis.Capacitor;
  if (!c) throw new Error('This feature works only in the Android app.');
  let p = null;
  if (typeof c.registerPlugin === 'function') { try { p = c.registerPlugin(name); } catch { p = null; } }
  if (!p && c.Plugins && c.Plugins[name]) p = c.Plugins[name];
  if (!p) throw new Error('The "' + name + '" part of the Android app is missing. Install the newest APK.');
  return (cache[name] = p);
}
