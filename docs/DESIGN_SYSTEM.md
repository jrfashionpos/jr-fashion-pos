# DESIGN SYSTEM
- Mobile-first. Touch targets >= 44px. Form text 16px (no iOS zoom). Respects phone notches (safe-area).
- Light and dark mode automatic (tokens.css); force with `<html data-theme="light|dark">`.
- Change colors/spacing ONLY in `public/css/tokens.css`.
- Phone: sidebar is a drawer (`.sidebar.open` + `.backdrop.open`), closes after choosing a page. Desktop (>=900px): fixed sidebar.
- Lists: `.table` inside `.table-wrap` on desktop (`.only-desktop`), `.list-card` items on phone (`.only-phone`). Product Edit/View/Print stay as buttons.
- Empty screens use `.empty` with an honest message (never fake data).
- Destructive actions use `.btn-danger` inside a `.modal` confirmation.
- No images anywhere for products or categories. Icons are text/Unicode only.
- See it live: open `public/pages/_styleguide.html` in a browser.
