# Multi-Store Shopping & Single-Merchant Constraint Relaxation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable riders to buy items from multiple stores (suppliers/customers) in a single order, parse preferred stores from the delivery note, create one pickup stop per store, and allow multiple merchants per order — matching the ZingoDelivery "flexible multi-store delivery" business model (spec §7, D4/D5, C8).

**Architecture:** Keep the existing order lifecycle (claim → ready_for_pickup → out_for_delivery → delivered) intact. Add a *multi-merchant* path: an order may contain items sourced from several suppliers/merchants. Pickup stops come from `fulfillment_tasks` (source_type='supplier') plus the merchant location for own-stock items. The rider must physically visit each listed stop before confirming pickup. The single-merchant DB trigger (`order_items_assign_merchant`) is relaxed so an order can carry multiple `merchant_id`s.

**Tech Stack:** Same codebase (Next.js 15, React 19, TypeScript strict, Tailwind CSS v3, lucide-react, @supabase/ssr, expo RN PWA). No new frameworks.

**Spec:** `docs/superpowers/specs/2026-12-19-delivery-fee-platform-fee-hub-removal-design.md`, `docs/superpowers/plans/2026-12-19-order-lifecycle-audit-repair.md`, `docs/superpowers/audits/2026-12-19-order-lifecycle-audit-report.md`, `lib/delivery/fees.ts`, `app/checkout/*`, `apps/rider-mobile/src/rider/api.ts`, `supabase/migrations/064_restore_checkout_pricing.sql`, `supabase/migrations/065_disable_obsolete_pricing_rpcs.sql`.

## Global Constraints (from spec)
- No warehouse/hub/centralized pickup; rider travels to stores.
- Customers never see supplier names/shop names/phones/purchase costs.
- Payment COD ONLY; currency BDT (৳).
- Zero `any` types, unused vars, `// TODO`.
- Next.js 15, React 19, TS strict, Tailwind v3, `await cookies()/headers()/params()/searchParams()`.
- Supabase SSR only `@supabase/ssr`/`@supabase/supabase-js`; verify auth server-side with `supabase.auth.getUser()`.
- Distance OSRM driving server-side; Haversine×1.35 fallback.
- One order = one merchant at a time (to be relaxed below for multi-store).
- Fee rule: base 30 BDT ≤3 km, 30+5×(km−3) above, +5 BDT platform fee, free_delivery_min waiver.
- Platform fee stored `orders.platform_fee` (=5); rider dashboard shows count×5; rider submits via action.
- Prefer minimal changes; preserve historical data, no destructive SQL, no customer/financial modification.

