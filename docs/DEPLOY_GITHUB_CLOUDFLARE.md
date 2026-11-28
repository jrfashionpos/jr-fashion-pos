# GitHub + Cloudflare Pages-এ ডেপ্লয়

## GitHub
1. GitHub-এ একটি নতুন **private** repository খুলুন (যেমন `jr-fashion-pos`).
2. ZIP খুলে `jr-fashion-pos` ফোল্ডারের **ভেতরের সব ফাইল** আপলোড করুন (লুকানো `.gitignore` সহ), যাতে `public/` ফোল্ডার repository-র মূলে থাকে।
3. পুরোনো ZIP/ব্যাকআপ কখনো আপলোড করবেন না (`legacy-reference/` নিজে থেকে বাদ যায়)।

## Cloudflare Pages
1. Cloudflare -> Workers & Pages -> Create -> Pages -> **Connect to Git** -> repository বেছে নিন।
2. Framework preset: **None**
3. Build command: **খালি রাখুন**
4. Build output directory: **public**
5. Environment variables: **কিছু লাগবে না** (প্রতিটি দোকান অ্যাপে নিজের Supabase URL ও Publishable key বসাবে)।
6. Save and Deploy। এরপর GitHub-এ নতুন আপলোড দিলেই নিজে থেকে ডেপ্লয় হবে।

## অনেক দোকান
- সহজ উপায়: একটি লিংক সবাই ব্যবহার করবে; প্রতিটি দোকান ব্রাউজারে নিজের URL + Key বসাবে।
- আলাদা উপায়: প্রতি দোকানের জন্য আলাদা Cloudflare প্রজেক্ট (একই GitHub repository থেকে)।
