# ZingoDelivery Full-Website Audit — User's-Point-of-View Findings Report

Date: 2026-12-13 · HEAD audited: `c7c1ca6` (main) · Scope: every
customer-facing route — `/`, `/products/[slug]`, `/cart`, `/checkout`,
`/orders` + `/orders/[id]`, `/profile` + `/profile/addresses`,
`/notifications`, `/support` + `/support/[id]`, `/login`, `/register`,
404/error/loading pages, navbar/footer, PWA shell. Method: line-by-line
source review of the pages above and their forms/components, grep
sweeps for touch targets / contact affordances / auth flows, and
production-build route smoke tests (`/` `/login` `/register` `/cart`
200; `/checkout` `/orders` `/profile` 307 → login with `?next=`;
`/support` `/notifications` anomalous — see W-03; unknown route 404;
zero server errors in log). Admin (`/admin`) and rider (`/rider`)
panels were **not** audited from their users' point of view — they
appear only where the shared shell (navbar, service worker, auth
redirects) touches customers. (No real-device/browser automation is
available in this environment — visual verdicts rest on source,
rendered HTML, and width arithmetic; GPS/Leaflet pin-drag feel still
needs a physical Android check.)

Priority: **P0** = user blocked, locked out, or money surprise at the
door · **P1** = core journey degraded or feature undiscoverable ·
**P2** = friction, inconsistency, or silent data loss at scale ·
**P3** = polish.

| ID | Pri | Finding (short) |
|---|---|---|
| W-01 | P0 | No forgot/reset-password flow; locked-out users have no recovery or public contact path |
| W-02 | P0 | Checkout payable shown is a floor (`৳X+` straight-line estimate); exact amount never shown before placing; desktop button drops the `+` |
| W-03 | P1 | `/support` & `/notifications` bypass middleware auth guard; guests lose their destination after login |
| W-04 | P1 | Pin-required checkout: disabled submit explained only by a 10px hint on mobile |
| W-05 | P1 | Support undiscoverable: no link in navbar or footer; no public phone/email anywhere |
| W-06 | P1 | Orders list: second active order labelled “Past orders”; history silently capped at 50 |
| W-07 | P1 | Favorites are a dead end — heart saves, but no favorites page or link exists |
| W-08 | P2 | Cancel only while `pending`; confirmed orders funnel to a ticket queue |
| W-09 | P2 | Cart is device-local with add-time price snapshots; changes surface only at checkout submit |
| W-10 | P2 | Delivery fee invisible until checkout (“Calculated at checkout”); cart page lacks the drawer's free-delivery progress |
| W-11 | P2 | Sub-44px targets remain across cart page, addresses, password eye, notification links, breadcrumbs |
| W-12 | P2 | Profile cannot change password or email (email read-only) |
| W-13 | P2 | Raw Supabase auth errors shown verbatim; 6-char password minimum |
| W-14 | P2 | Product page: related rail includes out-of-stock items; no guest-visible social proof |
| W-15 | P2 | Search is exact `ilike` only — typos/transliteration hit a dead end |
| W-16 | P2 | Silent list caps everywhere (orders 50, notifications 50, tickets 30, ticket order-picker 20) |
| W-17 | P3 | English-only UI for a Bangla-first market |
| W-18 | P3 | `images.unoptimized` — full-size originals, no responsive variants (sampled ≈83KB WebP, acceptable today) |
| W-19 | P3 | No robots.txt/sitemap; product pages lack per-product OG metadata |
| W-20 | P3 | `tabular-nums` missing on cart/orders/product/checkout prices (digits jitter) |
| W-21 | P3 | Service worker push default lands on `/rider` if a payload omits `url` |

---

## 1. Account access & trust (fix first)

