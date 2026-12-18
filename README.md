# ZingoDelivery v3.0

Hybrid inventory & delivery platform for Chittagong City, Bangladesh. One
Next.js codebase serves three role-based apps:

| App | Route | Audience |
| --- | --- | --- |
| Storefront | `/` | Customers |
| Admin panel | `/admin` | Admins |
| Rider console | `/rider` | Riders |

Cash on Delivery (COD) only. Currency is BDT (`৳`).

## Stack

- Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS v3
- Supabase Postgres + Auth via `@supabase/ssr`
- OpenStreetMap + Leaflet for pinning (loaded with `next/dynamic`, `ssr: false`)
- OSRM for server-side driving distance, with a Haversine × 1.35 fallback

## Local setup

```bash
npm install
npm run dev
```

Create `.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable-or-anon-key>
# NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>   # also supported
```

Only the publishable/anon key belongs in the browser bundle. Never expose the
service-role key.

## Database migrations

Run these in the Supabase SQL Editor in order. All are idempotent.

1. `supabase/migrations/001_zingo_schema.sql` — tables, RLS, atomic order/stock
   RPCs, zones and categories seed data
2. `supabase/migrations/002_product_images_storage.sql` — product image bucket
   and admin-only storage policies
3. `supabase/migrations/003_step6_fulfillment_cod_rider.sql` — admin user search,
   rider pickup transition, COD deposit reconciliation
4. `supabase/migrations/004_product_status_visibility.sql` — sold-out products
   stay visible on the storefront and status follows live stock
5. `supabase/migrations/005_rider_dispatch_pool.sql` — rider auto-dispatch pool
   (`get_available_rider_orders`, `get_rider_my_orders`, `claim_order_by_rider`)
6. `supabase/migrations/006_live_tracking.sql` — legacy `orders.rider_*`
   coordinates, order-specific location RPC, and customer tracking snapshot
7. `supabase/migrations/007_rider_route_coordinates.sql` — supplier map pins and
   rider pickup-stop coordinates
8. `supabase/migrations/008_rider_locations_tracking.sql` — one current
   `rider_locations` row per rider, one authenticated heartbeat for all active
   assigned orders, restrictive RLS, and Realtime publication setup
9. `supabase/migrations/009_repeat_ops.sql` — optional delivery notes,
   `order_status_events` history, and rider earnings in `get_rider_my_orders`
10. `supabase/migrations/010_ops_clarity.sql` — customer read access to own
    order status history (timeline timestamps) and the rider-safe
    `get_rider_payouts()` payout maps for pool and active orders
11. `supabase/migrations/011_trust.sql` — saved addresses, product favorites,
    in-app notifications (order-status trigger + support alerts), order
    ratings/reviews, support tickets/messages, private `delivery-proofs`
    bucket with `attach_delivery_proof()`, and `get_best_seller_ids()`
12. `supabase/migrations/012_rider_reliability.sql` — rider on/off-duty
    availability (enforced when claiming pool orders), `cod_deposit_requests`,
    `rider_issue_reports`, admin notification alerts for both, and the
    rider-safe `get_rider_earnings_summary()` earnings/wallet RPC
13. `supabase/migrations/013_no_minimum_order.sql` — removes the minimum
    order limit: all zones' `min_order_amount` zeroed and `place_cod_order`
    now only requires a subtotal above ৳0
14. `supabase/migrations/014_rider_pickup_tracking.sql` — per-stop pickup
     completion (`rider_pickup_completions`, `set_pickup_stop_completed()`,
     stop keys/completion in `get_rider_my_orders()`) and yesterday totals in
     both rider earnings summaries
15. `supabase/migrations/015_push_subscriptions.sql` — Web Push subscriptions
     (`push_subscriptions`) for background rider order alerts
16. `supabase/migrations/016_delivery_trips.sql` — multi-order delivery trips
     (`delivery_trips`, `trip_orders`, `delivery_stops`, `trip_stop_orders`,
     `trip_events`, `orders.trip_id`): admin trip creation, atomic rider trip
     claiming, one sequenced stop list per trip (shared physical pickup stops
     + one delivery stop per order), idempotent `complete_trip_stop()` COD
     settlement, and sync triggers keeping legacy single-order flows
     consistent with trip state
17. `supabase/migrations/017_trip_backfill.sql` — backfills a single-order
     trip for every already-assigned active order (idempotent)
18. `supabase/migrations/018_trip_tracking_eta.sql` — trip-aware
     `get_live_order_tracking()`: additive `trip_id`, `stops_before_mine`,
     and `eta_minutes` fields with the same privacy projection as 008
