/*
FILE: public/js/shop-config.js
PURPOSE: OPTIONAL built-in connection for THIS shop, so every browser / phone opens the app already connected
         (no need to type the Project URL and Publishable key on each device).
HOW:     Fill in the two values below with this shop's Supabase Project URL and PUBLISHABLE key
         (Supabase -> Project Settings -> API). Leave both empty to use the Setup screen instead.
SAFE:    The Publishable (anon) key is designed to be public: it is visible in every browser anyway and can do almost
         nothing without the owner's sign-in (see Setup SQL, row-level security).
NEVER:   put a secret / service_role key here. The app refuses it and falls back to the Setup screen.
         Do not commit a real shop's values into a shared template repository; use a PRIVATE repo for each shop.
EXAMPLE:
  export const SHOP_CONFIG = { url: 'https://abcdxyz.supabase.co', key: 'sb_publishable_xxxxxxxxxxxx' };
*/
export const SHOP_CONFIG = { url: 'https://gcyxxqihahbyjjjgbzzw.supabase.co', key: 'sb_publishable_te1citdqJMzqwElWAQ6kLw_NIo5xgMc' };
