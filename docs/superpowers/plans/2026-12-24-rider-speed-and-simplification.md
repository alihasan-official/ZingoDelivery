# Rider Speed & Simplification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Zingo Rider app feel fast and compact (one-screen Home, virtualized list-first Orders, task-first Order detail, cheaper refresh, smooth map panning) and ship it as a signed v0.3.0 APK built by the existing GitHub Actions workflow.

**Architecture:** Split the 8-call refresh into a 6-call live tier (15 s, alerts) and a 2-call summary tier (60 s / focus / pull), skip state updates on unchanged data, move Orders to `FlatList` + bottom-sheet filter with lazy cached history keyed to a provider `deliveryVersion`, compact Home/Order-detail sections, and coalesce map panning to animation frames. No new dependencies, no backend changes.

**Tech Stack:** Expo SDK 57, React Native 0.86, React 19, TypeScript 6 (strict), `@zingo/design-system`, Supabase RPCs (unchanged), GitHub Actions release workflow.

**Spec:** `docs/superpowers/specs/2026-12-24-rider-speed-and-simplification-design.md`

## Global Constraints

- Free only; no new npm/native dependencies; `package.json` dependencies unchanged.
- No backend/SQL/RPC/RLS/auth/location/notification/deep-link/business-rule change.
- Keep 5 bottom tabs and every existing route.
- Zero `any`, zero unused variables; strict TypeScript must pass `npm run typecheck` in `apps/rider-mobile`.
- Release version: `app.json` `expo.version = "0.3.0"`, `android.versionCode = 4`; workflow literals → `versionCode='4'`, `versionName='0.3.0'`, tag `rider-v0.3.0`; signing/alignment/emulator-test mechanics untouched.
- Do not hand-edit generated `apps/rider-mobile/android/` files.
- Work directly on `main` in this session (user requested pushing and running GitHub Actions), verify before pushing.

## Review Focus

- Offline/online transitions while carrying active work: pool clears, active deliveries keep tracking and stay visible (Task 1, Task 4, Task 5).
- No GPS / denied permission / `showAllWhenNoLocation`: Home, Orders, Map still show the right state and fallback action (Task 1, Task 3, Task 4).
- New order/trip discovered on 15 s live tick while app returns to foreground: baseline logic unchanged, no false re-alerts, alerts not delayed (Task 1).
- Double-tap claim / slow network: claim buttons disable during in-flight RPC, checks stay (Task 3, Task 5).
- Sign-out / account switch mid-refresh: both tiers discarded via `dataGenerationRef`; no previous rider's data leaks (Task 1).
- Upgrade over v0.2.2: same signing key, versionCode 4 > 3, Android 15 emulator install/launch passes in CI (Task 7, Task 8).

---

### Task 1: Refresh tiers, change detection, deliveryVersion (`api.ts`, `RiderProvider.tsx`)

**Files:**
- Modify: `apps/rider-mobile/src/rider/api.ts`
- Modify: `apps/rider-mobile/src/rider/RiderProvider.tsx`
- Modify: `apps/rider-mobile/app/(tabs)/earnings.tsx` (call `refreshSummary(true)` in `useFocusEffect` so summary figures are current when the tab opens)
- Create: `apps/rider-mobile/src/rider/equality.ts`

**Interfaces:**
- Produces in `api.ts`: `type LiveSnapshot = { pool: RiderPoolOrder[]; mine: RiderMyOrdersPayload; payouts: RiderPayouts; openTrips: RiderOpenTrip[]; activeTrip: RiderTrip | null; error: string | null }`, `type SummarySnapshot = { earnings: RiderEarningsSummary; stats: RiderStats; error: string | null }`, `loadLiveSnapshot(): Promise<LiveSnapshot>` (calls `get_available_rider_orders`, `get_rider_my_orders`, `get_rider_payouts`, `get_open_trips`, `get_rider_active_trip`; keeps payout overlay + trip-order filtering + per-field error behavior), `loadSummarySnapshot(): Promise<SummarySnapshot>` (calls `get_rider_earnings_summary`, `get_rider_stats`). Keep `loadEarningsSummary`/`loadStats`/all action APIs untouched. `loadDispatchSnapshot` is replaced (update any remaining caller).
- Produces in `equality.ts`: `dataEqual(a: unknown, b: unknown): boolean` (normalized JSON signature; handles plain objects/arrays/Maps/Sets) and `sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean`.
- Produces in `RiderProvider.tsx` context: add `summaryReady: boolean`, `deliveryVersion: number`, `refreshSummary: (silent?: boolean) => Promise<void>`. `refresh(silent?: boolean)` now refreshes live + summary together (pull-to-refresh/actions); internal `runLive` handles the 15 s tick and when summary is older than 60 s also calls summary; first summary sets `summaryReady=true`; `deliveryVersion` increments when sorted ids of `mine.active` or `mine.delivered_today` change after a live snapshot (reset on `resetRiderData`).
- State setters use functional updates bailing out when `dataEqual` says unchanged (`pool`, `openTrips`, `mine`, `activeTrip`, `payouts`, `earnings`, `stats`, `notifications`); `freshIds` uses `sameSet`.

