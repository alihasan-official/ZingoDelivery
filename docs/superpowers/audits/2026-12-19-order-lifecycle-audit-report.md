# Post-Migration Database Consistency and End-to-End Order Lifecycle Audit

**Date:** 2026-12-19
**Repository:** ZingoDelivery, `main`
**Final code commit:** `main` HEAD (includes the item-level pickup fix)
**Branch:** merged to `main` (`full-delivery-recovery-2026-12-19`)
**Production project:** Supabase `igdmsrigpymmdtbbwaih`
**Method:** read-only production SQL, repository-wide static tracing, build/typecheck, one-off regression checks. No destructive SQL, no customer/financial record modification, no database reset, no migration-history deletion.

---

## 1. Overall order workflow health assessment

**Verdict: the active main lifecycle is consistent and verified at the code/SQL level; it is not yet device-runtime verified.**

- The active checkout path uses the authoritative pricing rule: `30` BDT for `km <= 3`, `30 + 5 * (km - 3)` above 3 km, plus a fixed `5` BDT platform fee, with `free_delivery_min` waiver intact.
- The active rider path is rider-first: unassigned orders are fetched from `get_available_rider_orders()`, claimed atomically by `claim_order_by_rider(uuid)`, moved from `pending`/`confirmed` to `ready_for_pickup`, then progressed through pickup, delivery and COD settlement.
- Admin/support actions use guarded RPCs; cancelled and delivered orders cannot be reassigned.
- Four active defects were found and repaired; eight live obsolete/unsafe RPC entry points were disabled without dropping objects or touching data.
- Historical anomalies were **preserved** as required: orders created before migration 064/062 retain their old fee values, and one old delivered order lacks a map pin.

---

## 2. Complete customer-to-rider-to-admin workflow map

### Customer website
1. Cart + zone + pin → `quoteOrder()` server action (`app/checkout/quote.ts`) uses `lib/delivery/fees.ts` for the authoritative formula and free-delivery waiver.
2. `CheckoutForm` disables submit until a quote exists and a pin is selected.
3. `placeOrder()` (`app/checkout/actions.ts`) validates name, phone, address, note length, zone UUID, pin bounds and items, then calls the 9-argument `place_cod_order` RPC. The RPC reserves stock, inserts `order_items`, stores `zone_base_fee`, `distance_surcharge=0`, `platform_fee=5`, and sets `status='pending'`.
4. Promo and delivery note are attached after the order transaction; failures are now visible on the order detail page.
5. Order detail page combines authenticated snapshot reads with a fallback poll and rider-location realtime channel (`OrderTrackingHero`).

### Rider (web + Android)
1. Duty/availability gate → `get_available_rider_orders()` returns unassigned, non-trip `pending`/`confirmed`/`preparing`/`ready_for_pickup` orders with items, notes and pickup stops.
2. Android computes proximity locally with `attachDistance()` and the 10 km preference; it no longer calls the offer-gated nearby RPC.
3. `claim_order_by_rider(uuid)` locks the rider and order rows, enforces duty/trip/active-count/COD-limit checks, and updates with `rider_id IS NULL` + status guard (atomic, two riders cannot both claim).
4. Claimed order appears in `get_rider_my_orders()`; pickup stops are completed with `set_pickup_stop_completed()`.
5. `mark_order_picked_up(uuid)` moves `ready_for_pickup -> out_for_delivery`.
6. `complete_rider_delivery(uuid, numeric)` requires exact `total_payable`, then calls `settle_order_cod()` → `delivered`, `payment_status='collected_by_rider'`, `cod_ledger` entry, `platform_fee_charges`, earnings.
7. Rider submits daily `5 * delivered_count` to `platform_fee_submissions` from web dashboard or Android earnings screen.

### Admin / support
1. Admin reads live orders via RLS (`admin ALL`) and uses `set_order_status(uuid, text)` for allowed manual transitions.
2. `support_reassign_order(uuid, uuid)` blocks terminal orders and trip orders; admin `assignRider` requires `ready_for_pickup`.
3. `cancel_order_and_release_stock(uuid, text)` releases reserved stock and blocks re-entry from `delivered`/`cancelled` via role-specific guards.
4. Reports read stored `zone_base_fee + distance_surcharge` and `platform_fee_submissions`; no recalculation from obsolete settings.

---

## 3. Existing order state transition diagram

```text
pending ──rider claim──> ready_for_pickup ──mark_order_picked_up──> out_for_delivery ──complete_rider_delivery──> delivered
   │                         │                                        │
   ├─admin set_order_status─> confirmed ─> preparing ────────────────────┤
   │                         │                                        │
   └──────────────────── cancel_order_and_release_stock ───────────────┴──> cancelled

Terminal: delivered, cancelled
- support_reassign_order rejects delivered/cancelled and trip orders.
- claim_order_by_rider accepts pending/confirmed/preparing/ready_for_pickup only
  and leaves preparing/ready_for_pickup unchanged while assigning the rider.
- set_order_status is admin/merchant-only, rejects cancelled/delivered targets
  and enforces the forward transitions above.
- complete_rider_delivery is idempotent through settle_order_cod's delivered replay guard.
```