### W-01 · P0 · No password recovery — a forgotten password is unrecoverable
- **Where:** `components/auth/LoginForm.tsx` (whole file — no
  “Forgot password?” link exists), `app/login/page.tsx:30-40` (footer
  offers only “Create an account”), grep for
  `resetPassword|forgot|updateUser.*password` across `app/`
  `components/` `lib/` returns **nothing**. `/support` itself calls
  `requireUser()` (`app/support/page.tsx:21`) and redirects guests to
  `/login` (`lib/auth/require-user.ts`), so a locked-out user cannot
  even file a ticket. No customer-facing `tel:`/`mailto:` exists in
  navbar, footer, profile, or support pages (grep empty outside
  admin/rider).
- **Reproduction:** Log out → go to `/login` → mistype/forget the
  password → look for any “forgot” path → none. Try `/support` →
  bounced to login.
- **Expected:** “Forgot password?” → email reset link → set new
  password → logged back in with orders/addresses intact.
  **Actual:** Account, order history, and saved addresses are
  permanently stranded; Zingo cannot be contacted.
- **Fix:** Add `/forgot-password` (Supabase `resetPasswordForEmail`
  with redirect to an `/update-password` page calling
  `auth.updateUser`), a “Forgot password?” link under the login
  button, a public support phone/email on footer + support page
  (**owner must supply the real number — do not invent one**), and
  the W-03 middleware fix so `/support` stops bouncing guests.

### W-02 · P0 · The amount due is never exact before “Place order” — and the copy denies it
- **Where:** `components/checkout/CheckoutForm.tsx:171-188` — client
  fee uses **straight-line Haversine** (`straightKm`) × per-km rate;
  summary renders `৳X+` at `:404-412` and `:829-837`; the desktop
  submit label at `:868` renders `` `— ${formatBdt(totalFrom)}` ``
  **without** the `+`; the fine print at `:843-847` says *“the final
  fee is confirmed before the order is accepted”*. The server instead
  prices **driving** distance (OSRM, Haversine×1.35 fallback per
  AGENTS.md §3), which is ≥ straight-line, so the payable is
  systematically higher than the displayed floor. Product page trust
  point “No hidden fees” (`app/products/[slug]/page.tsx:72`)
  compounds the contradiction.
- **Reproduction:** Checkout with any pinned point → note the `+`
  total on mobile / exact-looking total on the desktop button →
  place order → open the order: `total_payable` is higher than what
  was shown, with no confirmation screen in between.
- **Expected:** The exact (or tightly-bounded) cash-to-collect is on
  screen before committing. **Actual:** A floor estimate, presented
  inconsistently (`+` on mobile/summary, dropped on desktop button),
  plus copy claiming confirmation that never happens.
- **Fix (presentation-only, COD logic untouched):** price the
  estimate with driving distance client-side (same OSRM route the
  server uses), or add a read-only fee-quote server action; put the
  `+`/exact figure consistently on both submit buttons; rewrite the
  fine print to describe what actually happens (fee fixed at order
  placement, shown on the order page). Strongest option: a confirm
  step showing the server-quoted payable before `place_cod_order`.

### W-13 · P2 · Raw Supabase errors + 6-character passwords
- **Where:** `components/auth/LoginForm.tsx:44` and
  `components/auth/RegisterForm.tsx:75` render
  `signInError.message`/`signUpError.message` verbatim (e.g.
  “Invalid login credentials”); register minimum is 6 chars
  (`RegisterForm.tsx:54-56,220-221`); the “email exists” recovery
  copy advises *“try registering again with the same email”*
  (`:118-121`), which loops back to the same dead end.
- **Expected:** Plain-language, next-step errors (“Email or password
  is incorrect. Try again, or reset your password.”) and a sane
  minimum (8+). **Actual:** Developer-facing strings; weak passwords
  encouraged by the placeholder.
- **Fix:** Map known auth error codes to friendly copy; link the
  reset flow (W-01) from the failure state; raise minimum to 8 with
  a strength hint (**needs owner/Supabase-config approval** — the
  hosted project minimum must match).

## 2. Routing, discoverability & account pages