**Steps:**
- [ ] Extract the live and summary loaders in `api.ts`; keep `dataGenerationRef` guard around both results.
- [ ] Add `equality.ts` helpers; wire them into provider state updates.
- [ ] Rework provider refresh: `runLive`, `runSummary`, `refresh`, live tick with 60 s summary staleness check, single in-flight guards, `refreshing` cleared when the full refresh settles, `dataLoading` cleared on first live completion, reset logic clears `summaryReady`/`deliveryVersion`/last summary time.
- [ ] Wire `refreshSummary(true)` into Earnings tab focus.
- [ ] Run `npm run typecheck` in `apps/rider-mobile`; Expected: exit 0, no errors.
- [ ] Commit `feat(rider): split live and summary refresh tiers`.

### Task 2: Shared primitives (`ui.tsx`: bottom Sheet)

**Files:**
- Modify: `apps/rider-mobile/src/components/ui.tsx`

**Interfaces:**
- Produces: `Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode })` — RN `Modal` `transparent` `animationType="fade"`, backdrop `Pressable` calling `onClose`, panel bottom-anchored with top rounded corners, `onRequestClose={onClose}`, safe-area bottom padding, max height 70% via `useWindowDimensions`, optional ScrollView content. All existing exports unchanged.

**Steps:**
- [ ] Add `Sheet` to `ui.tsx` (imports `Modal`, `useWindowDimensions`).
- [ ] Run `npm run typecheck`; Expected: exit 0.
- [ ] Commit `feat(rider): add bottom sheet primitive`.

### Task 3: Orders list-first (`orders.tsx` + split cards + memoized rows)

**Files:**
- Create: `apps/rider-mobile/src/components/ActiveTripCard.tsx` (moved from `orders.tsx`, same visual content)
- Create: `apps/rider-mobile/src/components/HistoryRowCard.tsx` (moved from `orders.tsx`)
- Modify: `apps/rider-mobile/app/(tabs)/orders.tsx`
- Modify: `apps/rider-mobile/src/components/OrderCard.tsx`, `TripCard.tsx`, `ActiveOrderCard.tsx` (wrap export in `React.memo`)

**Interfaces:**
- Consumes: `Sheet`, `summaryReady`/`deliveryVersion` from Task 1.
- Produces: status `ChipTabs` fixed above the list; per-tab `FlatList` (`key={tab}`, `keyExtractor`, `initialNumToRender={6}`, `maxToRenderPerBatch={6}`, `windowSize={7}`, `removeClippedSubviews`, gap 10, horizontal padding 14, `refreshControl` calling `handleRefresh` = `refresh()` + force history reload); list header holds notices, location chip row (Available online), pool-type segmented (Available), and sort pill ("Nearest" / "Payout" / "Pickup") opening `Sheet` with pool type + sort; Completed/Cancelled counts omitted until history loaded; history loads via `useFocusEffect` only when such a tab is active and (never loaded || stale > 60 s || `deliveryVersion` changed) and keeps cached data; claim logic/confirmations/navigation unchanged.

**Steps:**
- [ ] Move `ActiveTripCard` + `HistoryRowCard` to their own files; wrap `OrderCard`, `TripCard`, `ActiveOrderCard` with `memo`.
- [ ] Rewrite `orders.tsx` around per-tab `FlatList`s, `Sheet` filter, lazy history cache, `useCallback` handlers, `useMemo` derived lists.
- [ ] Run `npm run typecheck`; Expected: exit 0.
- [ ] Commit `feat(rider): list-first orders with sheet filter and lazy history`.

### Task 4: Home command centre (`app/(tabs)/index.tsx`)

**Files:**
- Modify: `apps/rider-mobile/app/(tabs)/index.tsx`

