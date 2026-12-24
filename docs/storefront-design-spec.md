# ZingoDelivery Storefront — Design Specification

Quick-commerce storefront design system as implemented in this codebase
(`app/`, `components/storefront/`, `components/cart/`, `app/globals.css`,
`tailwind.config.ts`). This document is the normative reference for the
customer-facing UI: tokens, layout hierarchy, component states, and
micro-interactions. Everything here is wired to live data — no
placeholder prices, ETAs, ratings, or opening hours are rendered.

Guiding principles:

1. **Product first.** The home screen is a shoppable feed, not a landing
   page: delivery area, search, category tiles, then a short
   "Popular products" preview with "See all" opening the full catalog.
   No recommendation rails, shelves, or reviews strip — shoppers asked
   for only the products, and every rail query was removed from the
   route (see §2.3).
2. **Truthful chrome.** Status badges only state facts the platform can
   prove (zones open, COD, per-zone free-delivery thresholds).
3. **Thumb-first mobile.** Primary actions (search, area, cart) live in
   sticky bars within thumb reach; every target is ≥ 44×44 px.
4. **Speed perceived and real.** Skeletons mirror final layout, fetches
   are parallelized, and interactions respond in place (no reloads).

---

## 1. Design tokens

### 1.1 Color roles

Light mode is the storefront default: near-white canvas, pure-white
product surfaces, deep-green brand accent. Dark mode (`html.dark`)
re-maps the same roles; component code never changes.

| Role | Token | Light | Dark | Usage |
| --- | --- | --- | --- | --- |
| Canvas | `--canvas` / `bg-canvas` | `#f6f9f7` | `#0b1210` | Page background |
| Surface | `--surface` / `bg-surface` | `#ffffff` | `#131d1a` | Cards, drawers, header |
| Surface alt | `--surface-2` | `#f0f6f2` | `#0f221a` | Image wells, chips, track fills |
| Border | `--line` | `#ddeae3` | `#1e372b` | Hairlines, card borders |
| Text primary | `--content` | `#092117` | `#ecfdf5` | Titles, prices |
| Text secondary | `--muted` | `#466054` | `#9eb5a9` | Body copy, labels |
| Text tertiary | `--subtle` | **`#5f7668`** | `#769183` | Captions, unit meta |
| Brand 700 | `brand-700` | `#047857` | — | Primary CTA base, active states |
| Brand 800/900 | `brand-800/900` | `#065f46/#064e3b` | — | CTA gradient end, hover |
| Ink | `ink` | `#08130e` | — | Overlays, scrim text on images |

Brand scale (500→950): `#10b981 #059669 #047857 #065f46 #064e3b #022c22`
(600→700→800→900→950). Accent semantics: emerald = available/primary,
amber = low stock / paused (`#fbbf24` badge with `#451a03` text,
`#92400e` on `#fef3c7` warnings), red = destructive hover only.
`--subtle` was darkened from `#7a8f84` to `#5f7668` so captions pass AA.

### 1.2 Contrast budget (WCAG AA, measured)

| Pair | Ratio | Verdict |
| --- | --- | --- |
| White on brand-700 (`#047857`) | 5.48:1 | ✅ AA normal text — primary CTA top stop |
| White on brand-800 (`#065f46`) | 7.68:1 | ✅ AA/AAA — CTA bottom stop, hover |
| White on brand-600 (`#059669`) | 3.77:1 | ⚠️ Large/graphical only — icons, rings |
| White on brand-500 (`#10b981`) | 2.54:1 | ❌ Never behind text (decorative dots only) |
| `--content` on white | 16.9:1 | ✅ Prices, titles |
| `--muted` on white | 6.86:1 | ✅ Body copy |
| `--subtle` `#5f7668` on white | 4.91:1 | ✅ Captions ≥ 11 px |
| Brand-700 on brand-50 (`#ecfdf5`) | 5.21:1 | ✅ Eyebrows, open-status pill |
| Amber-950 on amber-400 (low-stock badge) | 8.97:1 | ✅ |
| Dark: `--content` on canvas | 17.99:1 | ✅ |
| Dark: `--subtle` on surface | 5.05:1 | ✅ |

