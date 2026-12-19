# ZingoDelivery Delivery Fee / Hub Removal / Platform Fee Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the confirmed product decisions: delivery fee = 30 taka if km ≤ 3, else 30 + 5×(km−3); remove the hub concept completely; add a 5 taka platform fee per order (customer pays, rider collects); stores named in the order note are pickup stops (or the rider chooses if none).

**Architecture:** One shared fee helper (`lib/delivery/fees.ts`) is the single source of truth for the delivery fee and the platform fee; order placement (quote + server action + SQL) and every UI that displays the fee use it. Hub removal is a sweep: schema/migrations, SQL, and UI text/fields. Platform fee is stored on `orders.platform_fee`, added to `total_payable`, and aggregated for the rider dashboard (count × 5) and the admin panel.

**Tech Stack:** Next.js 15 (App Router, Server Actions), React 19, TypeScript (strict), Tailwind v3, Supabase (Postgres) via `@supabase/ssr`.

**Spec:** `docs/superpowers/specs/2026-12-19-delivery-fee-platform-fee-hub-removal-design.md`

## Global Constraints

- Next.js 15, React 19, TypeScript strict, Tailwind v3, lucide-react.
- ALWAYS `await cookies()`, `await headers()`, `await params()`, `await searchParams()` in Server Components, Server Actions, and Route Handlers.
- ONLY `@supabase/ssr` and `@supabase/supabase-js`; NEVER `@supabase/auth-helpers-nextjs`; auth via `supabase.auth.getUser()`.
- Server-side OSRM driving distance with Haversine ×1.35 fallback (3.5s AbortController timeout, User-Agent `ZingoDelivery-CTG/1.0`).
- Zero `any`, zero unused variables, zero `// TODO` placeholders.
- Run `npm run build` before finishing; zero occurrences of "hub" (case-insensitive) in code, SQL, and user-visible strings.
- Currency BDT.

## Review Focus

- Fee boundary at exactly 3 km (must be 30 taka) and just above (4 km → 35 taka).
- `free_delivery_min` waiver still zeroes the delivery fee.
- Orders with stores in the note vs. without (rider chooses when none).
- Platform fee added exactly once per order (total_payable includes +5 taka).
- Rider dashboard total = 5 taka × delivered count; admin shows the same.

---

### Task 1: Schema & types — remove hub, add `orders.platform_fee`

**Files:**
- Modify: all `supabase/migrations/*.sql` that reference hub (001, 003, 005, 006, 007, 008, 009, 013, 014, 016, 018, 019, 021, 022, 023, 025, 026, 027, 032, 035, 043, 048)
- Modify: `types/database.ts`

**Interfaces:**
- Produces: `orders.platform_fee numeric(10,2) NOT NULL DEFAULT 0`; zones without `hub_lat`/`hub_lng`; no 'hub' stop kind; no `at_hub` status.

- [ ] **Step 1: Remove hub from every migration SQL** — drop `hub_lat`/`hub_lng` from the zones table and all SQL that reads them; remove the own-stock stop kind `'hub'`, its label `'Zingo Central Hub'`, and the `at_hub` status; remove hub-based distance expressions (zone-hub→pin) and re-anchor distance per the design (customer pin → last pickup stop, else 0).
- [ ] **Step 2: Add `platform_fee` to the orders schema** — `platform_fee numeric(10,2) NOT NULL DEFAULT 0`; set it to 5 taka for every inserted order.
- [ ] **Step 3: Update `types/database.ts`** — remove `hub_lat`/`hub_lng` from the Zone type; add `platform_fee: number` to the Order type.
- [ ] **Step 4: Verify** — Run: `grep -ril "hub" supabase/` ; Expected: no output.
- [ ] **Step 5: Run** `npm run build` ; Expected: PASS.
- [ ] **Step 6: Commit** — `git add <files>` ; `git commit -m "remove hub; add orders.platform_fee"`

### Task 2: Delivery fee rule (D1) in quote, order placement, SQL, and UI

**Files:**
- Create: `lib/delivery/fees.ts`
- Modify: `app/checkout/quote.ts`, `app/checkout/actions.ts`, SQL order-placement functions in `supabase/migrations/001_zingo_schema.sql`, `013_no_minimum_order.sql`, `032_checkout_distance_truth.sql`, and every UI that displays the fee (checkout form, order detail pages, admin order page, admin reports, tracking hero).

**Interfaces:**
- Produces: `deliveryFeeForKm(km: number): number` — 30 if `km <= 3`, else `30 + 5 × (km − 3)` (rounded to 2 decimals).
- Consumes: the new `orders.delivery_fee` (or replaces `zone_base_fee` + `distance_surcharge`).

- [ ] **Step 1: Write the failing test first** — a small node script (or psql test) asserting: `deliveryFeeForKm(0)=30`, `deliveryFeeForKm(3)=30`, `deliveryFeeForKm(4)=35`, `deliveryFeeForKm(6)=40`, `deliveryFeeForKm(10)=65`. (No unit-test framework exists; use a throwaway `node --input-type=module -e` check.)
- [ ] **Step 2: Run the check** ; Expected: FAIL (function missing).
- [ ] **Step 3: Create `lib/delivery/fees.ts`** with `deliveryFeeForKm` and `PLATFORM_FEE = 5` (taka).
- [ ] **Step 4: Wire into `app/checkout/quote.ts`** — replace `baseFee + surcharge` with `deliveryFeeForKm(distance.distanceKm)`; keep the `free_delivery_min` waiver (fee = 0 when waived).
- [ ] **Step 5: Wire into `app/checkout/actions.ts`** — same replacement in order placement; the inserted order stores `delivery_fee = deliveryFeeForKm(km)` (and `platform_fee = 5`).
- [ ] **Step 6: Update the SQL order-placement functions** to compute the fee with the same rule (30 if km ≤ 3, else 30 + 5×(km−3)); drop base_fee/per_km_rate from the fee math.
- [ ] **Step 7: Update all UI fee displays** to the new formula (checkout form quote, order detail pages, admin order page, reports).
- [ ] **Step 8: Verify** — Run: the Step 1 check (now PASS); Run `npm run build` ; Expected: PASS.
- [ ] **Step 9: Commit** — `git commit -m "delivery fee: 30 fixed, +5 taka per km above 3"`