### W-03 · P1 · Support/notifications skip the auth guard — destination lost after login
- **Where:** `middleware.ts:7` —
  `AUTHENTICATED_PREFIXES = ["/checkout", "/orders", "/profile"]`
  (support + notifications missing); `lib/auth/require-user.ts`
  redirects to bare `/login` with no `?next=`. Smoke evidence:
  `/checkout` → `307 /login?next=%2Fcheckout`, but `/support` →
  `200` HTML that then meta-refreshes to login (server component
  redirect), and after signing in the user lands on their role home,
  not back on the ticket they wanted.
- **Expected:** One consistent guard: instant 307 to
  `/login?next=/support…`, return to the original page after login.
- **Fix:** Add `/support` + `/notifications` to
  `AUTHENTICATED_PREFIXES` (the existing `?next=` machinery handles
  the rest); keep `requireUser` as defense-in-depth.

### W-05 · P1 · “Get help” is hidden — no navbar/footer link, no phone, no email
- **Where:** grep `support` in `components/Navbar.tsx` and
  `components/storefront/SiteFooter.tsx` → **no matches**. The only
  entries are the profile card (`app/profile/page.tsx:136-150`), the
  order-detail card (`app/orders/[id]/page.tsx:586-601`), and the
  404 “Get help” link. Navbar exposes only Shop + My orders
  (`Navbar.tsx:96-97`); footer Shop column has Cart + My orders only
  (`SiteFooter.tsx:29-40`).
- **Reproduction:** You're a guest (or logged in, on the home page)
  with a wrong item — find “support”. Navbar: no. Footer: no.
  Profile (logged-in only): yes.
- **Expected:** Help reachable in one tap from every screen.
  **Actual:** A first-time shopper with a delivery problem must hunt
  through Profile or an order page.
- **Fix:** Footer “Support” link (footer links already use
  `min-h-11`); consider a navbar help icon. Add the business
  phone/email from W-01 as a `tel:` row — **owner-supplied**.

### W-07 · P1 · Favorites save into a void
- **Where:** Heart buttons on cards (`ProductCard.tsx:60`) and the
  product page (`app/products/[slug]/page.tsx:230-233`) persist to
  `product_favorites`, but grep for `href.*favorite` finds **no
  link anywhere**, there is no `/favorites` route (`app/` listing),
  and the profile grid (`app/profile/page.tsx:87-165`) offers only
  orders/addresses/notifications/support.
- **Reproduction:** Heart five products → try to find them again →
  must re-browse/search the catalog.
- **Expected:** A “Saved items” page. **Actual:** Writes with no read
  path.
- **Fix:** Small `/favorites` page reusing `Catalog`/`ProductCard`
  with `isFavorite` flags (pattern already in `Catalog.tsx:121-128`),
  linked from the profile grid (and navbar heart slot if desired).

### W-06 · P1 · Orders list mislabels active orders and silently truncates history
- **Where:** `app/orders/page.tsx:52` `.limit(50)` with no
  “showing latest 50” note; `:86-95` features only the *first* active
  order (`activeOrders[0]`) and puts **everything else** — including
  a second live delivery — under the “Past orders” heading
  (`:194-206`).
- **Reproduction:** Place two orders → both in transit → open
  `/orders`: one is featured, the other sits under “Past orders”
  despite not having arrived.
- **Expected:** All active orders grouped as active; history clearly
  labelled; truncation disclosed. **Actual:** Live order filed as
  “past”; order #51+ vanishes without a word.
- **Fix:** Group Active (all non-terminal) / Completed / Cancelled;
  add pagination or at minimum a “Showing your latest 50 orders”
  caption (full pattern in W-16).

### W-12 · P2 · Profile can't change password or email
- **Where:** `components/profile/ProfileForm.tsx:61-71` — email is
  `readOnly` with a hint; grep `password` in the profile form/page →
  nothing. A typo'd registration email can never be corrected
  in-app (and combined with W-01, the account is bricked).
- **Fix:** “Change password” section (`auth.updateUser`) and either
  a real email-change flow (Supabase confirmation emails) or honest
  copy: “Email can't be changed here — contact support.”