---

## 4. Critical issues discovered

| # | Issue | Status |
|---|---|---|
| 1 | Android pool used `get_nearby_rider_orders`, which production implements as the other branch's offer-gated personal-shopping RPC; pending rider-first orders could be invisible. | **Fixed** — Android now uses only `get_available_rider_orders()`; proximity is client-side. |
| 2 | Obsolete pricing engine (`calculate_delivery_fee`, `quote_delivery_pricing`, `delivery_fee_rule_snapshot`) still executable and reporting 15/km ceil from `platform_settings`. | **Fixed** — execution revoked from PUBLIC/anon/authenticated in migration 065; functions/settings preserved. |
| 3 | Conflicting 11-argument `place_cod_order` overload accepted client-supplied fees, omitted platform fee and auto-started in ready/confirmed. | **Fixed** — execution revoked; 9-argument authoritative overload untouched. |
| 4 | Broken legacy `update_rider_location` overloads write non-existent `lat/lng/heading` columns; a 4-arg variant bypasses modern eligibility. | **Fixed** — execution revoked; 8-argument overload retained. |
| 5 | Web platform-fee submission returned `void` and silently swallowed errors; Android had no submission path at all. | **Fixed** — web action returns result + UI toast; Android API/UI added. |
| 6 | Checkout redirects with `promo=failed`, but the order page did not declare or render that param. | **Fixed** — warning banner added. |
| 7 | Migration collisions: versions 059-061 on production came from `phase6a1-branding`; main's 059/060 were renumbered to 062/063. | **Documented** — no history deleted; 064/065 applied on top. |
| 8 | Historical orders show `platform_fee=0` or `distance_surcharge=30` from pre-064/062 code. | **Preserved** — financial records intentionally untouched. |
| 9 | The DB trigger `order_items_assign_merchant` rejected any order containing products from more than one merchant; checkout/quote validation also rejected `merchantIds.size > 1`. | **Fixed** — trigger relaxed in migration 066; checkout/quote now allow multiple merchants (they still reject mixing platform items with merchant items). |

---

## 5. Logical errors discovered

- `platform_settings` still contains dormant `additional_fee_per_km=15.00`, `rounding_policy='ceil'`. It no longer affects checkout because all callers of the obsolete calculators were removed or revoked; the values were left unchanged to avoid silently changing config used by other branch objects.
- Zone `per_km_rate` remains editable/displayed in admin and checkout, but active pricing is hardcoded `30 + 5*(km-3)`. This is misleading UI, not a charge error.
- Checkout quote and order placement intentionally pass `distance_km=0` per approved spec rule C2 (no pickup stops → `km=0`). The formula is correct but no distance surcharge is charged until pickup stops are modelled as an order input.
- Customer notes are attached in a separate post-order RPC; a failure leaves the order valid and now shows a visible warning. Rider still receives notes on the normal path.
- The single-merchant constraint was relaxed (migration 066), but store-preference parsing is only partially implemented: `app/checkout/stores.ts` provides `parsePreferredStoresFromNote()`, migration 067 adds `orders.preferred_store_ids` and a SQL `parse_preferred_stores()`, and migration 068 wires the parser into `attach_order_delivery_note`. Pickup-stop creation for note-referenced stores is still pending.
- Support reassignment can assign a rider while the order is still `pending`, which `get_rider_my_orders()` does not include in its active list. Admin assignment already requires `ready_for_pickup`; support flow remains a documented edge case.
- Duplicate submission idempotency: no client-generated idempotency key exists. The submit button is disabled while pending, but a replayed request could create a second order. Documented; not changed because it requires a new RPC contract/DB constraint.

---

## 6. Database and RPC errors

- Production inventory: **80 base tables, 2 views, 156 functions, 96 triggers, 184 RLS policies**.
- RLS: customer own-order SELECT, rider assigned-order SELECT, admin ALL; rider-location SELECT permits customer tracking for active assigned orders. No blocking RLS found for main claim/tracking paths.
- All orders have valid rider references (0 orphans), all order items have parents (0 orphans), no duplicate order numbers, no duplicate COD ledger rows.
- `rider_locations` has overlapping duplicate policies (two ALL, two admin SELECT); harmless but messy. Broad table grants exist, but RLS blocks non-admin direct writes.
- Triggers: status-event recording, customer notification, ready timestamp, trip-stop sync, pickup-tick sync, audit/versioning. No trigger references obsolete pricing RPCs.
- Function duplicates: `place_cod_order` had 2 signatures and `update_rider_location` had 4; obsolete signatures are now revoked from clients.

