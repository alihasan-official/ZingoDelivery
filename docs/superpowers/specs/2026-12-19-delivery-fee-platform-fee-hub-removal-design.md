# Design: ZingoDelivery — delivery fee rule change, complete hub removal, platform fee

Date: 2026-12-19
Status: approved

## 1. Intent and why

The product owner reviewed the ZingoDelivery codebase and found four things to change:

1. **The delivery fee calculation is wrong.** It is described (in conflicting terms) as: 30 taka fixed; if the distance is above 3 km, add 5 taka for each km above the 3 km.
2. **The "hub" concept must be removed completely** — it does not exist in the product.
3. **A platform fee of 5 taka per order, paid by the customer, must be added.**
4. The rider must physically travel to the pickup locations (the stores named in the order note), then deliver to the customer.

Everything else (auth, zones/coverage, dispatch, GPS tracking, COD, promo rules) stays as it is.

## 2. Goals / non-goals / anti-goals

Goals

- Delivery fee follows the rule in §3.1 exactly, in the checkout quote, in order placement (server-side), in SQL, and in every UI that shows the fee.
- No hub anywhere: no hub columns on zones, no "hub" pickup stop kind, no "Zingo Central Hub" labels, no `at_hub` status, no hub-based distance anchoring.
- Platform fee = 5 taka per order, paid by the customer: it appears on the order, is earnable/collectible by the assigned rider (5 taka per delivered order), is shown on the rider dashboard (count × 5), can be submitted by the rider, and is visible in the admin panel.

Non-goals

- No redesign of rider dispatch, trip sequencing, ETA, or live tracking.
- No change to COD, promo handling, minimum order, or zone coverage rules.
- No change to the rider mobile app's overall architecture.

Anti-goals

- Do not touch unrelated features, dependencies, or the tech stack rules in `ZingoDelivery/AGENTS.md`.

## 3. Confirmed decisions (from the conversation)

**D1 — Delivery fee rule.** Let `km` = the order's distance in km.

- If `km <= 3`: fee = 30 taka.
- If `km > 3`: fee = 30 + 5 × (km − 3) taka.

Examples: 0–3 km → 30; 4 km → 35; 5 km → 40; 10 km → 65.

**D2 — Hub removed completely.** No hub coordinates on zones, no hub pickup stop, no hub labels/statuses, no hub-based distance or route anchoring. "As it didn't exist ever" — so the schema, migrations, RPCs, and UI must be rewritten to not know about a hub.