## 3. Shopping journey

### W-04 · P1 · Checkout works only after a map pin — explained in 10px amber underline
- **Where:** Submit is `disabled={emptyOrder || locating || !point}`
  on both bars (`CheckoutForm.tsx:863`, `:1054`). Desktop sidebar
  gets a proper amber hint button (`:849-858`); the **mobile** sticky
  bar explains the block with a 10px underlined amber text button
  (`:1037-1045`). Credit where due: the map picker itself has a
  proper 44px GPS button (`ChittagongMapPicker.tsx:623-627`) and
  honest accuracy/out-of-area copy (`:460-491`) — the friction is
  *discovering* that step from a disabled button.
- **Expected:** The reason for a disabled submit is unmissable and
  announced (`aria-live`/`aria-describedby`), with one tap landing
  on the map. **Actual:** On a small phone the only explanation is
  tiny, low-contrast, and easy to read as decoration.
- **Fix:** Raise the mobile hint to ≥12px/`min-h-11` with icon
  (match the desktop amber button), wire `aria-describedby` from the
  submit button, and auto-reveal/scroll the map section on tap
  (pattern exists via `revealMap`).

### W-09 · P2 · Cart lives on one device, prices frozen at add-time
- **Where:** `context/CartContext.tsx:134-151` — localStorage only
  (cart page admits “Your cart is saved on this device”,
  `app/cart/page.tsx:234`); line price is the add-time snapshot
  (`CartContext.tsx:19,106,237`). Server revalidates at order time
  with friendly errors (`app/checkout/actions.ts:78-91`) — but the
  shopper learns about a price/stock change *after* filling the
  checkout form.
- **Expected:** Cart reflects current prices/stock when reopened,
  with a “1 price updated” notice; cart follows the account across
  devices. **Actual:** Phone swap = empty cart; stale prices =
  checkout surprise.
- **Fix:** Short-term: refresh line prices/stock against
  `public_products_view` when the cart page/drawer opens and diff
  visibly. Long-term (bigger): server-side cart keyed to the account
  — flag as a feature decision, not a bug fix.

### W-10 · P2 · Delivery fee is invisible until checkout
- **Where:** `app/cart/page.tsx:199` “Calculated at checkout” and
  `:203` “Total for goods” — the payable label excludes the fee the
  shopper will actually hand over. The drawer already implements
  free-delivery progress against the selected area
  (`CartDrawer.tsx:50-73,276`); the cart page does not mirror it.
- **Expected:** Once an area is chosen, the cart page shows the
  fee/free-delivery threshold like the drawer does. **Actual:** Two
  different mental models depending on surface.
- **Fix:** Reuse the drawer's zone lookup + progress bar on the cart
  page summary.

### W-08 · P2 · Can't cancel anything except a still-pending order
- **Where:** `app/orders/[id]/page.tsx:288` —
  `canCancel = order.status === "pending"`; the form renders only
  then (`:603-608`). The moment admin confirms, a shopper who
  fat-fingered an item must open a support ticket and hope for a
  fast reply (`app/support/[id]/page.tsx:120` promises “a few
  hours”) while groceries get packed.
- **Expected:** At minimum, honest in-context copy (“Already being
  prepared — message support to change this order”) with a
  one-tap prefilled ticket; ideally a call button (needs W-05's
  number). **Actual:** The cancel affordance silently disappears.
- **Fix:** Show a “Need to change this order?” card for
  confirmed/preparing states deep-linking `/support?order=<id>`
  (the order-detail help card at `:586-601` partially covers this —
  make the state-specific reason explicit).

