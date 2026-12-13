# ZingoDelivery Homepage Audit — Findings Report

Date: 2026-12-13 · Scope: customer-facing homepage (`/`) and every
component it renders. Method: line-by-line source review of the home
composition and all child components, rendered-HTML smoke tests
against the production build, contrast-ratio computation for every
text/background pair, and width arithmetic for the 320px / 360px /
375px / 390px / 412px / 430px / tablet / desktop breakpoints.
(No real-device/browser automation is available in this environment —
see Limitations.)

Severity: **Critical** = feature broken · **High** = broken or
unusable at a whole breakpoint class · **Medium** = degraded UX or
accessibility failure · **Low** = polish.

---

## 1. Functional errors

### F-01 · High · Delivery-area modal mispositioned on ≥640px screens
- **Component:** `components/storefront/DeliveryAreaSelector.tsx:116`
- **Problem:** The dialog combines `animate-sheet-up` (fill-mode both,
  final keyframe `transform: none`) with Tailwind centering translates
  (`sm:-translate-x-1/2 sm:-translate-y-1/2`). The animation fill
  overrides the transform property, so on desktop the modal anchors
  at `left-1/2 top-1/2` **without** centering — half off-screen.
- **Reproduction:** 1280px viewport → tap “Deliver to” → modal extends
  past the right and bottom edges.
- **Expected:** Modal centered in viewport. **Actual:** offset by
  half its width/height.
- **Fix:** Center with `fixed inset-0 m-auto h-fit` instead of
  transforms, which composes correctly with the entrance animation.

### F-02 · Medium · Sticky cart bar stays visible over the on-screen keyboard
- **Component:** `components/storefront/StickyCartBar.tsx`
- **Problem:** While typing in the sticky search field on Android, the
  fixed bottom cart bar floats over the keyboard area instead of
  yielding to it.
- **Reproduction:** Mobile → tap search → type; cart bar overlaps the
  keyboard's top row.
- **Expected:** Bar hides while a text field has focus (pattern already
  used by the checkout submit bar via `visualViewport`).
- **Fix:** Hide the bar while an input/textarea/select is focused
  (`focusin`/`focusout` tracking in `StickyCartBar`).

## 2. Visual / UI errors

### F-03 · High · Tablet/desktop squeeze: top-bar badges starve the search field
- **Component:** `components/storefront/HomeTopBar.tsx`
- **Problem:** Four `shrink-0` badges (status pill, COD, free-delivery,
  BDT) plus the area selector total ≈875px before search gets its
  flex-1 share. At 768px the row overflows; at 1024–1280px the search
  input is compressed to ~85–200px.
- **Reproduction:** 768px or 1024px viewport, home page.
- **Expected:** Search keeps a usable ≥320px width at every breakpoint.
  **Actual:** Search crushed/clipped; badges overflow the container.
- **Fix:** Show badges only at `lg`, keep just status + COD there
  (free-delivery/BDT info already lives in the area sheet and cart
  drawer). Search then gets ≥380px at 1024px and ≥540px at 1280px.

### F-04 · Low · Active category count text contrast
- **Component:** `components/storefront/CategoryGrid.tsx`
- **Problem:** Inactive-state count uses `text-white/80` on brand-700
  (≈3.9:1 effective) for 10px text — below AA.
- **Fix:** Full `text-white` on the active tile (5.48:1).

### F-05 · Low · Sticky-bar eyebrow contrast
- **Component:** `components/storefront/StickyCartBar.tsx`
- **Problem:** `text-white/75` 10px uppercase on the brand gradient
  measures ≈3.6:1.
- **Fix:** `text-white/90`.

## 3. Mobile responsiveness errors

### F-06 · High · Navbar overflow at 420–639px for signed-in users
- **Component:** `components/CartBadge.tsx:24`
- **Problem:** The ৳ total pill appears at `min-[420px]`. At 420–639px
  a signed-in user sees full logo + orders + bell + cart-with-total +
  theme + profile ≈427px inside a 388px content box; the header clips.
- **Reproduction:** 430px viewport, signed-in session, cart non-empty.
- **Expected:** Header fits without clipping at every width.
  **Actual:** Rightmost controls pushed outside the container.
- **Fix:** Show the total from `sm` (640px) instead of 420px, where
  the arithmetic fits with room to spare.

### F-07 · Medium · 320px crowding in the top bar
- **Component:** `HomeTopBar.tsx` + `DeliveryAreaSelector.tsx`
- **Problem:** At 320px the selector (icon + 10rem-max name + chevron)
  plus the status pill exceed the 288px content box; the selector
  name cannot shrink below its truncate width.
- **Fix:** Name truncates at 6.5rem on small phones (10rem ≥400px,
  14rem ≥sm); status pill becomes compact/nowrap.

## 4. UX problems

### F-08 · Medium · Footer links below minimum touch target
- **Component:** `components/storefront/SiteFooter.tsx` (`linkClass`)
- **Problem:** Text links are ~28px tall (`py-1`, no min-height) —
  well under the 44px platform minimum, mis-taps likely.
