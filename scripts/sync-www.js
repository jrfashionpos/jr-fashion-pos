/* root (index.html, Pages, Css, Js, Assets) -> www ফোল্ডারে একই কপি রাখে।
   ব্যবহার: npm run sync:www   (APK বানানোর আগে চালান) */
const fs = require('fs'), path = require('path');
const root = process.cwd();
const items = ['index.html', 'Pages', 'Css', 'Js', 'Assets'];
let n = 0;
function copy(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) { fs.mkdirSync(dst, { recursive: true }); fs.readdirSync(src).forEach(f => copy(path.join(src, f), path.join(dst, f))); }
  else { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); n++; }
}
items.forEach(i => { if (fs.existsSync(path.join(root, i))) copy(path.join(root, i), path.join(root, 'www', i)); });
console.log('Synced ' + n + ' files to www/');