19. `supabase/migrations/019_auto_dispatch.sql` — fully automatic trip
     creation: `orders.ready_at` trigger, `automation_settings` singleton
     (kill switch + batching window/expiry, starts disabled),
     `automation_runs` audit log with a one-running-at-a-time lock, and
     service-role-only engine RPCs (candidates after the wait window,
     eligible-rider check, `system_create_delivery_trip`,
     `system_expire_unclaimed_trips`). Lone orders are never auto-tripped;
     they keep the legacy single-order pool flow
20. `supabase/migrations/020_trip_sequence_optimization.sql` —
     `apply_trip_sequence()` (service-role only): writes an OSRM-optimized,
     precedence-valid stop order and locks it against the Haversine
     sequencer. Optional enhancement — trips keep the 016 sequence when the
     OSRM Table API is unavailable
21. `supabase/migrations/021_auto_dispatch_safety.sql` — auto-dispatch
     safety tweaks: candidates are tagged `candidate_kind` (`batch` /
     `immediate_single` / `released_single`) so a lone ready order in a
     quiet zone (no other available order in the zone) reaches the legacy
     pool immediately instead of waiting out the window; expired unclaimed
     trips split their orders into the legacy pool with
     `orders.auto_batch_excluded = true` (never re-bundled this ready
     episode; the old `retry_backoff_minutes` setting is retired); and
     `automation_settings.max_pin_km` starts conservatively at 3.5 km
     (capped at 6) with `system_create_delivery_trip` reading the setting
     instead of a hard-coded 6 km. Manual trip creation keeps its 6 km cap
     as an admin override
22. `supabase/migrations/022_auto_dispatch_supabase_cron.sql` — optional
     Supabase-hosted scheduler: enables `pg_cron` + `pg_net`, stores no
     secret itself (the `CRON_SECRET` lives in Supabase Vault under
     `auto_dispatch_cron_secret`), and schedules a job named `auto-dispatch`
     every minute that GETs `/api/cron/auto-dispatch` with the bearer
     header. No external cron service needed; remove with
     `cron.unschedule('auto-dispatch')`. Superseded by `023` when both run
23. `supabase/migrations/023_auto_dispatch_db_native.sql` — recommended
     zero-secret scheduler: `pg_cron` calls `run_auto_dispatch_db()`
     inside the database every minute (expire → candidates → PL/pgSQL
     clustering → `system_create_delivery_trip`), so scheduled runs need
     neither Vercel env vars nor any copied secret. Push alerts are queued
     in `auto_dispatch_outbox` and flushed by the TypeScript engine the
     next time it runs with a valid service key. Unschedules any `022`
     job; remove with `cron.unschedule('auto-dispatch-db')`
24. `supabase/migrations/024_auto_dispatch_admin_fallback.sql` — admin-only
     wrapper `run_auto_dispatch_db_for_admin()` (authenticated +
     `is_admin()` check) so Admin → Trip dispatch → "Run now" falls back
     to the DB-native engine when `SUPABASE_SERVICE_ROLE_KEY` is missing
     or invalid, instead of failing with "Invalid API key"
25. `supabase/migrations/025_auto_dispatch_rider_panel_fixes.sql` — rider
     panel integration fixes: the legacy pool (`get_available_rider_orders`)
     and single claim (`claim_order_by_rider`) now exclude/reject trip
     orders (and off-duty / active-trip riders in SQL, not just the UI);
     `get_open_trips` returns only trips the calling rider could claim
     right now (on duty, no active work, COD headroom, not past expiry);
     `get_eligible_rider_ids_for_cod` also allows signed-in admins and
     admins get SELECT/UPDATE on `auto_dispatch_outbox` under RLS so the
     admin Run-now fallback can flush queued rider pushes itself