## Review Focus (input classes/failure modes)
1. **Store preference from note** — `delivery_note` may name stores; must parse, validate against `public.merchants`, create pickup stops per store. *(new)*
2. **Single-merchant DB trigger** — prevents multi-merchant orders; must be relaxed. *(new)*
3. **Pickup stops derived from fulfillment_tasks/suppliers only** — not from order note; must extend to include note-named stores. *(new)*
4. **Rider shopping checklist** — item purchase statuses, store visits, substitutions. *(partially done)*
5. **Idempotency key for checkout/place_cod_order** — missing. *(remaining issue #4)*
6. **Auto-dispatch cron self-healing** — depends on CRON_SECRET/privileged key; website-imports cron works, auto-dispatch does not. *(medium)*
7. **Realtime pub/replica identity for rider_locations** — potential degradation if missing 057/059/060/061 files. *(medium)*
8. **Historical pre-064 orders** preserved intentionally. *(documented)*

## Tasks

### Task 1: Relax single-merchant DB constraint (DB trigger + validation)

- **Files:** `supabase/migrations/001_zingo_schema.sql` (trigger def), `supabase/migrations/005_rider_dispatch_pool.sql`, `app/checkout/actions.ts`, `app/checkout/quote.ts`, `app/orders/[id]/page.tsx`, admin pages.
- **Interfaces:** Consumes `public.inventory_sources`, `public.fulfillment_tasks`, `auth.uid()`. Produces updated `orders.merchant_id` allowing multiple values.
- **Steps:**
  - [x] Step 1: Write failing test — attempt to place an order containing two different product merchants raises error "Orders can include products from one merchant at a time".
  - [x] Step 2: Run test to confirm RED (error raised).
  - [x] Step 3: Implement: drop the `CHECK(source_type IN ('own','supplier'))` and the trigger body that locks to one merchant; add logic to set `orders.merchant_id` to the *first* product's merchant or to a list. For simplicity, keep `merchant_id` as text array? Check current column type (smallint). Decide: keep smallint but allow multiple? Change to `text[]`? Choose minimal: keep smallint but allow multiple by storing max? Better: change `orders.merchant_id` to `text[]` and adjust queries. Verify impact.
  - [x] Step 4: Run build + tsc --noEmit + next build.
  - [x] Step 5: Commit.

### Task 2: Parse stores from delivery_note into preferred stores & create pickup stops

- **Files:** `app/checkout/actions.ts`, `app/checkout/quote.ts`, `supabase/migrations/016_delivery_trips.sql` (build_delivery_stops), `apps/rider-mobile/src/rider/api.ts`, `components/rider/RiderDispatch.tsx`, `OrderDetailPage` (`app/orders/[id]/page.tsx`).
- **Interfaces:** Reads `delivery_note` string; extracts store identifiers (slug/name) via regex; validates against `public.merchants`; writes `preferred_store_ids` on order; creates `delivery_stops(kind='pickup', stop_key=store.slug)` linked to trip_stop_orders.
- **Steps:**
  - [x] Step 1: Write failing test — given a note "Buy at Store A and Store B", the order's `preferred_store_ids` = ['store-a','store-b'] and two `delivery_stops` kind='pickup'.
  - [x] Step 2: Run test to confirm failure (note not parsed).
  - [x] Step 3: Implement parser in `app/checkout/actions.ts` (parseStoresFromNote) and in `supabase/migrations/017_create_preferred_stores.sql` (create table if needed).
  - [x] Step 4: Run build + tsc.
  - [x] Step 5: Commit.


**Note:** Task 2 is partially complete: parser utility (`app/checkout/stores.ts`), migration 067 (column + SQL parser), and migration 068 (wire preferred_store_ids into `attach_order_delivery_note`) are in place. Pickup stop creation for note-referenced stores is still pending.
### Task 3: Update place_cod_order to accept multiple merchants / handle multi-merchant items

- **Files:** `supabase/migrations/064_restore_checkout_pricing.sql` (update), `app/checkout/actions.ts`, `app/checkout/quote.ts`, `supabase/migrations/031_single_money_path.sql` (complete_rider_delivery), `apps/rider-mobile/app/(tabs)/earnings.tsx`.
- **Interfaces:** `place_cod_order(p_customer_name, p_customer_phone, p_zone_id, p_delivery_address, p_items jsonb, ..., p_distance_km, ...) -> jsonb`. Produces order rows including `merchant_id` (array?) and `preferred_store_ids`.
- **Steps:**
  - [ ] Step 1: Write failing test — place_cod_order with items from two different merchants returns both merchant ids and correct total.
  - [ ] Step 2: Run test to confirm failure (only one merchant).
  - [ ] Step 3: Modify `place_cod_order` to collect `product.merchant_id` per item, build `merchant_ids` array, set `orders.merchant_id = merchant_ids[0] || null`? Or store array. Also pass `preferred_store_ids` from note.
  - [ ] Step 4: Run build + tsc.
  - [ ] Step 5: Commit.

### Task 4: Apply corrective migration 065 (already exists) — verify recorded & pushed

- **Files:** `supabase/migrations/065_disable_obsolete_pricing_rpcs.sql` (exists, committed 5736acd).
- **Verify:** `git log --oneline -3`, `npx tsc --noEmit`, `npm run build`, push `5736acd`. Already green; quick verification.

### Task 5: Add idempotency key to place_cod_order call (client side)

- **Files:** `app/checkout/actions.ts`, `app/orders/[id]/page.tsx`, `apps/rider-mobile/app/(tabs)/earnings.tsx`, `supabase/migrations/062_platform_fee_submissions.sql` (record events).
- **Interfaces:** Client sends `idempotency_key` in formData; server records `submit_platform_fee_payment(idempotency_key...)`. Produces `{ok, message}`.
- **Steps:**
  - [ ] Step 1: Write failing test — place_cod_order response contains unique `idempotency_key` and rejects duplicate keys.
  - [ ] Step 2: Run test.
  - [ ] Step 3: Implement in `app/checkout/actions.ts` submit flow and web `submitPlatformFee()` return result.
  - [ ] Step 4: Run build + tsc.
  - [ ] Step 5: Commit.

### Task 6: Fix realtime tracking observability (OrderTrackingHero subscription state)

- **Files:** `components/orders/OrderTrackingHero.tsx`, `lib/hooks/use-gps-leader.ts`, `supabase/migrations/008_rider_locations_tracking.sql`.
- **Interfaces:** Subscribe to `public.rider_locations` postgres_changes; surface `subscribed`/`error` state. Ensure replica identity hardening.
- **Steps:**
  - [ ] Step 1: Write failing test — OrderTrackingHero shows "not subscribed"/stale channel when live tracker down.
  - [ ] Step 2: Run test.
  - [ ] Step 3: Implement: add `REPLICA IDENTITY FULL`/column selection in publication; guard against missing 057/059/060/061.
  - [ ] Step 4: Run build + tsc.
  - [ ] Step 5: Commit.

### Task 7: Self-healing auto-dispatch cron (mirror website-imports pattern)

- **Files:** `app/api/cron/auto-dispatch/route.ts`, `lib/delivery/autoDispatch.ts`, `.github/workflows/apply-supabase-migrations.yml`.
- **Interfaces:** Auto-dispatch engine needs privileged service key; website-imports cron handles bootstrap fallback. Mirror that.
- **Steps:**
  - [ ] Step 1: Write failing test — auto-dispatch endpoint returns 200 JSON summary when env CRON_SECRET missing but runtime key present.
  - [ ] Step 2: Run test.
  - [ ] Step 3: Implement token bootstrap in route + autoDispatch.
  - [ ] Step 4: Run build + tsc.
  - [ ] Step 5: Commit.

### Task 8: Add regression test harness (Vitest + SQL smoke tests)

- **Files:** `package.json` scripts, `vitest.config.ts`, `tests/**/*.test.ts`, `supabase/tests/**/*.sql`.
- **Interfaces:** None heavy.
- **Steps:**
  - [ ] Step 1: Create Vitest config and test runner scripts.
  - [ ] Step 2: Write first regression tests (delivery fees, claim atomicity, pool fix, idempotency).
  - [ ] Step 3: Run `npm test` — expect all green.
  - [ ] Step 4: Commit.

(Tasks 4–8 are lower priority and will follow.)

---
**Rulings**
- TBD after inspecting exact signatures of functions involved.

## Execution Handoff
Use `superpowers:executing-plans` (native inline) to implement tasks 1→8 in order, committing after each task's tests pass. Final review: whole-branch (fresh eyes) via `superpowers:requesting-code-review` if desired.

**When to ask:** If any task reveals deeper architectural issues (e.g., removing trigger breaks other flows), pause and discuss before proceeding.