- **Fix:** `inline-flex min-h-11 items-center`.

### F-09 · Medium · “View cart” text link below touch target
- **Component:** `components/storefront/AddToCart.tsx` (non-compact)
- **Problem:** The inline link beside the stepper is ~16px tall.
- **Fix:** `inline-flex min-h-11 items-center px-2`.

### F-10 · Low · In-stock state invisible below 380px (sighted users)
- **Component:** `components/storefront/ProductCard.tsx`
- **Problem:** The “In stock” indicator is `hidden` under 380px; on
  320–375px phones only low/out-of-stock badges communicate anything.
- **Fix:** Keep the visual space-saving, but always render an sr-only
  “In stock” label so the state is never silently absent.

## 5. Performance problems

None found on the homepage beyond already-fixed items: fetches are
parallelized (`app/page.tsx`), images lazy-load with fallbacks,
skeletons mirror layout (no CLS), and the search debounce drops
stale responses. Verified by code inspection + production build.

## 6. Accessibility problems

### F-11 · Medium · Favorite button and search-clear button under 44px
- **Components:** `FavoriteButton.tsx` (36px + hit-area ≈40px),
  `SearchBar.tsx` clear button (36px, no hit-area).
- **Fix:** 44×44px (`h-11 w-11`) for both. (All other icon buttons use
  `h-10 w-10` + `.hit-area` = 44px effective — verified pass.)

### F-12 · Medium · Cart-line remove button under 44px
- **Component:** `components/cart/CartDrawer.tsx` remove button (40px,
  no hit-area).
- **Fix:** `h-11 w-11`.

## 7. Technical errors

None found: no `console.*`, no `any`, no TODOs, keys present on all
mapped lists, hydration-safe patterns (effect-synced client state in
selector/search/theme), `await` discipline on params/searchParams.
Server HTML smoke tests (home, filtered, out-of-range page, 404)
return 200/404 as expected with no server errors logged.

## Verified passes (no issue)

- No horizontal scroll: `overflow-x: clip` on body plus all rails use
  negative-margin snap containers inside `container-page`.
- Images: square `object-cover` wells everywhere; broken/missing
  blobs fall back via `ProductImage`.
- Typography: tabular-nums on all prices/counts; 16px inputs (no iOS zoom).
- Links: every homepage href resolves (`/`, `/products/[slug]`,
  `/cart`, `/checkout`, `/orders`, `/profile`, `/login`, `/support`,
  `?category=`, `?q=`, sort/page params).
- Empty/loading/error states exist for catalog, shelves, drawer,
  reviews (RLS-gated, hidden when empty), and area sheet.

## Resolution status (2026-12-13, commit after this report)

| ID | Status | Verification |
| --- | --- | --- |
| F-01 | ✅ Fixed — modal centered via `inset-0 m-auto h-fit` | classes present in production bundle; desktop markup review |
| F-02 | ✅ Fixed — bar hides while any field is focused | code review + build; focusin/focusout unit logic |
| F-03 | ✅ Fixed — badges `lg` only, status + COD only | rendered HTML: old badge copy absent, `lg:flex` present |
| F-04 | ✅ Fixed — active count `text-white` | build |
| F-05 | ✅ Fixed — eyebrow `text-white/90` | build |
| F-06 | ✅ Fixed — cart total from `sm` (640px) | width arithmetic re-checked at 430/640px |
| F-07 | ✅ Fixed — 6.5rem name cap <400px, compact pill | rendered HTML contains new classes |
| F-08 | ✅ Fixed — footer links `min-h-11` | rendered HTML |
| F-09 | ✅ Fixed — View cart link `min-h-11` | build |
| F-10 | ✅ Fixed — sr-only “In stock” always rendered | present in rendered HTML payload |
| F-11 | ✅ Fixed — favorite + search-clear 44×44px | build |
| F-12 | ✅ Fixed — drawer remove 44×44px | build |

Re-verification after fixes: `npx tsc --noEmit` exit 0 ·
`npm run build` exit 0 · production server smoke: home 200,
filtered home 200, unknown path 404, no server errors in log.
No automated test suite exists in this repo (no test script);
there is no lint script either — tsc + build are the gates.

## Follow-up (2026-12-13, user-reported Android issues)

