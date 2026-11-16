const esbuild = require('esbuild');
esbuild.build({
  entryPoints: ['Js/native-printer.js'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: ['es2020'],
  outfile: 'www/Js/native-printer.bundle.js'
}).then(() => {
  console.log('Native printer bridge bundled for Capacitor WebView.');
}).catch(error => {
  console.error(error);
  process.exit(1);
});
