# JR FASHION POS — SAFE FINAL BUILD

This build is local-first and non-destructive. Existing Supabase data is not dropped or truncated by the project changes.

## Termux
1. `npm install`
2. `npm run android:add` (only if android/ does not exist)
3. `npm run android:build`

`android:build` now automatically runs AndroidFileSaver preparation and Capacitor sync before Gradle.

APK: `android/app/build/outputs/apk/debug/app-debug.apk`

Backup is local-first: network/Supabase problems cannot block creation of a backup. Restore does not intentionally delete existing cloud rows.
