# JR FASHION POS
Single-shop POS, inventory and accounting. UI in English, currency BDT (৳). Each shop uses its own Supabase project.

**Start here:** `docs/PROJECT_MAP.md` (what lives where) -> `ROADMAP.md` (what is done / next) -> `docs/ARCHITECTURE.md`.

```
jr-fashion-pos/
├─ README.md  ROADMAP.md  CHANGELOG.md  package.json  wrangler.toml
├─ docs/        MASTER_PLAN, PROJECT_MAP, ARCHITECTURE, DECISIONS, BACKUP_FORMAT,
│               LEGACY_MIGRATION_MAP, SETUP_NEW_SHOP, DEPLOY_GITHUB_CLOUDFLARE
├─ supabase/    setup/JR_POS_SETUP.sql (run once per shop)  +  updates/002..008 (later features)
├─ public/      <- deployed by Cloudflare Pages (output directory)
│  ├─ index.html, _headers, manifest.webmanifest
│  ├─ pages/    one HTML page per menu item (+ setup, login)
│  ├─ js/core/  boot, config, supabase client, auth, router, ui, format, barcode, print, sync
│  ├─ js/modules/  one JS file per feature
│  ├─ js/vendor/   pinned third-party libraries
│  ├─ css/      tokens, base, layout, components, print styles
│  └─ assets/   logo/fonts only (no product or category images)
├─ android/     Capacitor wrapper (Phase 10)
├─ tests/       TEST_CHECKLIST.md
├─ tools/       helper scripts
└─ legacy-reference/   old ZIP/backups (git-ignored)
```
Deploy: `docs/DEPLOY_GITHUB_CLOUDFLARE.md`. New shop: `docs/SETUP_NEW_SHOP.md`.

Online shop: the website address shows the customer shop; the Android app and `/admin` open the POS. Customers read only through the `shop_*` database functions.

Rules that never change: product photos exist only for the online shop (menu "Online Products", Supabase bucket `product-photos`), never in the repository, and there are no category images; Product Code automatic and immutable; cost code secret and owner-only; legacy codes/barcodes never regenerated; backups never contain passwords, tokens or PINs.


## Task 24 — Dashboard & Reports

Dashboard and Reports are now implemented with live Supabase data (local tests pass). For an existing project, confirm the Task 23 Expense update (`supabase/updates/009_expenses_management.sql`) has been applied, then run the updated `supabase/updates/007_reports_views.sql` to install the report views. Reports work from the underlying tables/views and provide date filters and PDF print/export. Live database verification remains part of the final launch checklist.

## Landing pages (marketing)
Admin menu **Landing Pages**: pick an online product, choose photos, write a headline and benefits, turn the page ON and copy its link (`/lp.html?s=<address>`) into a Facebook / TikTok ad. Customers order on that page (cash on delivery); the order appears in Online Orders and the list shows orders per page. Existing project: run `supabase/updates/025_landing_pages.sql` first. Details: `docs/LANDING_PAGES.md`.
