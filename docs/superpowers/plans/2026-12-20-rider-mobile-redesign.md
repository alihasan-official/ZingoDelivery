# Rider Mobile Mobile-First Redesign — Implementation Plan

Date: 2026-12-20
Scope: `apps/rider-mobile` (Expo SDK 57 / React Native, package `com.deliveryhobe.rider`)
Branch: `rider-mobile-redesign-2026-12-20`

## Goal

Make the rider app compact, premium and genuinely mobile-first while keeping every
Supabase RPC, RLS policy, auth flow, realtime/location behaviour and business rule
unchanged. No new migrations and no fabricated data.

## Information architecture

- Bottom tabs (persistent, 5): **Home, Map, Orders, Earnings, Profile**.
- Orders tab status chips: **Available, Accepted, Active, Completed, Cancelled**.
- Secondary screens (stack): `orders/[id]`, `earnings/deposit`, `earnings/history`,
  `settings/notifications`, `settings/location`, `notifications`.
- `(tabs)/available.tsx` and `(tabs)/active.tsx` are removed; all references move to
  `/(tabs)/orders` (with `?tab=active` / `?tab=accepted` params).

## Task list

1. `src/rider/types.ts` + `src/rider/api.ts`
   - Add `created_at` to `RiderHistoryRow`.
   - Add `loadRiderOrderHistory(riderId, limit)` reading `delivered` + `cancelled`
     orders for the signed-in rider (existing RLS: `rider_id = auth.uid()`).
   - Keep `loadRiderHistory` (delivered only) and every existing RPC contract.
2. `src/components/ui.tsx`
   - Compact `ScreenScroll` (14px gutter, 12 gap), compact `StatTile`, `EmptyState`.
   - New primitives: `Card` (flat, tonal), `ChipTabs` (scrollable status tabs),
     `CollapsibleSection`, `StickyFooter` (safe-area aware), `Skeleton` / `SkeletonCard`
     / `ListSkeleton`.
3. `src/lib/riderFlow.ts` + `src/components/WorkflowStepper.tsx`
   - 5 backend-mapped stages: Accepted → Shopping → Purchase completed → On the way →
     Delivered, derived only from `status` + `item_status`.
   - `activeOrderStage()` returns stage index, label and the single next task.
4. `src/components/OrderCard.tsx` / `TripCard.tsx`
   - Compact cards: order ID, customer/destination, nearest distance, fee/earnings,
     status, primary claim action.
5. `src/components/ActiveOrderActions.tsx`
   - Extract `useActiveOrderFlow(order)` hook (state + duplicate-safe actions).
   - `ActiveOrderActions` renders content only; hold-to-confirm buttons move to the
     order-detail sticky footer.
6. `src/components/map/TileMap.tsx`
   - Add `fill` (full-bleed map for Map tab), `panAllDirections`, `showAttribution`
     props; 44px floating controls. Keep OSM raster tiles + markers + radius ring.
7. Screens
   - `app/(tabs)/_layout.tsx`: Home, Map, Orders, Earnings, Profile.
   - `app/(tabs)/index.tsx`: compact Home (greeting, duty switch, 3 stats, active
     summary, nearby summary) fitting the first viewport.
   - `app/(tabs)/map.tsx`: full-bleed map, floating status chip, expandable bottom
     info panel with location states, radius, active work and nearby orders.
   - `app/(tabs)/orders.tsx`: status chips, claim flows (orders + trips), active trip
     panel, history (delivered + cancelled), skeletons, empty states, refresh.
   - `app/orders/[id].tsx`: compact summary, stepper, collapsible sections, sticky
     primary action (claim / hold to confirm / open trip stops).
   - `app/(tabs)/earnings.tsx`: today/week/month earnings, COD cash card, deposit &
     history links, platform fee, recent deliveries.
   - `app/earnings/deposit.tsx`: deposit form + pending requests (keyboard safe).
   - `app/earnings/history.tsx`: deliveries + deposits history tabs.
   - `app/(tabs)/profile.tsx`: compact identity header, account details, settings and
     support links, sign out.
   - `app/settings/notifications.tsx`, `app/settings/location.tsx`.
   - `app/_layout.tsx`: register new stack screens; `NotificationRouter` → Orders tab.
8. Verification
   - `npm run typecheck` in `apps/rider-mobile`.
   - Root `npm run build` (Next.js) to confirm no cross-app regression.
   - Screenshot tooling is unavailable in this environment (no adb/emulator/browser);
     layouts verified against 320–432 px widths by construction.

## Backend mapping (no invented statuses)

| UI stage | Backend source |
| --- | --- |
| Accepted | claimed/assigned order not yet `ready_for_pickup` |
| Shopping | `ready_for_pickup`, not all items `purchased` |
| Purchase completed | all items `purchased`, status not yet `out_for_delivery` |
| On the way | `out_for_delivery` |
| Delivered | `delivered` |

Actions unchanged: `claim_order_by_rider`, `claim_delivery_trip`,
`set_order_item_picked_up`, `mark_order_picked_up`, `complete_rider_delivery`,
`complete_trip_stop`, `record_trip_stop_exception`, `attach_delivery_proof`,
`cod_deposit_requests`, `platform_fee_submissions`, `rider_issue_reports`.