**D3 — Platform fee = 5 taka per order, paid by the customer.** the order total includes +5 taka (added to subtotal − discount + deliveryFee). The rider earns/collects 5 taka for each delivered order (the rider's total for a day = 5 taka × delivered count).

**D4 — Stores named in the order note are the pickup stops.** If the customer lists specific stores in the note, the rider must buy the ordered items at those stores (the rider physically travels to them), then deliver to the customer. If no stores are named, the rider chooses the pickup stops himself.

**D5 — Rider physically travels to the pickup stops** — it is the rider's job to go to each pickup stop before delivering.

## 4. Decisions I made (flag: "my call")

**C1 — `free_delivery_min` waiver still applies.** The existing zone rule "if subtotal >= free_delivery_min, delivery fee = 0" is kept. The new fee rule only applies when the waiver does not trigger. (If you want the fixed 30 taka to override the waiver, say so.)

**C2 — Distance reference after hub removal.** The order distance `km` is taken as the OSRM driving distance from the customer pin to the **last pickup stop** (the pickup stop nearest the customer, i.e., the final leg of the rider's route before the delivery to the customer). If there are no pickup stops, `km = 0`. All other distance uses (ETA, tracking) are unchanged except they must stop referencing the zone hub.

**C3 — Zone fee columns become unused.** `zones.base_fee` and `zones.per_km_rate` are removed from the fee logic (the new rule in D1 replaces them). Zones keep existing for coverage and the min-order rule.

**C4 — Platform fee storage.** Add a `platform_fee` column (numeric, default 0) to `orders`, set to 5 taka for every order (regardless of distance or zone). The rider's dashboard total for a day = 5 taka × (number of delivered orders that day).

**C5 — Rider submission and admin total.** The rider dashboard shows the day's delivery count and the total platform fee (count × 5). The rider can submit that amount via a new rider action (e.g., `submit_rider_platform_fee`). The admin panel gets a section listing per rider per day: delivery count, platform fee total (5 × count), and submitted status.

## 5. Resolved questions (from the conversation)

**Q1 — Orders with no stores in the note.** If the customer lists specific stores in the note, the rider must visit those. If none are listed, the rider chooses the pickup stops himself (it's the rider's job to travel).

**Q2 — Dispatch candidate radius.** 10 km.

**Q3 — Platform fee.** The customer pays it: 5 taka per order, added to the order total.

## 6. Current state (how things work today)

Fee calculation

- `app/checkout/quote.ts` (`quoteOrder`): computes `distance = getDrivingDistanceKm(zone.hub_lat, zone.hub_lng, lat, lng)`; `freeDelivery = free_delivery_min != null && subtotal >= free_delivery_min`; `deliveryFee = freeDelivery ? 0 : roundMoney(base_fee + roundMoney(km * per_km_rate))`; `total = roundMoney(subtotal - discount + deliveryFee)`.
- `app/checkout/actions.ts` (order placement): same formula server-side, then inserts the order.
- SQL order-placement functions (`supabase/migrations/001_zingo_schema.sql`, `013_no_minimum_order.sql`, `032_checkout_distance_truth.sql`): `v_distance` = straight-line distance from the zone hub to the delivery pin (032 adds a sanity band: straight..max(3×straight, straight+5 km)), `v_surcharge = round(v_distance * per_km_rate, 2)`, `v_total = subtotal + base_fee + surcharge` (0 base/surcharge when free delivery).
- Zone seed (`001`): base_fee 30–55, per_km_rate 5–7, free_delivery_min 500–900.

Hub usage (files that must change)

- `supabase/migrations/001_zingo_schema.sql` (zones.hub_lat/hub_lng columns, distance from hub, own-stock stop kind 'hub', 'Zingo Central Hub' label, `at_hub` status).
- `supabase/migrations/005_rider_dispatch_pool.sql`, `007_rider_route_coordinates.sql`, `009_repeat_ops.sql`, `014_rider_pickup_tracking.sql`, `016_delivery_trips.sql`, `026_trip_sequence_eta_refresh.sql`: hub stop key `'hub'`, kind `'hub'`, label 'Zingo Central Hub'.
- `app/admin/zones/actions.ts` and `components/admin/zones/ZoneCard.tsx`: hub_lat/hub_lng form fields.
- `app/checkout/quote.ts`, `app/checkout/actions.ts`: distance from zone hub.
- `app/rider/orders/[id]/page.tsx`: "km from the zone hub", stop labels, "Return any packed stock to the hub".
- `app/admin/orders/[id]/page.tsx`, `app/admin/page.tsx`: `at_hub` status badge.
- `lib/orders/fulfillment.ts`, `lib/orders/tracking.ts`: hub in tracking/fulfillment logic.
- `types/database.ts`: Zone type with hub_lat/hub_lng.
- Many UI text/labels in `components/rider/*`, `components/maps/*`, `apps/rider-mobile/**`.

Platform fee

- Does not exist yet. Rider dashboard: `app/rider/page.tsx`, `components/rider/RiderDispatch.tsx`, `app/rider/earnings/page.tsx`, `components/rider/EarningsView.tsx`. Admin: `app/admin/reports/page.tsx`, `app/admin/orders/[id]/page.tsx`.

## 7. Change set (work items)

1. **Schema/migrations**: remove hub columns from zones; remove hub stop kind/label/'hub' stop key; remove at_hub status; add `orders.platform_fee` (numeric, default 0); update all views/RPCs accordingly. Decision (my call): rewrite the schema and the affected migrations in place (the repo is the source of truth), since the requirement is "as if it never existed".
2. **Fee rule**: implement D1 in `app/checkout/quote.ts`, `app/checkout/actions.ts`, the SQL order-placement functions, and every UI that displays the fee (checkout form, order details pages, admin order page, reports). Keep the free_delivery_min waiver (C1).
3. **Hub removal**: update every file listed in §6; remove hub fields from zone admin form; remove hub-based distance; re-anchor distance per C2; remove hub stop/labels/status.
4. **Platform fee**: set `platform_fee = 5` on each order; rider dashboard shows delivered count and total (5 × count); rider submission action; admin panel section.
5. **Store pickups**: parse stores from the order note; validate store ids; create pickup stops per store; rider must visit them (D4/D5).
6. Update `types/database.ts`, README, and any docs that mention the hub.

## 8. Constraints

From `ZingoDelivery/AGENTS.md`: Next.js 15, React 19, TypeScript strict, Tailwind v3, `await cookies()/headers()/params()/searchParams()`, Supabase SSR with `@supabase/ssr`, server-side OSRM distance with Haversine 1.35× fallback, zero `any`, zero unused vars, zero TODOs, run `npm run build` before finishing.

## 9. Success criteria

- No occurrence of "hub" (case-insensitive) in code, SQL, or user-visible strings (except maybe unrelated words like "github").
- Fee examples: 2 km → 30; 4 km → 35; 6 km → 40; 10 km → 65 (unless free-delivery waiver applies).
- Every order has platform_fee = 5 taka.
- Rider dashboard for a rider with N delivered orders shows N and total 5×N.
- Admin panel shows the same totals.