### Task 3: Hub removal sweep (all remaining code paths)

**Files:**
- Modify: `app/admin/zones/actions.ts`, `components/admin/zones/ZoneCard.tsx`, `app/rider/orders/[id]/page.tsx`, `app/admin/orders/[id]/page.tsx`, `app/admin/page.tsx`, `lib/orders/fulfillment.ts`, `lib/orders/tracking.ts`, `lib/delivery/autoDispatch.ts`, `components/rider/*`, `components/maps/*`, `apps/rider-mobile/**`, `README.md`, any other file found by grep.

**Interfaces:**
- Consumes: Task 1 (schema/types already hub-free).

- [ ] **Step 1: Remove every hub reference** in the file list: hub fields, hub labels ("Zingo Central Hub", "from the zone hub"), hub stop kinds/keys, at_hub status, hub-based distance text. Replace with the design's semantics (stores from the note, or rider's choice).
- [ ] **Step 2: Verify** — Run: `grep -ril "hub" . --exclude-dir=node_modules --exclude-dir=.next` ; Expected: no output.
- [ ] **Step 3: Run** `npm run build` ; Expected: PASS.
- [ ] **Step 4: Commit** — `git commit -m "remove hub completely"`

### Task 4: Platform fee (5 taka per order, customer pays)

**Files:**
- Modify: `app/checkout/actions.ts`, `app/checkout/quote.ts`, SQL order inserts, rider dashboard files (`app/rider/page.tsx`, `components/rider/RiderDispatch.tsx`, `app/rider/earnings/page.tsx`, `components/rider/EarningsView.tsx`), admin panel (`app/admin/reports/page.tsx`, `app/admin/orders/[id]/page.tsx`), new server action in `app/rider/actions.ts`.

**Interfaces:**
- Produces: `orders.platform_fee = 5` on every order; `total_payable` includes +5 taka; rider dashboard shows delivered count N and total 5×N; admin panel shows the same; rider submission action (e.g., `submit_rider_platform_fee`).

- [ ] **Step 1: Add 5 taka to the order total** in quote and order placement (total = subtotal − discount + deliveryFee + 5).
- [ ] **Step 2: Store `platform_fee = 5`** on the inserted order row.
- [ ] **Step 3: Rider dashboard** — show per rider per day: number of delivered orders and total platform fee (5 × count).
- [ ] **Step 4: Rider submission action** — `submit_rider_platform_fee` records the submitted total for a rider/day.
- [ ] **Step 5: Admin panel section** — per rider per day: delivery count, platform fee total (5 × count), submitted status.
- [ ] **Step 6: Verify** — Run: `npm run build` ; Expected: PASS; and grep for `platform_fee` usage consistency.

### Task 5: Store pickup stops (stores in the order note)

**Files:**
- Modify: order note parsing (`app/checkout/actions.ts`, `app/checkout/quote.ts`), note→stores utility (new, e.g., `lib/orders/stores.ts`), stop creation (SQL functions in migrations 014/016 and related), rider order page stops (`app/rider/orders/[id]/page.tsx`, `components/rider/PickupStops.tsx`).
- Create: store id validation (store ids must exist in the suppliers/stores table).

**Interfaces:**
- Produces: `parseStoresFromNote(note: string): string[]` (store ids); pickup stops created per store; if no stores in note, no store stops (rider's choice deferred to dispatch).

- [ ] **Step 1: Write the check first** — a node script asserting `parseStoresFromNote("stores: s1, s2") = ["s1","s2"]` and ignores non-ids.
- [ ] **Step 2: Run** ; Expected: FAIL.
- [ ] **Step 3: Create `lib/orders/stores.ts`** with `parseStoresFromNote` and validation against the stores table.
- [ ] **Step 4: Create pickup stops per store** in order placement (SQL) and show them on the rider order page (replacing hub stops).
- [ ] **Step 5: Verify** — Run: the Step 1 check (now PASS); Run `npm run build` ; Expected: PASS.
- [ ] **Step 6: Commit** — `git commit -m "store pickup stops from order note"`

### Task 6: Final verification & docs

- [ ] **Step 1:** `grep -ril "hub" . --exclude-dir=node_modules --exclude-dir=.next` → no output.
- [ ] **Step 2:** `npm run build` → PASS.
- [ ] **Step 3:** Update `README.md` and any docs that mention the hub or the old fee rule.
- [ ] **Step 4:** Commit — `git commit -m "docs: hub removal, new fee rule, platform fee"`

## Self-Review

- Spec coverage: fee rule (Task 2), hub removal (Task 1 + Task 3), platform fee (Task 4), store pickups (Task 5), global constraints (all tasks). Covered.
- Step scan: each step has one unambiguous action; bodies only where the spec pins exact values (fee formula, platform fee = 5).
- Type consistency: `deliveryFeeForKm`, `PLATFORM_FEE = 5`, `platform_fee = 5` used consistently.
- Review Focus: each line has a task (fee boundary → Task 2; free-delivery waiver → Task 2; stores vs none → Task 5; platform fee once → Task 4; rider/admin totals → Task 4).
- Proportion: plan is shorter than the spec it implements; code blocks only for the fee formula and platform fee value.