Rules that follow from the measurements:

- Primary buttons use a **700→800 gradient** (hover 800→900). White
  text never sits on brand-500/600.
- Active chips/tiles/badges use **solid brand-700**, not 600.
- Focus indicators are brand-600 at ≥ 0.9 alpha (3.77:1 ≥ 3:1 graphical
  minimum) with a 2 px ring + canvas offset.
- Price text is always `--content` at black weight — never muted.

### 1.3 Typography

System sans stack only (`system-ui, -apple-system, "Segoe UI", Roboto,
"Noto Sans", sans-serif`) — no webfont fetch (build-time safety and
instant first paint on low-end Android). Geometric character comes
from tight tracking + heavy weights, not a display face.

| Style class | Size / leading | Weight | Tracking | Usage |
| --- | --- | --- | --- | --- |
| `display-1` | clamp(2rem, 6vw, 4.1rem) / 1.02 | 800 | −0.045em | Marketing heroes (admin/login only now) |
| `display-2` | clamp(1.85rem, 3.6vw, 2.8rem) / 1.05 | 800 | −0.04em | Section heroes |
| `title-1` | clamp(1.4rem, 2.4vw, 1.85rem) / 1.12 | 800 | −0.03em | Catalog heading |
| `title-2` | 1.125–1.25rem | 800 | −0.03em | Card-group headings |
| Eyebrow | 11px uppercase | 700 | +0.18em | Section labels (brand-700) |
| Card title | 14px / 1.3, clamp 2 | 700 | normal | Product names |
| Price | 18px (card) | 900 | −0.02em | **Always `tabular-nums`** |
| Meta | 11px | 500–600 | normal | Unit label, counts, dates |

**Tabular-nums rule:** every BDT amount, cart count, quantity, and
progress value uses `tabular-nums` so digits never jitter while
stepping quantities or as totals update. Currency renders as `৳`
via `formatBdt` (Intl `en-US`, max 2 decimals) — never hand-typed.

### 1.4 Spacing, radii, elevation

| Token | Value | Usage |
| --- | --- | --- |
| Page gutter | 16px mobile → 24px sm → 32px lg (`container-page`, max-w 72rem) | All storefront sections |
| Section rhythm | Tiles `pt-4`, catalog heading `pt-6`; 16px sticky-bar height | Feed cadence |
| Card grid gap | 10px mobile, 14px sm+ | 2-col → 5-col grid |
| Radius — pill | 9999px | Buttons, chips, steppers, badges |
| Radius — card | 24px (`rounded-3xl`) | Product cards, shelves |
| Radius — tile/input | 16px (`rounded-2xl`) | Category tiles, fields, image wells |
| Radius — media | 12px (`rounded-xl`) | Product imagery inside cards |
| Shadow — soft | `0 1px 2px + 0 10px 30px −18px` brand-tinted | Cards at rest |
| Shadow — lift | `0 22px 48px −28px` | Drawers, sticky cart bar |
| Shadow — glow | brand ring + soft halo | Primary CTA, active tile |
| Motion | 200–300ms ease-out; sheet-in 220ms | See §4 |

### 1.5 Touch targets

- Buttons: `.btn-md` 44px, `.btn-lg` 52px, `.btn-sm` min-height 44px.
- Quantity stepper buttons: 44×44px each; chips `min-h-11` at all
  breakpoints (no 40px desktop reduction).
- Icon buttons are visually 40px but carry `.hit-area`, which expands
  the effective target to ~44px via a −2px pseudo-element.
- Sticky bars respect `env(safe-area-inset-*)` (`safe-top`/`safe-bottom`).

---

## 2. Layout hierarchy (wireframes)

### 2.1 Mobile (375–430px)

