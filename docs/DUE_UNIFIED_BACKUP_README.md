JR POS — Unified Due + Backup Restore Fix

Canonical Current Due:
Opening Due + Due Sales - Due Collections

The same canonical ledger is used by:
- Dashboard Current Due
- Customer List Current Due
- Due List Total Due
- Report Current Due
- Customer detail due values

Backup:
- Canonical customer due fields are synchronized before backup.
- After restore, stale currentDue/totalDue cache values are recalculated from customers + sales + due collections.
- Backup still preserves all LocalStorage keys/data.

Web assets:
- www/ contains index.html plus Css/, Js/, Assets/, Pages/ so Capacitor sync can copy the complete app.