---

## 7. Financial and pricing inconsistencies

| Path | Verified behavior |
|---|---|
| Web quote (`lib/delivery/fees.ts`, `app/checkout/quote.ts`) | `30`, `30 + 5*(km-3)`, 2-decimal rounding, 5 BDT platform fee, `free_delivery_min` waiver. |
| Web/RPC placement (9-arg `place_cod_order`) | Confirmed in live DB: `30 + 5 * (v_distance - 3)`, `platform_fee=5`, `status='pending'`, no obsolete pricing call. |
| Rider/admin/customer displays | Read stored `zone_base_fee + distance_surcharge` and `platform_fee`; no recalculation. |
| ZingoDelivery module | Dormant `per_km_fee=15` and domain `perKmFee=15`; not used by main storefront checkout. |
| Zone settings / `platform_settings` | Dormant legacy fields remain; obsolete RPCs revoked. |

**No active 15 BDT/km or ceil-per-started-km pricing path remains.**

---

## 8. Rider application issues

- **Fixed:** pool now comes from the rider-first RPC; client-side 10 km filtering preserved.
- **Fixed:** platform-fee submission added to Android earnings with success/error feedback.
- Verified statically: claim uses `FOR UPDATE` plus conditional `UPDATE ... RETURNING`; two riders cannot claim the same order.
- Verified statically: assignment, pickup stops, pickup, delivery proof and COD settlement calls all use the intended RPCs.
- **Not runtime tested:** GPS accuracy, location permission denial, realtime reconnects, app restart persistence and actual claim concurrency on a device.

---

## 9. Admin dashboard issues

- Admin sees actual DB status via RLS and guarded RPCs.
- `set_order_status`, `assignRider`, `supportReassignOrder` and cancellation all validate status/role/assignment.
- Reports use stored fee components and `platform_fee_submissions`; no obsolete formula.
- Remaining: admin zone `per_km_rate` UI is stale/misleading; no destructive admin action was changed.

---

## 10. Customer website issues

- **Fixed:** promo failure banner now rendered.
- Verified: address length, Bangladeshi phone, zone UUID, pin bounds, item validation and quote-gated submit.
- Verified: post-order state is derived from DB reads; refresh does not corrupt state.
- Remaining: no idempotency key for repeated checkout submissions; network-loss behavior degrades to retry/error rather than false success.

---

## 11. Files modified

- `app/orders/[id]/page.tsx`
- `app/rider/actions.ts`
- `components/rider/RiderDispatch.tsx`
- `apps/rider-mobile/app/(tabs)/earnings.tsx`
- `apps/rider-mobile/src/rider/RiderProvider.tsx`
- `apps/rider-mobile/src/rider/api.ts`
- `supabase/migrations/065_disable_obsolete_pricing_rpcs.sql`
- `supabase/migrations/066_relax_single_merchant_constraint.sql`
- `supabase/migrations/067_add_preferred_store_ids.sql`
- `supabase/migrations/068_wire_preferred_store_ids.sql`
- `supabase/migrations/069_set_order_item_picked_up.sql`
- `components/rider/PickupItems.tsx` (new; replaces the removed stop-based `components/rider/PickupStops.tsx`)
- `apps/rider-mobile/src/components/ActiveOrderActions.tsx`
- `apps/rider-mobile/app/(tabs)/active.tsx`
- `apps/rider-mobile/app/orders/[id].tsx`
- `apps/rider-mobile/src/rider/types.ts`
- `types/database.ts`
- `app/rider/orders/[id]/page.tsx`
- `app/checkout/stores.ts`
- `docs/superpowers/plans/2026-12-19-order-lifecycle-audit-repair.md`
- `docs/superpowers/plans/2026-12-19-multi-store-shopping-and-single-merchant-relaxation.md`
- `docs/superpowers/audits/2026-12-19-order-lifecycle-audit-report.md` (this report)

---

## 12. Database migrations created

- **065_disable_obsolete_pricing_rpcs.sql** — revokes client execution on 8 conflicting/unsafe functions/overloads. Applied to production and recorded in `schema_migrations`.
- **066_relax_single_merchant_constraint.sql** — relaxes the DB trigger `order_items_assign_merchant` so orders may contain products from multiple merchants.
- **067_add_preferred_store_ids.sql** — adds `orders.preferred_store_ids uuid[]` and creates `parse_preferred_stores(text)` to parse store names/slugs from an order note.
- **068_wire_preferred_store_ids.sql** — `attach_order_delivery_note` now also stores parsed preferred store ids on the order.
- **069_set_order_item_picked_up.sql** — adds item-level pickup tracking: `set_order_item_picked_up(p_order_id, p_item_id)` marks an order item `purchased` (rider-only, assigned order, before pickup), and `get_rider_my_orders` item payloads now include `id`, `item_status`, and `purchased_at`. Applied to production and recorded in `schema_migrations`.
- Previously applied in this work: `062_platform_fee_submissions`, `063_rider_claim_pending`, `064_restore_checkout_pricing`.