```
┌─────────────────────────────────────────┐
│ [icon] ZingoDelivery   [orders][🔔][theme][👤][cart] │  Navbar (compact mobile), 64px
├─────────────────────────────────────────┤
│ ┌─────────────────────────────────────┐ │
│ │ 📍 Deliver to          ● Open       │ │  Full-width "Deliver to" card
│ │ Select your Chittagong area       ⌄ │ │  (pale green, 78px min height)
│ └─────────────────────────────────────┘ │
│ ┌─────────────────────────────────────┐ │
│ │ 🔍 Search products and groceries…   │ │  Filled search pill (dropdown overlays)
│ └─────────────────────────────────────┘ │
├─────────────────────────────────────────┤
│ Shop by category             View all → │  4-col pastel tile grid
│ [icon][icon][icon][icon]                │  Icon + bold label (counts sr-only)
│ [icon][icon][icon][icon]                │  Tapping filters the catalog
├─────────────────────────────────────────┤
│ Popular products             See all →  │  First 6 live products
│ ┌────────┐ ┌────────┐                   │  2-column card grid
│ │ [img]❤ │ │ [img]❤ │                   │  Inset 3:2 image well,
│ │ name…  │ │        │ │                   │  2-line title, unit,
│ │ ৳95  [+]│ │ ৳85 [+]│                   │  price + square "+" button
│ └────────┘ └────────┘                   │
├─────────────────────────────────────────┤
│ ── Footer ──                            │
│ ┌─────────────────────────────────────┐ │
│ │ 🛒 Your shopping cart            →  │ │  Full-width green StickyCartBar
│ │    3 items · ৳1,240                 │ │  (thumb zone, safe-area padding)
│ └─────────────────────────────────────┘ │
└─────────────────────────────────────────┘
```

### 2.2 Desktop (1280px+)

- Navbar widens to the 72rem container; labeled nav links appear (lg).
- `HomeTopBar` becomes one row: full-width delivery card beside the
  search field (no separate status/COD badges — status lives in the card).
- Category tiles form a 4-column grid on phones that widens to 8
  columns at `lg` (no scroll).
- The product grid expands 2 → 3 (sm) → 4 (lg) → **5 columns (xl)**.
- Cart opens as a **right side drawer** (max-w-md, full height);
  on mobile the same drawer is a full-width sheet anchored right
  with `safe-bottom` padding (`CartDrawer`).

### 2.3 Flow states

- **Home (default):** top block → category tiles → "Popular products"
  preview (first 6 products) with a "See all" link to `?view=all#catalog`.
  Tapping a tile (or searching / sorting) filters the same catalog in
  place via `?category=` / `?q=`, resetting to page 1. `?view=all` shows
  the full paginated catalog with sort controls and the heading "All
  products". With no delivery zone picked yet, the Deliver-to sheet
  auto-expands on load (dismissal remembered for the session; picking a
  zone is remembered permanently).
- **Empty/error:** dashed empty-state card with a single recovery
  action (Clear filters / Go to last page); catalog-wide failures
  show an inline `role="alert"` banner, never a blank section.

---

## 3. Component states

### 3.1 Product card (`ProductCard`)

| State | Image | Title/meta | Price | Action |
| --- | --- | --- | --- | --- |
| Default | Inset 3:2 pale well, contained image, hover zoom (fine pointers), category-icon fallback | 2-line title, small unit label | ৳ black 900 | Square 44px green `[+]` |
| Low stock | Amber `Only N left` badge | unchanged | unchanged | Add (capped at stock) |
| Out of stock | Grayscale 60% + bottom “Out of stock” strip | unchanged | muted | Disabled square button |
| In cart | unchanged | unchanged | line total in drawer | Compact `[−] n [+]` stepper (wraps under price on narrow cards) |
| Cart loading | unchanged | unchanged | unchanged | Spinner pill, sr-only label |
| Favorite on/off | — | — | — | Heart fills; guests redirect to login with `?next=` return |
| Image missing/broken | `ProductImage` placeholder icon | — | — | — |

No strikethrough MRP is shown: the schema has no compare-at price, so
discounts are never fabricated. A future `mrp` column can slot into
the price row without layout change.

### 3.2 Search (`SearchBar`)

