# vendor
Put third-party libraries here (pinned versions): supabase-js, a Code128 barcode library.
Write the name, version and licence of each below.

## zxing-library.min.js
- @zxing/library 0.21.3 (UMD build, global `ZXing`), licence: MIT / Apache-2.0 (see https://github.com/zxing-js/library).
- Used by `js/core/scanner.js` to read Code 128 / EAN / UPC / QR barcodes from the camera. Loaded only when the Scan button is pressed.