26. `supabase/migrations/026_trip_sequence_eta_refresh.sql` — fixes two trip sequencing defects without changing the 016 planning model: (1) a sequence locked by the OSRM optimizer (020) used to make `sequence_delivery_trip()` a permanent no-op, so `eta_minutes` stayed stale after stops were completed; locked routes now keep the optimized stop order but recompute remaining ETAs from the last completed stop (or a fresh rider location, else the zone hub), and the rider-location anchor is tightened from 15 to 2 minutes; (2) an order added to a locked trip (`add_order_to_trip`) inserts its new stops at `sequence = 0`, which the old no-op left unsequenced — pending stops are now unlocked and fully re-sequenced in that case only
27. `supabase/migrations/027_customer_tracking_projection.sql` — the customer live-tracking projection (supersedes the 018 version) adds `rider_accuracy_meters`, `rider_location_source` and `rider_is_stale` (60s freshness; the UI never substitutes the hub for a missing fix), plus `eta_minutes` (server ETA minus the 2-minute delivery service allowance while the customer's own delivery is still pending), `eta_computed_at`, `my_stop_status` and `pickup_state`. It stays privacy-safe: no other order, stop or supplier data is exposed
28. `supabase/migrations/028_performance_indexes.sql` — targeted index additions for hot lookup paths: `delivery_stops(order_id)`, `delivery_trips(zone_id)`, `delivery_trips(status)`, `orders(zone_id, status)`, `orders(trip_id, status)`, and `rider_locations(updated_at)` (most other hot joins were already covered by unique constraints or existing indexes). Run `ANALYZE` after creation
29. `supabase/migrations/029_sync_foundations.sql` — table-level safety constraints: order pin ranges, non-negative stop sequence/ETA, and (only when current data already allows it) a partial unique index for at most one active trip per rider. If duplicates exist, migration `029` skips the index with a NOTICE — clean them up and re-run
30. `supabase/migrations/030_set_order_status.sql` — `set_order_status(uuid, text)`: the single admin order-status transition RPC (legal forward graph only; cancellation stays in `cancel_order_and_release_stock`). Admin actions now call it instead of writing `orders.status` directly, so ready-at stamping, trip sync, status events and customer notifications always fire
31. `supabase/migrations/031_single_money_path.sql` — `settle_order_cod(uuid, numeric)`: the single COD settlement (stock deduction + delivered + `cod_ledger` row, idempotent on replay). Both `complete_rider_delivery` and the trip path `complete_trip_stop` call it, so money/stock move exactly once per order
32. `supabase/migrations/032_checkout_distance_truth.sql` — server-authoritative checkout distance: `place_cod_order` recomputes the straight-line hub→pin distance in SQL and accepts a caller-claimed road distance only inside a sane band (straight .. max(3×straight, straight+5 km)); otherwise it falls back to straight×1.35 marked `haversine`, so direct RPC callers cannot under-charge delivery with a fake distance
33. `supabase/migrations/033_trip_stop_exceptions.sql` — `record_trip_stop_exception(uuid, text, text)`: riders report wrong pin / customer unavailable / supplier closed / failed at a stop; the stop is marked failed (never silently completed), a `trip_events` audit row is written, the route is re-sequenced, and the order is left for admin follow-up. The rider trip card also has a "Navigate" Google Maps link per stop and a shared "Navigate remaining route in order" action
34. `supabase/migrations/034_gps_captured_at.sql` — GPS capture-time ordering: `rider_locations.captured_at` (device fix time) plus an optional `p_captured_at` on `update_rider_location` (8-arg version; 7-arg named calls still work). A fix captured earlier than the stored one is rejected as `stale_capture` instead of moving the rider backwards; the client also elects a single publisher tab (Web Locks) so one rider session uploads GPS once
35. `supabase/migrations/035_tracking_throttle.sql` — failed-lookup throttle for `get_live_order_tracking`: 10 misses per (caller, phone) in 15 minutes returns a `rate_limited` sentinel instead of order data. The function is now VOLATILE and returns sentinels (`not_found` / `rate_limited`) rather than raising, so the counter commits; the tracking UI shows a dedicated message
36. `supabase/migrations/036_single_auto_dispatch_engine.sql` — one auto-dispatch creation engine: trip creation lives only in `run_auto_dispatch_db()` (pg_cron `auto-dispatch-db` every minute; the legacy HTTP pg_cron job is unscheduled). The TypeScript pass (`lib/delivery/autoDispatch.ts`) no longer clusters or creates trips — it drains the push outbox, delegates creation to the DB engine (service_role grant added here), drains again, and OSRM-optimizes new trips. Admin "Run now" uses the same engine via the `024` wrapper when no valid service key exists
37. `supabase/migrations/037_measured_performance_indexes.sql` — indexes tied to concrete hot predicates only: `orders(rider_id, status)`, `cod_ledger(rider_id) WHERE status='pending_deposit'`, and a widened open/claimed trips index (the audit found tracking-by-order-number, stop lookups, outbox drain, and eligible-rider scans already covered)
38. `supabase/migrations/038_eta_telemetry.sql` — ETA telemetry: every route (re)computation is logged to `eta_computation_log` by a trigger on `delivery_trips.route_version`, and the `eta_prediction_accuracy` view compares each completed stop's stored cumulative ETA with actual elapsed minutes since trip start (positive `error_min` = prediction was optimistic). Ops-only, no API-role access
39. `supabase/migrations/039_audit_hardening.sql` — post-audit hardening: `auto_dispatch_outbox.attempt_count`/`next_attempt_at` (+ due index) so no-rider alerts back off instead of starving newer ones, and `save_push_subscription()` (SECURITY DEFINER) which reassigns a browser push endpoint from a previous account on a shared phone. The web code falls back gracefully before `039` is applied
40. `supabase/migrations/040_rider_stats.sql` — `get_rider_stats()`: rider-only lifetime delivery count and own rating average for the rider panel, without exposing another rider's reviews
41. `supabase/migrations/041_catalog_management.sql` — advanced catalog: unlimited nested categories (`parent_id`, cycle guard, sibling-name uniqueness), category images/descriptions/featured flags, product `brand`/`tags`/image fingerprint/import batch fields, ZIP import batch + per-image entry tables with resumable progress RPCs, admin-managed storefront banners/sections, category-count RPCs, and the storefront product view recreation. Additive; existing product IDs, prices, stock, checkout, and orders are unchanged
42. `supabase/migrations/042_website_importer.sql` — website catalogue importer: source websites with optional encrypted authorized-access credentials, resumable scan/import/sync jobs with lease-based background processing, discovered category tree, products, images, attributes and variations, review selections, source → Zingo product links for safe synchronization, product gallery / variants / attributes destination tables. All admin-only with RLS; never touches customer UI. Uses `cheerio` for server-side HTML parsing, with fast paths for Shopify (`/products.json`, `/collections.json`) and WooCommerce Store API, falling back to generic sitemap/navigation crawl with JSON-LD / OpenGraph / DOM extraction. Cron entry point at `/api/cron/website-imports` protected by `CRON_SECRET`.

After applying `029`–`042`, run `supabase/smoke_checks.sql` in the SQL Editor
(read-only SELECTs) to verify constraints, RPC signatures, the single
`auto-dispatch-db` cron job, indexes, and telemetry wiring.

Run migration `009` **before** deploying the matching web build so delivery
notes and rider earnings appear immediately. The order detail page tolerates a
missing note column, but the note will not be saved until the migration runs.

Run migration `010` **before** deploying the matching web build so rider
payouts and customer timeline timestamps appear. Both are additive: without
010 the rider console shows "Pending" payouts and the order timeline simply
omits per-step times.

Run migration `011` **before** deploying the matching web build so saved
addresses, favorites, notifications, reviews, support, proof photos, and best
sellers appear. Everything is additive: without 011 those features show
"not available yet" states and proof upload stays optional — delivery,
checkout, and COD flows are unchanged.

Run migration `012` **before** deploying the matching web build so rider
availability, earnings, deposit requests, and issue reports appear. Without
012 riders stay available by default, earnings show as unavailable, and
deposit/issue submissions fail with a try-again message — dispatch, GPS, and
COD reconciliation are unchanged.

Run migrations `016`–`028` **before** deploying the matching web build, in
order. Without them the rider console simply hides trip cards (legacy
single-order claiming, pickup, GPS, and COD all keep working) and the admin
trip board (`/admin/dispatch`) shows a not-yet-applied notice; customer
tracking omits stop/ETA fields. Trips are created by admins from ready
orders in one zone (max 3 orders, delivery pins within 6 km), claimed
atomically by a rider with no other active orders, and completed stop by
stop with server-side COD amounts.

Run migrations `029`–`042` **before** deploying the matching web build, in
order. Without `030`/`031`/`033` the admin transitions, trip settlement, and
rider stop-exception actions fail with try-again messages (legacy manual
flows are unchanged); without `034` GPS ordering falls back to
sequence-only; without `036` the TypeScript HTTP pass can still create trips
on its own (the dual-engine behavior `036` removes — creation code is gone
from TS, so the route will report the missing grant until `036` is applied);
`040` adds rider stats, `041` adds the catalog tools described below, and
`042` adds the website catalogue importer described below.

**Auto-dispatch (fully automatic trips):** after `019`–`021`, set two
**server-only** environment variables in the deployment (never in client
code): `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET`. Schedule a request
every minute to `GET/POST /api/cron/auto-dispatch` with header
`Authorization: Bearer <CRON_SECRET>` — either from an external cron
(cron-job.org), Vercel Cron (Pro plan), or Supabase itself via migration
`022` (`pg_cron` + `pg_net` + Vault secret). **Simplest (recommended):**
run migration `023` instead — `pg_cron` then executes the whole pass
inside the database every minute with no HTTP call and no secrets to copy
between dashboards; push alerts queue in `auto_dispatch_outbox` and flush
the next time the TypeScript engine runs successfully (check `cron.job`
for the `auto-dispatch-db` job, `net._http_response` for `022`). The engine then, each run: expires unclaimed trips
past the settings window and splits their orders straight into the legacy
single-order pool (they are not re-batched this ready episode), batches
ready orders that waited out the window (default 5 min) into trips of 2–3
same-zone orders with nearby pins (default max spread 3.5 km, adjustable
1–6 km in Admin → Trip dispatch) and at least one eligible rider, applies
an OSRM-optimized stop order when available, and pushes only eligible
riders. A lone ready order in a quiet zone (no other available
confirmed/preparing/ready order in that zone) skips the wait window and
gets its one-time legacy pool push immediately; other lone orders keep the
legacy pool after the window. Control it from **Admin → Trip dispatch**:
on/off kill switch, timings and pin spread, "Run now", and the recent-runs
audit log. Automation ships **disabled**; turn it on from that page after
the first manual run looks right. Without the env vars or cron schedule
nothing breaks — manual trip creation and all legacy flows keep working,
and the admin board says what is missing. Review the first week's
`automation_runs` expiry/held counts plus trip claim-to-complete times
before raising the pin spread from the conservative 3.5 km default.

Run migrations `014` and `015` **before** deploying the matching web build.
Without 014, per-stop ticking stays hidden and whole-order pickup still works
as before; yesterday earnings read as ৳0. Without 015, the rider "Order
alerts" card cannot save subscriptions. Push sending also needs VAPID keys in
the deployment environment: `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (public, inlined
at build time), `VAPID_PRIVATE_KEY` (server-only secret), and optional
`VAPID_SUBJECT` (defaults to `mailto:riders@zingodelivery.local`). Generate a
pair with `npx web-push generate-vapid-keys`. The local `.env.local` holds
development keys — generate fresh keys for production. Push is sent from the
admin order actions (ready-for-pickup and rider assignment) using the admin
session, and every send is best-effort: a missing key or dead subscription
never blocks the admin action.

Run migration `008` **before** deploying the matching web build. The migration
adds `public.rider_locations` to the `supabase_realtime` publication when that
publication exists. Verify it in the SQL Editor:

```sql
SELECT schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
  AND tablename = 'rider_locations';
```

If the row is missing, add the table under **Database → Replication** (or run
`ALTER PUBLICATION supabase_realtime ADD TABLE public.rider_locations;`), then
redeploy/refresh the web app. Direct table access is granted only to
`authenticated` users and is further limited by RLS; anonymous users receive no
rider locations.

After registering your account, promote it to admin:

```sql
UPDATE public.profiles SET role = 'admin'
WHERE id = (SELECT id FROM auth.users ORDER BY created_at ASC LIMIT 1);
```

Riders are promoted from **Admin → Riders** (search by email, phone, or name)
or with SQL:

```sql
UPDATE public.profiles SET role = 'rider', is_active = true
WHERE phone = '01712345678';
```

## Order lifecycle

```text
pending → confirmed → preparing → ready_for_pickup
        → out_for_delivery → delivered
```

- Admins confirm/prepare orders, progress split fulfillment tasks
  (own stock first, then lowest-cost supplier stock), assign a rider, and
  cancel anything not delivered.
- Riders confirm pickup, then confirm delivery and collect cash.
- COD deposits are reconciled in **Admin → COD desk**; partial deposits keep
  the ledger open until the rider's handover is complete.

Stock reservation, release, delivery settlement, and COD reconciliation are
`SECURITY DEFINER` RPCs. Direct table writes cannot bypass those guards.

## Live rider tracking

One rider heartbeat serves every actively assigned delivery. The rider PWA
watches browser GPS in the foreground, suppresses tiny stationary repeats,
applies a 5-second upload cadence with bounded exponential-backoff retries, and
calls the order-independent `update_rider_location` RPC once per heartbeat. The
RPC derives the rider from `auth.uid()`, verifies an active rider profile and
active assignment, rejects stale same-session sequence numbers, upserts the
single `rider_locations` row, and fans the coordinates out to the legacy
`orders.rider_*` fields for compatibility.

The customer page first loads the authenticated
`get_live_order_tracking` snapshot, then subscribes to filtered
`rider_locations` Realtime INSERT/UPDATE events for that order's assigned
rider. A 15-second snapshot poll remains enabled as the recovery path if
Realtime is unavailable. Stale GPS is labelled as stale; the hub is only the
initial assigned-rider placement before the first real fix and is not presented
as a live rider position.

### Android verification

Use the deployed **HTTPS** origin (or `localhost` on the test device). Browser
geolocation requires a secure context, so a plain-HTTP LAN address is not a
valid production GPS test.

1. Sign in as an active rider, claim/assign an order, and open `/rider`.
2. Allow location when prompted. Confirm the panel shows coordinates,
   accuracy, fix time, tracked-order count, and a changing **Server OK** time.
3. In Supabase SQL, confirm one fresh row and increasing sequence numbers:

   ```sql
   SELECT rider_id, latitude, longitude, accuracy_meters, updated_at, sequence_number
   FROM public.rider_locations
   ORDER BY updated_at DESC
   LIMIT 5;
   ```

4. As the owning customer, open the order page and move with the rider device:
   the marker should move without a manual refresh. Repeat with a second
   active order for the same rider; both customer pages should follow the same
   heartbeat, and completing one order must not stop the other.
5. Enable airplane mode briefly, then disable it. The rider panel should show
   a retry message and resume with a new **Server OK** time; the customer page
   should resynchronise by Realtime or the 15-second poll.
6. Return to the rider page after using another app. Foreground return should
   reacquire the wake lock where supported and resume promptly.

Android browsers may pause or throttle GPS/network work in the background.
Keep the rider page open and foregrounded for guaranteed testing; do not rely
on this web PWA for guaranteed background tracking.

### Tracking troubleshooting

| Symptom | Check |
| --- | --- |
| `GPS permission denied` | Browser site settings → Location → Allow for the HTTPS origin. |
| `GPS unavailable` | HTTPS/secure context, modern browser, device Location services enabled. |
| Session expired | Sign in again; the client attempts one session refresh before reporting the failure. |
| Server OK does not advance | Active rider profile, assigned active order, network connectivity, and the exact RPC error in the browser console during development. |
| Customer updates only every 15s | Realtime publication row above, `rider_locations.updated_at` advancing, and customer ownership/RLS for the assigned order. |
| Marker says stale | Rider GPS permission/signal, foreground page state, battery/browser throttling, and the last fix time shown in the rider panel. |
| OSRM line is amber/dashed | OSRM failed or timed out; the app is showing the labelled straight-line fallback, not a road route. |

## Product status

Product visibility is driven by a small status model:

| Status | Storefront |
| --- | --- |
| `draft` | Hidden |
| `published` | Visible; automatically shows **Out of stock** when available stock is zero |
| `out_of_stock` | Visible as sold out |
| `unavailable` | Hidden |
| `discontinued` | Hidden |

Stock changes (adding, editing, or deleting inventory sources) keep a published
product's status in sync: zero available switches it to `out_of_stock`, and new
stock switches it back to `published`. The admin catalog shows the effective
status with filters and counts, so a zero-stock product never reads as live.

## Catalog management & bulk import

Apply migration `041` **before** using the new catalog screens. Without it,
the storefront keeps its previous flat layout, and the admin category,
import-studio, bulk-editor, and storefront screens show a setup banner
instead of failing. Existing products, prices, stock, checkout, and orders
are never touched by the migration.

### Category management (`/admin/categories`)

- Categories nest to any depth through `parent_id`; a database trigger and
  the server action both reject circular moves.
- Names are unique among siblings while slugs stay globally unique. Editing a
  category keeps its existing slug so storefront links do not break.
- Create, rename, move, reorder, hide, feature, and delete categories. Delete
  is blocked while a category has children or products, so products cannot be
  orphaned silently.
- Optional image uploads use the existing public `product-images` bucket under
  a `categories/` prefix.

### Automatic catalog cleanup (`/admin/catalog-cleanup`)

Supplier imports used to invent their own trees, so the same aisle could exist
as `Groceries`, `Grocesseries`, `Beverages`, `Drinks`, a shop name and several
root duplicates. The cleanup screen fixes that deterministically:

- `lib/catalog/taxonomy.ts` is the single source of truth for the curated main
  categories (Fruits & Vegetables, Beverages, Tobacco & Vape, …), including
  English/Bangla aliases and keyword matching. It runs offline; no AI key or
  network call is involved.
- `lib/catalog/cleanup.ts` builds a pure preview: which root is adopted or
  created per main aisle, which duplicate categories merge into it, which
  products are misfiled, and which duplicate products are archived.
- Applying the plan calls `adopt_main_category`, `ensure_main_category`,
  `merge_catalog_categories` and `archive_duplicate_products` from migration
  `051_catalog_taxonomy_cleanup.sql`. `merge_catalog_categories` now folds
  same-named child aisles into each other recursively (migration `058`), so
  two supplier trees that both contain the same child name cannot abort the
  cleanup with a sibling-name conflict. Every run is logged to
  `catalog_cleanup_runs`.
- Duplicate products are **archived**, not deleted: the row becomes
  `discontinued`, points at the kept product through
  `merged_into_product_id`, and its favourites, gallery images, attributes,
  variants and importer links move to the keeper. Stock is never summed, so an
  imported duplicate cannot double inventory.
- Adopted roots keep their id and slug. Merged (deleted) category slugs stop
  resolving, so run the cleanup once and then fix any external links.
- ZIP imports and website imports now canonicalise a supplier root name that
  confidently matches a main category (for example “Drinks & Beverages” →
  “Beverages”), so new imports stop creating look-alike roots.

Apply migration `051` before opening the cleanup screen; until then the page
shows a setup notice instead of failing.

### AI Bulk Import Studio (`/admin/import-studio`)

- Upload one or more ZIPs (up to 150 MB each). The ZIP filename becomes the
  default root category; nested folders map to nested categories. Matching is
  case-insensitive and can be remapped before processing.
- Files are validated by extension, ZIP structure, size, and image magic
  bytes. The private `catalog-imports` bucket is created by migration `041`;
  uploads are admin-only and never public.
- The exact ZIP SHA-256 is stored, so re-uploading the same archive is
  rejected with a link to its import history.
- Optionally drop a DeliveryHobe links file (`.txt`/`.csv`) next to the
  photos. Photos are matched by the CSV `image` column, the product id in the
  filename, the id in a folder name, an exact image fingerprint, or finally
  the product name — and the matched product's name, prices, tags and gallery
  are filled in for review. Unmatched photos fail with a clear message
  instead of guessing.
- Processing is resumable: the background cron worker (and an open admin tab,
  if any) claims a small chunk at a time, persists progress in the database,
  retries failed images, and retries resume automatically. A closed tab does
  not lose progress and no longer slows the batch down.
- Each valid image becomes one **draft** product. Duplicate photos are marked
  as duplicates instead of creating another product. SKUs use the existing
  catalog convention, and stock starts at zero with price at `৳0` as explicit
  “not set” placeholders.
- AI recognition is optional and server-only. Configure `CATALOG_AI_API_KEY`
  (required to enable it), and optionally `CATALOG_AI_BASE_URL`,
  `CATALOG_AI_MODEL` (default `gpt-4o-mini`), and `CATALOG_AI_TIMEOUT_MS`.
  Never expose these as `NEXT_PUBLIC_*`. Without a key, filenames and folder
  names still produce useful drafts; AI failures fall back the same way.
- Nothing is published automatically. Imports always stop at reviewable
  drafts.

### Bulk editor & publishing (`/admin/products/bulk`)

- Spreadsheet-style inline editing for draft name, SKU, price, description,
  stock, category, brand, tags, and image; `?batch=<id>` narrows the view to
  one import.
- Multi-select bulk price/category/stock updates and draft deletion. Stock
  edits use the existing inventory-source convention: one source is updated in
  place, zero sources get an own-warehouse source with a flagged `৳0` cost
  placeholder, and products with multiple sources are reported rather than
  guessed.
- Search, status filters, sorting, and pagination keep large catalogs usable.
- Publishing is a separate, explicitly confirmed action. Drafts are validated
  for positive price, SKU conflicts, and missing fields; each product reports
  its own success/failure and failures can be retried. Zero-stock products may
  publish as **Out of stock**; missing images/descriptions/categories are
  warnings, never invented data.
- Import batches close when their last draft is published or deleted; batch
  history remains available.

### Website catalogue importer (`/admin/catalogue/website-importer`)

Apply migrations `042` + `043` **before** using the website importer.
Without them, the importer page shows a setup banner instead of failing.

**Zero-manual setup:** run `npm run setup:website-importer` once. It
generates the local secrets, stores them as GitHub repo secrets, and
applies pending migrations. The only thing it ever asks you for is a
Supabase personal access token (created at
supabase.com/dashboard/account/tokens) — paste it once when prompted
(or press Enter to skip and do it later); the script then stores it as
the `SUPABASE_ACCESS_TOKEN` GitHub secret, and the
`apply-supabase-migrations` GitHub Action applies every future migration
automatically on push to `main`. Nothing else is ever entered by hand:
production needs no new env vars (see below).

- Enter an authorized source website URL and configure optional authorized
  access (HTTP Basic, Bearer token, or custom header). Credentials are
  encrypted with AES-256-GCM server-side. The encryption key uses
  `WEBSITE_IMPORT_SECRET_KEY` when set (minimum 32 characters), and is
  otherwise derived automatically from the already-configured
  `SUPABASE_SERVICE_ROLE_KEY` — so no new env var is needed in
  production. `npm run setup:website-importer` generates a pinned key
  into `.env.local` / GitHub secrets if you want one. Never exposed to
  the browser.
- Start a **Scan** to discover the full catalogue: nested categories, every
  product page, all product images, names, descriptions, prices, variations,
  and attributes. The scan runs in short resumable background passes; the
  admin tab polls live progress, but closing the tab does not lose progress.
- **Platform fast paths:** Shopify `/products.json` + `/collections.json`,
  WooCommerce Store API. Other sites use sitemap/navigation crawl with
  JSON-LD, OpenGraph, and DOM extraction.
- Review the discovered catalogue: tick/untick entire categories or
  individual products, map source categories to existing Zingo categories
  (or auto-create), and preview images via the SSRF-safe admin proxy.
- **Import** selected products into the database. Products land as `draft`
  by default (or `published` if price > 0 and the setting allows). Gallery
  images are copied into the `product-images` bucket; variants and
  attributes populate the new `product_variants` and `product_attributes`
  tables. Customer UI is unaffected.
- **Fully unattended DeliveryHobe:** paste a DeliveryHobe category (or
  product) link, press Scan, and close the tab. The scan finishes in the
  background, automatically queues its own import job, imports every product
  with prices, tags, images and stock, and publishes it — no review step and
  no open admin tab. Other websites still stop at review.
- **One row per supplier product:** every imported DeliveryHobe product is
  keyed (`products.source_key = deliveryhobe:<id>`, unique when set). A
  second scan, a second source, or an Import Studio ZIP that resolves to the
  same product refreshes that row (and adds the photo) instead of creating a
  copy. The key is backfilled for existing imports, including legacy
  `api:<id>` link ids.
- **Self-healing worker key:** if `SUPABASE_SERVICE_ROLE_KEY` in the deploy
  environment is missing, stale or misnamed, the worker loads a verified key
  from `website_import_settings.service_key` through the secret-gated
  `importer_runtime_config()` RPC. `.github/workflows/repair-service-key.yml`
  refreshes that stored key after migrations and every six hours, so a bad
  environment value cannot silently stop background imports again.
- **Automatic sync:** enable per-source auto-sync with a configurable
  interval. The protected cron worker (`/api/cron/website-imports`,
  triggered automatically every minute — see Cron setup below) checks
  for due sources, runs a fast scan, and
  applies changes (new products, updated prices, details, images per
  settings). Every sync run creates a full history job with event log,
  errors, and counts.
- **Cron setup (automatic):** migration `043` generates the cron secret
  inside the database (`website_import_settings`, service-role only — no
  policies, never exposed) and schedules `pg_cron` + `pg_net` to call
  `GET /api/cron/website-imports` every minute with that secret. Nothing
  to configure, no external cron service needed. If the deployed domain
  ever changes, update `site_url` in that table (default:
  `https://zingodelivery.vercel.app`). The endpoint also accepts the
  `CRON_SECRET` env var, so an external cron
  (`Authorization: Bearer <CRON_SECRET>`, every minute) keeps working as
  an alternative or fallback.
- **History & errors:** every scan, import, and sync job is listed with
  status, progress, summary, and a live event log. Failed products can be
  retried individually or in bulk.


### Storefront management (`/admin/storefront`)

- Promo banners: image, headline, optional CTA/link, active window, and order.
- Homepage sections: banner carousel, featured category spotlight, nested
  category grid, and the product catalog marker, each with visibility, title,
  subtitle, and order.
- Featured categories power the spotlight using their category image and full
  nested path. Hidden categories stay off the storefront even when featured.
- The customer homepage renders these sections in order; if none are
  configured it falls back to banners (when present), featured categories,
  the nested category grid, and the catalog. Category filtering includes every
  descendant aisle, and breadcrumbs follow the live hierarchy on the homepage
  and product pages.

### Catalog operations notes

- Server actions and API routes authenticate admins with `requireAdmin()` and
  rely on RLS; no service-role key is used or exposed.
- Images uploaded from admin forms are resized to max 800px WebP (JPEG
  fallback) in the browser, and banner uploads to max 1600px. ZIP imports
  validate magic bytes, pixel count, and file size before storing the original
  photo; the importer intentionally avoids `sharp`, which is not usable on the
  Termux/android-arm64 build environment.
- If migration `041` is missing, the storefront and existing product flows
  continue working; only the new catalog controls are gated.

## Returns & refunds

**Admin → Returns** reviews the `returns_refunds` ledger. Cancellations are
recorded automatically; customer return requests carry an optional proof photo
URL. Admins can:

- Approve with a refund amount capped at the order total
- Reject with an audit note
- Mark an approved COD refund as handed back to the customer

## Financial reports

**Admin → Reports** aggregates delivered orders over Today, 7-day, 30-day, or
custom ranges:

- Product revenue, product COGS, delivery revenue, rider cost, packaging cost
- Approved refunds and gross contribution
- Own-stock vs supplier-stock units, revenue, COGS, and gross margin

The same figures can be exported to CSV from the browser. Reports are computed
from order and fulfillment snapshots, so later price edits do not rewrite
history.

## Privacy boundary

Customers never see supplier names, shops, phones, purchase costs, or whether
stock came from own inventory or a supplier. The storefront reads only
`public_products_view`, which aggregates available stock and exposes no
sourcing columns. The rider console reads assigned orders only and never reads
fulfillment or supplier tables.

## Scripts

```bash
npm run dev     # development server
npm run build   # production build + type validation
npm run start   # serve the production build
```

## Optional customer-facing settings

- `NEXT_PUBLIC_SITE_URL` — canonical public origin used for `robots.txt`,
  `sitemap.xml`, and absolute Open Graph/Twitter image URLs (falls back to the
  request host/proto when unset).
- `NEXT_PUBLIC_SUPPORT_PHONE` / `NEXT_PUBLIC_SUPPORT_EMAIL` — optional public
  support channels shown in the footer and on `/support`. Leave unset to hide
  phone/email and rely on in-app ticket support; nothing is invented.
- Password recovery emails use Supabase Auth `resetPasswordForEmail` with the
  redirect target `/auth/callback?next=/update-password`. Add
  `<site-origin>/auth/callback` to the Supabase Auth redirect allow-list
  before enabling recovery in production.