### W-14 · P2 · Product page: related rail wastes slots on out-of-stock; guests see no proof
- **Where:** Related query (`app/products/[slug]/page.tsx:116-126`)
  takes newest 4 in category with **no stock filter** — out-of-stock
  cards (properly badged, to its credit) consume the rail. Single
  hero image only; no reviews/ratings anywhere a guest can see
  (reviews are own-rows-only under RLS — known migration-040
  territory, listed here so it isn't mistaken for a design choice).
  Positives: `generateMetadata` (`:35-57`), sticky buy bar, honest
  stock badges (`:127-129,190-215`).
- **Fix:** Add `available_stock > 0` to the related query; guest
  reviews stay blocked on the proposed public-safe reviews view.

### W-15 · P2 · Search matches substrings or nothing
- **Where:** `ilike` on name (`SearchBar.tsx:112,119`) and
  name/category (`Catalog.tsx:66,103`) — no fuzzy/trigram,
  no transliteration (“dudh” vs “milk”, typos like “chiken”).
  The catalog empty state is genuinely good (`Catalog.tsx:219-240`:
  “Nothing matched… Try a shorter word”, Clear-filters CTA,
  out-of-range page recovery) — but it's a dead end dressed well.
- **Fix:** Short-term copy suggestions (did-you-mean from category
  names); proper fix is a `pg_trgm` similarity ranking (migration,
  owner approval).

## 4. Consistency & polish

### W-11 · P2 · Sub-44px touch targets still scattered through customer flows
Verified *interactive* instances (decorative `h-9/h-10` icon tiles
excluded after inspection):
- Cart page: clear-cart/keep buttons `min-h-10` (`app/cart/page.tsx:89,96`),
  per-line clear `min-h-10` (`:105`), line remove `h-10 w-10` without
  `.hit-area` (`:154`), “Continue shopping” `min-h-10` (`:239`).
  (The drawer was fixed to 44px; the page wasn't.)
- Addresses: Edit `min-h-9` (`app/profile/addresses/page.tsx:123`),
  Set default / Delete `min-h-9`
  (`components/profile/AddressCardActions.tsx:23,46`), “Cancel
  editing” bare text link (`addresses/page.tsx:161`).
- Password visibility eye `h-10 w-10` (`components/auth/PasswordField.tsx:60`).
- Checkout: clear-location `h-9 w-9` (`CheckoutForm.tsx:944`),
  small `min-h-9` links (`:313,:705`).
- Notifications: “View” and “Mark read” are ~16–20px text taps
  (`app/notifications/page.tsx:140,152-157`).
- Back links everywhere are `text-xs` with no min-height
  (`support/page.tsx:49`, `support/[id]/page.tsx:64`,
  `addresses/page.tsx:55`, `orders/[id]/page.tsx:315`); product
  breadcrumbs likewise (`app/products/[slug]/page.tsx:143-168`);
  “Open pinned location” `min-h-10` (`orders/[id]/page.tsx:506`).
- **Fix:** One sweep — `min-h-11` (44px) or the existing `.hit-area`
  utility on every interactive element above. Mechanical, one commit.

### W-16 · P2 · Silent caps on every account list
- Orders 50 (`app/orders/page.tsx:52`, see W-06); notifications 50
  (`app/notifications/page.tsx:37`) where the header “N unread” is
  computed from the fetched page only (`:40`) and can undercount
  (navbar badge uses an exact count, `Navbar.tsx:62-66` — the two
  disagree visibly); tickets 30 (`app/support/page.tsx:29`); the
  ticket order-picker loads only the latest 20 orders (`:35`), so
  the `?order=` preselect from an older order page silently fails
  (`:40-42` — `find()` misses, dropdown opens unselected with no
  explanation).
- **Fix:** “Showing latest N” captions now; load-more/pagination
  when lists grow; resolve the preselect against the order itself,
  not the 20-row window.

### W-17 · P3 · English-only for a Bangla-first city
No Bangla strings/locale anywhere (`<html lang="en">`,
`app/layout.tsx`); BD phone validation and Dhaka-time formatting
show the audience is local, but first-time shoppers with weak
English face every form in English. Owner decision (i18n is a
project, not a patch) — recorded so it's a choice, not an oversight.

### W-18 · P3 · Full-size product images (no responsive variants)
`next.config.ts` sets `images.unoptimized: true` (mandated by
AGENTS.md §1, flagged here as a tradeoff, not a violation). Sampled
hero WebP ≈83KB — acceptable today, but originals ship as-is to
slow connections. Mitigation inside the rules: keep upload-time
resize/WebP compression; revisit only if hosting allows the
optimizer.

### W-19 · P3 · SEO basics missing
No `robots.txt`/`sitemap.xml` (checked `app/` + `public/`); product
pages have title/description metadata but no per-product
OpenGraph image (layout-level OG only). Share previews in
WhatsApp/Facebook (the likely referral channel) will be generic.

### W-20 · P3 · Prices without `tabular-nums` jitter while typing/ticking
Drawer + header badge already use it (`CartDrawer.tsx:211,276`);
missing on cart page totals, orders-list totals
(`app/orders/page.tsx:236`), the product 4xl price
(`app/products/[slug]/page.tsx:~209`), and checkout summary figures
(`CheckoutForm.tsx:816-841`). One-line classes; fold into W-11 sweep.

### W-21 · P3 · Push default opens the rider app
`public/sw.js` defaults `url: "/rider"` when a payload lacks `url`;
server-side push builders seen in code are rider-only
(`lib/delivery/autoDispatch.ts:227,238`), so risk is latent — but
any future customer push must carry `url: "/orders/<id>"` or
shoppers land in the rider PWA. Note in the push template.

---

## Verified good (checked, no action)

- Catalog empty states + out-of-range recovery with “Go to last
  page” (`Catalog.tsx:195-245`); shipping a filter always resets to
  page 1 (`lib/utils/catalog.ts:buildCatalogHref`).
- Checkout server errors are human (`app/checkout/actions.ts:65-91`:
  zone-closed, insufficient-stock, name/phone/address/pin messages),
  and closed zones are rejected server-side (`:200`).
- Minimum order: copy (“any amount above ৳0”,
  `CheckoutForm.tsx:189`) matches migration 013's zeroed
  `min_order_amount` — the mapped `/minimum order/` error branch
  (`actions.ts:86`) is dead but harmless.
- Address edit flow actually works (`?edit=` preselect,
  `app/profile/addresses/page.tsx:45-48,150-156`) with confirm on
  delete; cancel/review/return forms meet 44px
  (`CancelOrderForm.tsx:24,83`).
- Branded 404 with shop/orders/help actions; error boundary offers
  retry and reassures that orders are unaffected; global skip link
  and system-theme respect in `app/layout.tsx`.
- Support forms are labelled with length limits
  (`NewTicketForm.tsx`, `SupportForms.tsx:27-39`); register
  validates BD phone format before submit.
- Map picker GPS guidance is honest about accuracy and
  out-of-area pins (`ChittagongMapPicker.tsx:460-491`) — the W-04
  issue is checkout's door, not the picker.

## Limitations

Migrations 029–039 are not yet applied to hosted Supabase (per
project state), which is why support/notifications/addresses show
“not available yet” empty states — those copy paths were audited as
code, not experienced live. No browser/device available: layout
verdicts are arithmetic, and items flagged “needs device”
(GPS pin-drag feel, Leaflet at real sizes) should be confirmed on
hardware. Admin/rider panels excluded per scope above.

## Recommended fix order (not yet implemented — audit only)

1. **Wave 1 — trust & access (P0/P1):** W-01 password reset +
   public contact (owner supplies number), W-02 honest payable,
   W-03 middleware parity, W-13 friendly auth errors.
2. **Wave 2 — findability (P1):** W-05 footer/navbar help, W-07
   favorites page, W-06 orders grouping, W-04 pin hint.
3. **Wave 3 — consistency sweep (P2/P3):** W-11+W-20 touch/number
   sweep, W-09/W-10 cart freshness + fee visibility, W-12/W-08/
   W-14/W-15/W-16 targeted fixes, W-17–W-21 as owner priorities allow.