| ID | Sev | Finding | Fix |
| --- | --- | --- | --- |
| F-13 | **Critical** | Delivery-area sheet not fully loading/scrollable on Android; only zones ~4–8 visible. Root cause: the sheet was rendered inside `HomeTopBar`, whose `backdrop-blur-xl` makes it the containing block for `position:fixed` descendants, trapping the overlay in the ~100px sticky bar. `max-h-[82dvh]` also invalidates entirely on WebViews without `dvh`, leaving an unbounded bottom-anchored panel. | Sheet rendered with `createPortal` to `document.body` at z-100; panel is a flex column (`85vh` first, `85dvh` via `@supports` — `.sheet-max-h` in `globals.css`) with a pinned header and a dedicated `overflow-y-auto overscroll-contain touch-pan-y` list region + safe-area padding; 44px close button; focus returns to the trigger on close. Same vh→dvh fallback applied to the search suggestions list (`.dropdown-max-h`). |
| F-14 | **High** (UX) | Homepage cluttered with recommendation rails (Buy again, Trending/Popular right now, Favorites, Surprise-me/Quick picks, per-category rows, Under ৳200) and a reviews strip. Shoppers: “don't need those… just only the products in category.” | Removed all rails + reviews from `app/page.tsx` and deleted `BuyAgainRail.tsx` / `ProductRail.tsx` / `ReviewsStrip.tsx`. Their fetches (best sellers, essentials, shuffle pool, category rows, buy-again/favorites, reviews, and the homepage `auth.getUser()`) are gone — home is now three parallel reads (categories, zones, counts) plus the catalog. Catalog still handles favorites itself. |
| F-15 | Medium | Pixel-fit at 320px: (a) top-bar status pill “We're open” + selector still ~298px in a 288px content box; (b) 2-col product card inner width 113px vs 112px stepper — 1px slack, touching borders; (c) sort pills icon-only on mobile were ~37px wide. | (a) Pill shortens to “Open”/“Paused” below 400px. (b) Card body padding `p-3` → `p-2.5` on phones (132px stepper clearance at 320px). (c) Sort pills `min-w-11 justify-center`. |

Re-verification: `npx tsc --noEmit` exit 0 · `npm run build` exit 0 ·
production smoke (home 200 with tiles+grid and **no** rail headings,
filtered home 200, unknown path 404, clean server log) · portal /
`.sheet-max-h` / short-pill classes confirmed in the client bundle.
Still needs one physical-Android scroll check of the area sheet —
structural fix verified, device not available here.

## Follow-up 2 (2026-12-13, user requests)

| ID | Sev | Finding | Fix |
| --- | --- | --- | --- |
| F-16 | Medium (UX) | “Deliver to” required a tap before shoppers could pick a zone, though the cart's free-delivery progress depends on that choice. | Sheet **auto-expands on homepage load** when no valid zone is stored (`DeliveryAreaSelector`): choosing persists to localStorage and never auto-opens again; closing without picking sets a sessionStorage dismissal flag so it won't re-open during that session, but a new session asks again. Trigger gained `aria-expanded`/`aria-controls`; focus lands on the sheet's close button on auto-open and returns to the trigger on close. |
| F-17 | Medium (UX) | “All products” was redundant chrome: a synthetic tile above the categories, the default catalog heading, and a footer link to `/`. | Removed all three: category strip now lists only real DB categories (per-category counts unchanged; the total-count query dropped from `page.tsx`), default catalog heading is “Products” (category name when a tile is active; each product card shows its category eyebrow), footer “Shop” links start at “Your cart”. Home (logo) still resets filters. |

## Follow-up 3 (2026-12-13, reference-matching category/product sizing)

| ID | Sev | Finding | Fix |
| --- | --- | --- | --- |
| F-18 | Medium (Visual) | Category strip was a horizontal snap-scroll of 104px icon tiles (icon ≈38% of tile, one-line truncated labels, uneven heights) — not the reference's 3-column square-card grid. `categories` has no image column, so tiles had no photos at all. | `CategoryGrid` rebuilt as a 3-col mobile grid (4 md / 6 lg), gap 12–16px in the 16px page gutter, cards `aspect-[1/1.08]` with 20px radius. Each tile shows the category's newest product photo — fetched in one pooled newest-first query (≤1000 imaged rows) alongside the existing counts in `fetchCategoryMeta` — centered `object-contain` at ≤78% width so aspect ratios survive and source sizes normalize; categories without an imaged product fall back to the name-mapped icon in a filled square tile. Labels are a fixed two-line block (`line-clamp-2` + min-height) so one- and two-line names keep rows level; exact counts moved to the link `aria-label` to keep the clean reference layout. Active state: brand-50 fill + 2px ring (photo tiles can't carry the old solid-green active fill cleanly). Product grids normalized to the same 12px mobile gap (catalog + skeleton + related-products already 12/16px); product imagery stays shared `ProductCard` (square `object-cover` well) across home/search/related. Verification caught a stale local Tailwind/PostCSS cache: the first incremental build omitted the new arbitrary utilities (`aspect-[1/1.08]`, `max-w-[78%]`, `min-h-[1.75rem]`, `rounded-[20px]`) from CSS while HTML referenced them; after `rm -rf .next` a clean build generates all of them (grep-verified) — always clean-build when adding arbitrary classes locally. |

## Limitations

- No real-device or automated-browser access in this environment:
  breakpoint conclusions come from measured CSS arithmetic and
  rendered-HTML inspection, not screenshots. A final pass on a
  physical Android device at 320px/360px is recommended.
- Lighthouse/performance budgets could not be run (no browser);
  production build output was inspected instead (home route 186kB
  first load).