---

## 13. Fixes implemented

1. Removed the obsolete offer-gated proximity RPC from Android dispatch.
2. Added Android platform-fee submission and removed silent failure from the web version.
3. Added the missing promo-failure customer notice.
4. Revoked obsolete pricing/overload/location RPC access without dropping objects or changing data.
5. Documented migration collisions, branch content drift and dormant legacy configuration.
6. Relaxed the single-merchant DB constraint so orders can mix merchants (migration 066).
7. Added store-note parsing: `app/checkout/stores.ts` (`parsePreferredStoresFromNote`) plus migration 067 (`orders.preferred_store_ids`, `parse_preferred_stores`) and migration 068 (wire parsing into `attach_order_delivery_note`).
8. Replaced the stop/store-based pickup checklist with an item-based one in both rider apps: the rider ticks each order item as collected (persisted via migration 069), pickup confirmation unlocks only when every item is collected, and navigation to the customer is shown once all items are picked. The Active tab progress now counts collected items.

---

## 14. Tests actually executed

- `node /data/data/com.termux/files/usr/tmp/opencode/zingo_lifecycle_checks.mjs` — regression groups: promo banner, platform-fee submission, obsolete RPC revocation, multi-merchant relaxation, store note parser, migration 067, migration 069 item pickup; observed RED before each fix, GREEN afterwards.
- `npx tsc --noEmit` — clean.
- `npm run build` — successful production build (exit 0).
- `apps/rider-mobile npm run typecheck` — clean.
- Read-only production SQL probes:
  - migration versions `001`–`069` contiguous (69 rows);
  - `065`–`069` recorded;
  - `set_order_item_picked_up` exists; live `get_rider_my_orders` body exposes item `id`/`item_status`/`purchased_at`;
  - privileges revoked/functions retained as intended;
  - pricing formula `30 + 5 * (v_distance - 3)` and platform fee `5` present in 9-arg `place_cod_order`;
  - rider pool includes `pending`; claim has atomic guards and transitions to `ready_for_pickup`;
  - 0 orphan riders/items, 0 duplicate order numbers/COD ledger rows.
- No automated unit/e2e suite exists in this repository; no staging device run was available.

---

## 15. Build and deployment status

| Item | Result |
|---|---|
| `npm run build` | Passed |
| `npx tsc --noEmit` | Passed |
| `apps/rider-mobile npm run typecheck` | Passed |
| Migration 065 applied to production | Passed, recorded |
| GitHub push | `5736acd` on `origin/main` |
| Apply-migrations workflow run `50459613235` | `completed / success`; “All migrations already applied. Nothing to do.” |
| Android device/runtime test | Not executed (environment limitation) |

---

## 16. Remaining unresolved issues

1. **Medium:** `platform_settings` still holds 15/ceil values; obsolete RPCs are revoked but settings were intentionally not rewritten.
2. **Medium:** 22 older migration files have branch-specific content drift; main lacks production-applied `057/059/060/061` files.
3. **Medium:** `distance_km=0` at checkout is per spec C2 until pickup stops become a first-class order input; distance surcharge is therefore not exercised by current checkout.
4. **Medium:** no checkout idempotency key; replayed submissions could duplicate orders.
5. **Low:** stale `per_km_rate` admin/checkout text; overlapping `rider_locations` RLS policies; dormant ZingoDelivery 15/km model.
6. **Untested:** real-device GPS/realtime/concurrency/network-failure behavior; automated test suite absent.
7. **Historical data:** old orders with `platform_fee=0`, obsolete surcharge, or missing pin remain unchanged by design.
8. **Medium (new):** `preferred_store_ids` is stored on orders, but pickup-stop creation for note-referenced stores is still pending; the TS parser and SQL parser are in place but the rider flow does not yet create stops from them.

---

## 17. Recommendations

1. Add an explicit pickup-stop input to checkout and pass real `distance_km` once the approved business rule for stop anchoring becomes operational.
2. Add an idempotency key to `place_cod_order` and a unique constraint before enabling retried client submissions.
3. Align or remove dormant `platform_settings` pricing fields in a separately approved corrective migration; do not change them opportunistically.
4. Port the missing `057/059/060/061` migration files into a documentation branch or reconcile branch history so Git reflects production history without rewriting it.
5. Replace `per_km_rate` UI text with the authoritative 30/5 rule or remove the unused field from admin/checkout surfaces.
6. Add automated lifecycle tests (RPC-level claim concurrency, transition guards, fee boundaries, RLS) and a staging device test run before claiming full production readiness.