| State | Behavior |
| --- | --- |
| Idle | Filled pill input, Search icon, icon-only submit at sm+ (mobile submits via the keyboard search key) |
| Typing (≥2 chars) | 250ms debounce → browser-client query on `public_products_view` (name ilike, published) + `categories` (name ilike); PostgREST metachars sanitized |
| Suggestions open | Categories first (grid icon), then products (thumb, name, ৳); listbox/combobox ARIA, ↑/↓ + Enter, Esc closes, outside-tap closes, stale responses dropped by request id |
| Highlighted | surface-2 row fill; mouse hover and keyboard share one index |
| No matches | Dropdown closes; submit shows catalog empty state |
| Clear (✕) | Clears input **and** navigates `q=` empty (results reset) |
| Pending | Submit spinner (`aria-busy` on form) |

### 3.3 Sticky cart bar (`StickyCartBar`)

| State | Behavior |
| --- | --- |
| Empty cart | Not rendered |
| Items present | Full-width green rounded bar (thumb reach) with cart icon, “Your shopping cart”, item count + tabular ৳ subtotal, and a right arrow |
| Drawer open | Hidden (drawer owns the summary) |
| On `/cart` or `/checkout` | Hidden (page already shows totals) |
| Tap | Opens `CartDrawer` — never navigates straight to checkout |

### 3.4 Cart drawer (`CartDrawer`)

- **Empty:** icon tile, “Your cart is empty”, Start shopping CTA.
- **Lines:** 64px thumb (image fallback), 2-line name, unit · unit
  price, remove (44px effective), stepper, line total; amber
  “Only N available” when quantity hits stock cap.
- **Free-delivery progress:** when the selected area (home selector,
  localStorage) has a `free_delivery_min`, a progress bar tracks
  subtotal → threshold with “Add ৳X more…” / “Free delivery unlocked
  in {area}” (`role=progressbar`, animated width 500ms). Without a
  selected area it prompts to pick one. Checkout always recomputes
  the authoritative fee for the confirmed address.
- **Footer:** subtotal (tabular), “Delivery fee calculated at
  checkout · Cash on delivery”, Checkout (primary, closes drawer)
  + View cart (secondary).

### 3.5 Category tile & delivery-area selector