**Interfaces:**
- Consumes: `summaryReady` from Task 1.
- Produces: compact header; duty hero card (online switch, radius + nearby count, GPS pill, status text — behavior identical); one earnings strip (today earnings, today count, rating; second line week earnings/deliveries; shows `—` until `summaryReady`); active card (trip or single, count + lead order, next action, opens route); nearby card (nearest order + View all, or slim empty/locked row); error notice + sync footnote at bottom; skeleton only when `loading && !lastSyncedAt`.

**Steps:**
- [ ] Rewrite `index.tsx` layout per spec sketch while keeping all handlers, accessibility labels and `ScreenHeader` behavior.
- [ ] Run `npm run typecheck`; Expected: exit 0.
- [ ] Commit `feat(rider): one-screen home command center`.

### Task 5: Task-first Order detail (`app/orders/[id].tsx`)

**Files:**
- Modify: `apps/rider-mobile/app/orders/[id].tsx`

**Interfaces:**
- Consumes: existing `useActiveOrderFlow`, `CollapsibleSection`, `TileMap`, `StickyFooter`, `ActiveOrderConfirmAction`, claim handlers — logic unchanged.
- Produces: compact summary (order number, customer/title, placed time, status badge, earning/COD tiles); progress card (stepper + next action); active primary section expanded (`PickupChecklist` + requested stores folded in before pickup; cash + contact after pickup); collapsed `Customer & drop-off` (pre-pickup), `Route map` (TileMap only mounted while open), `Proof of delivery` (when pickup done), `Report an issue` (IssueReportForm); pool detail summary/tiles/distance + `Items & stores` expanded + collapsed drop-off/map; trip + history shares compact summary/tiles; sticky footer unchanged for every variant.

**Steps:**
- [ ] Restructure `ActiveOrderDetail`, `PoolOrderDetail`, trip-order branch and `HistoryOrderDetail` into the compact sections; keep every RPC call, hold-to-confirm and navigation identical.
- [ ] Run `npm run typecheck`; Expected: exit 0.
- [ ] Commit `feat(rider): task-first order detail layout`.

### Task 6: Smooth map panning (`TileMap.tsx`, `map.tsx`)

**Files:**
- Modify: `apps/rider-mobile/src/components/map/TileMap.tsx`
- Modify: `apps/rider-mobile/app/(tabs)/map.tsx` (only if needed)

**Interfaces:**
- `TileMap` props/exports unchanged. Pan moves write latest target to a ref and schedule `requestAnimationFrame` to commit `setView` at most once per frame (cancel on unmount/release); tile image elements memoized; map screen renders expanded panel list only when expanded.

**Steps:**
- [ ] Implement rAF coalescing + memoized tile element in `TileMap.tsx`; conditionally render expanded panel content in `map.tsx`.
- [ ] Run `npm run typecheck`; Expected: exit 0.
- [ ] Commit `perf(rider): coalesce map panning and memoize tiles`.

### Task 7: Version 0.3.0 and workflow literals

**Files:**
- Modify: `apps/rider-mobile/app.json` (`"version": "0.3.0"`, `"versionCode": 4`)
- Modify: `apps/rider-mobile/package.json` (`"version": "0.3.0"`) + root `"version"` entries in `apps/rider-mobile/package-lock.json`
- Modify: `.github/workflows/build-rider-apk.yml`: `RELEASE_TAG: rider-v0.3.0`, metadata assertions `versionCode='4'` / `versionName='0.3.0'` and matching manifest checks, release notes/title version strings; mechanics unchanged
- Modify: `apps/rider-mobile/README.md` version references

**Interfaces:** none.

**Steps:**
- [ ] `grep -n "0\.2\.2\|versionCode.*3\|versionCode 3"` in the workflow/app files; update every version literal consistently.
- [ ] Run `npm run typecheck`; Expected: exit 0.
- [ ] Commit `chore(rider): bump to v0.3.0 (versionCode 4)`.

### Task 8: Verify, push, watch GitHub Actions, fix until green

**Files:** none planned (fix-ups if CI reports issues).

**Steps:**
- [ ] `cd apps/rider-mobile && npm run typecheck` → exit 0.
- [ ] Root `npm run build` → exit 0.
- [ ] `node scripts/validate-phase6a.mjs` and `node scripts/validate-phase6a1-branding.mjs` → pass (if scripts exist).
- [ ] `git push origin main`; watch `gh run list` / `gh run watch` for "Build Zingo Rider APK".
- [ ] If a job fails, read logs, fix, commit, push again; repeat until build + Android 15 emulator install test + release publish succeed; report final APK/release URL to the user.