| Component | States |
| --- | --- |
| Category tile | 4-col pastel grid (8 at lg), icon + bold label · Active (brand ring, brand icon) · Counts exposed to screen readers only |
| Area selector button | Full-width pale-green card: “Deliver to”, selected zone name (or “Select your Chittagong area”), open/paused dot, chevron |
| Area sheet | Rendered via `createPortal` to `document.body` (the sticky top bar's `backdrop-blur` would otherwise trap the fixed overlay inside the bar and clip the list — the reported Android “can't scroll / shows zones 4–8” bug). Panel is a flex column capped at 85vh, `dvh` override where supported (`.sheet-max-h`), header pinned, zone list in its own `overflow-y-auto overscroll-contain touch-pan-y` region with safe-area bottom padding. Open zones selectable (radio check, min-order + free-over meta); paused zones listed, disabled at 55% opacity with “Paused” badge; Esc/overlay close, body scroll-lock, focus moves to close on open and back to the trigger on close. Desktop: centered `inset-0 m-auto h-fit` (no transforms, so the entrance animation can't break centering). Overlay z-100, above navbar/topbar/drawer |

### 3.6 Status pill (operational status)

Derived live from `zones.is_open`: any open zone → pulsing emerald dot
+ “We're open · Delivering now”; none → amber dot + “Delivery paused”.
No closing times or minute ETAs are printed — the schema stores
neither, and per-order ETAs appear only in live tracking.

---

## 4. Micro-interactions

| Interaction | Spec | Rationale |
| --- | --- | --- |
| Add → stepper morph | Button swaps to `[−] n [+]` in place (no reload); stepper buttons `active:scale-95` | Quantity edits stay on the card; tactile press feedback |
| Sheet/drawer entrance | `animate-sheet-up`: 220ms, translateY(18px)→0 + fade, cubic-bezier(0.22,1,0.36,1) | Fast, decisive; used by cart drawer, area sheet, search dropdown |
| Card hover lift | −4px translate + lift shadow, **fine pointers only** (`@media (hover:hover)`) | Desktop delight without mobile layout jitter |
| Image hover zoom | 1.04 scale over 500ms, hover-capable devices | Scannable richness, zero cost on touch |
| Live status dot | `animate-ping` halo on the solid dot | “Open now” reads alive at a glance |
| Free-delivery bar | Width transitions 500ms ease-out as items change | Progress feels earned; updates while stepping in drawer |
| Skeleton loading | Shimmer sweep mirroring card geometry (`CatalogSkeleton`) | No layout shift when products land |
| Press feedback | Buttons `active:scale-[0.98]`, icon buttons `active:scale-95` | Instant acknowledgment (<100ms perceived) |
| Favorite | Optimistic fill; failure reverts + sr-only live message; guests get login redirect with return path | No lost intent, screen-reader feedback |
| Reduced motion | `prefers-reduced-motion` disables fade-up/float/pulse animations | Vestibular safety (globals.css media block) |

Reliability cues: spinner only inside the control that is loading;
errors surface inline (`role="alert"`) next to the failing region;
optimistic actions always revert visibly on failure.

---

## 5. Data mapping (ZingoDelivery concepts → this platform)

| Concept | Implementation |
| --- | --- |
| 29 verticals | Dynamic `categories` table (icon mapped from name/slug in `lib/storefront/categoryIcons.ts`); tiles render however many exist |
| Deals / Trending / Quick picks / Buy again / Favorites / Under ৳200 shelves | **Removed from the homepage** (shoppers: “just only the products in category”). `BuyAgainRail`, `ProductRail`, `ReviewsStrip` deleted with their queries; the catalog itself still honors `?q=` / `?category=` / sort / pagination, so “under ৳200” shoppers can sort price low→high instead of a fake-deals shelf |
| Express / ETA badge | No storefront ETA promise exists; per-order ETAs live in tracking. Status pill shows open/paused only |
| Free Delivery chip | Per-zone `free_delivery_min`: selector sheet meta + drawer progress bar |
| Popular products preview | Default home shows the first 6 live products (newest) under “Popular products”; “See all” switches to `?view=all` (full sortable, paginated catalog) |
| Live cart total in header | `CartBadge` shows a count badge + tabular ৳ subtotal (total from `lg`) |

## 6. Accessibility checklist

- [x] All text pairs ≥ 4.5:1 (table §1.2); focus rings ≥ 3:1
- [x] Targets ≥ 44px (steppers, chips, buttons; icon buttons via `.hit-area`)
- [x] `aria-live` quantity/count announcements; progressbar roles; dialog roles with Esc + focus management
- [x] Images decorative (`alt=""`) inside labeled links; broken images fall back to icon placeholders
- [x] 16px form text prevents iOS focus zoom; `enterKeyHint="search"`
- [x] Reduced-motion media query disables non-essential animation
- [x] Color is never the only signal: low-stock/out-of-stock/paused all pair color with text

## 7. Implementation map

| Concern | Files |
| --- | --- |
| Tokens & primitives | `app/globals.css`, `tailwind.config.ts` |
| Sticky header/search/area | `components/storefront/HomeTopBar.tsx`, `SearchBar.tsx`, `DeliveryAreaSelector.tsx` |
| Categories | `components/storefront/CategoryGrid.tsx`, `lib/storefront/categoryIcons.ts` |
| Catalog | `components/storefront/Catalog.tsx`, `ProductCard.tsx`, `AddToCart.tsx`, `ProductImage.tsx` (rail components deleted) |
| Cart | `context/CartContext.tsx`, `components/cart/CartDrawer.tsx`, `QuantityStepper.tsx`, `components/CartBadge.tsx`, `components/storefront/StickyCartBar.tsx` |
| Home composition | `app/page.tsx` (three parallel reads: categories, zones, counts — then the catalog; no auth lookup, no rail queries) |
