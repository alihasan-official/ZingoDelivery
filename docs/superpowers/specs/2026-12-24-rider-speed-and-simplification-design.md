# Rider App — Speed, Simplicity & First-Viewport Redesign (Design)

Date: 2026-12-24
Scope: `apps/rider-mobile` (Expo SDK 57 / React Native 0.86, package `com.deliveryhobe.rider`)
Base: current `main` at v0.2.2 (`063a95c`, after the Dec 24 revert)

## Intent and why

Riders use the app one-handed on mid-range Android phones, often moving or standing at a shop counter. The current v0.2.2 app works but feels long ("scrolly") and slow:

- Home stacks a duty card, 3 stat tiles, an active card, a nearby card and a sync footnote in one scroll.
- Orders puts chips, Orders/Trips toggle, sort control, banners and the whole list inside a non-virtualized `ScrollView`.
- Order detail is ~980 lines of stacked sections with a long scroll.
- Every 15 s poll (and GPS movement / app resume) calls 8 Supabase RPCs/tables at once, then updates one context value, re-rendering every screen; Orders history re-queries on every focus.
- Map panning calls `setView` on every move event, re-rendering the tile grid per touch move.

The user picked **approach A**: fix speed + tighten Home, Orders and Order detail, keep the existing 5 bottom tabs (Home, Map, Orders, Earnings, Profile) and routes. No paid services, no new native modules, nothing that puts the Android release/install pipeline at risk.

Success: Home's useful info fits one phone screen; Orders scrolls as a virtualized list with one filter entry point; Order detail shows the next task and one primary button without long scrolling; refreshes do less work and don't re-render unchanged data; the APK is still produced by the same CI workflow and upgrades cleanly over v0.2.2.

## Goals

- **G1 Home** fits the first viewport (reference 360×640 dp, 320 dp min width) in the online-idle and active-delivery states without vertical scrolling; secondary info scrolls only as fallback.
- **G2 Orders** uses one virtualized `FlatList` per tab; sort + Orders/Trips become one bottom-sheet filter instead of rows above the list.
- **G3 Order detail**: task header + next action + primary task + sticky primary button within/near the first viewport; secondary sections collapsed by default; route-map tiles not mounted until that section is opened.
- **G4 Cheaper refresh**: poll only live data every 15 s; heavy summary data (earnings, stats) loads on start, every 60 s, on explicit pull-to-refresh, and on relevant tab focus. Skip state updates when parsed results are unchanged.
- **G5 History** loads lazily (Completed/Cancelled tab) and is cached for a short freshness window instead of re-querying on every focus.
- **G6 Lists** use `FlatList` with memoized rows and stable callbacks; Map panning re-renders smoothly (coalesced state updates, memoized tiles).
- **G7** No business-rule, RPC, RLS, auth, location-tracking, notification, deep-link or navigation change.

## Non-goals

- No backend, SQL migration, RPC or schema change.
- No new bottom tabs, routes, or navigation structure.
- No paid service, API key, map SDK, analytics or hosted UI kit.
- No new npm/native dependencies (`package.json` dependencies unchanged).
- Earnings, Profile, Notifications, Trip, Settings get only shared-primitive/perf benefits where they reuse them — no full redesign.
- No new test framework.

## Anti-goals (failure even if it technically works)

- Installing fails, signature changes, upgrade over v0.2.2 fails, or Android 9+ / 16 KB alignment / v1+v2+v3 checks regress.
- Any feature disappears: duty toggle, GPS fallback, radius, nearby alerts/offer sheet (45 s), pool/trip claiming, COD limit, pickup checklist, hold-to-confirm, proof photo, issue report, earnings/cash separation, deposit requests, notifications, deep links.
- New-order alerting gets slower (new-order detection must stay on the 15 s live tick).
- Screens stop working offline or with GPS denied.

## Constraints

- Free only: React Native core, existing `@zingo/design-system`, existing `expo-*` packages, Supabase free project, public OSM tiles, GitHub Actions free minutes.
- No new native modules → no Gradle/autolinking change; `expo prebuild --clean` output stays equivalent.
- Android install pipeline: minSdk 28 (Android 9+), ABIs armeabi-v7a + arm64-v8a + x86_64, v1+v2+v3 signing, 16 KB zipalign/alignment, Android 15 emulator install test. Workflow mechanics stay untouched except hard-coded version literals if the version is bumped.
- Local environment (Termux ARM64) has no Android emulator/adb; verification is TypeScript + Next build + the CI workflow on push. Strict typing (zero `any`).
- Base is v0.2.2 (`app.json` version 0.2.2, versionCode 3). The generated `apps/rider-mobile/android/` folder currently says 0.3.0/4 but CI regenerates it from `app.json` with `expo prebuild --clean`, so `app.json` is the source of truth.

## Approaches considered

- **A (picked): Speed pass + Home/Orders/Detail tightening, keep 5 tabs.** Reuses current components and routes; touches provider refresh logic, list rendering, map gesture, three screens. Medium size, low install risk.
- **B: Visual polish only.** New spacing/typography/cards, same polling and ScrollViews. Low risk but doesn't fix lag or long scroll; rejected.
- **C: Full restructure (3 tabs + swipe-up sheets).** Closest to Blinkit visually but changes navigation, deep links, many screens; higher regression/install-test risk; rejected.

## Design

### 1. Data refresh (`src/rider/api.ts` + `src/rider/RiderProvider.tsx`)

Split today's single 8-call snapshot into two tiers:

- **Live snapshot** (every 15 s poll, GPS-move refresh, app resume, offer detection):
  `get_available_rider_orders`, `get_rider_my_orders`, `get_rider_active_trip`, `get_rider_payouts`, `get_open_trips`, `notifications` (existing `loadNotifications`). 6 calls instead of 8. New-order detection (`knownPoolIdsRef`, `knownTripIdsRef`, offer queue, local alert) and the Trips list stay driven by this tick so order and trip alerts are never delayed, and the pool/trip baseline logic is unchanged.
- **Summary snapshot** (initial load, then at most every 60 s while online/active, and on explicit pull-to-refresh):
  `get_rider_earnings_summary`, `get_rider_stats`. 2 calls.
  Until the first summary arrives, Home/Earnings show compact skeletons/placeholders; live data (pool, active orders, active trip, open trips) renders immediately.
- Sign-out / account switch / access change discards both tiers via the existing `dataGenerationRef` guard.
- Failure handling stays per-field as today (missing summary does not blank live data); errors surface with the same notices.

**Avoid needless re-renders:**

- Small pure diff helpers (in `api.ts` or new `src/rider/diff.ts`) compare parsed live/summary results against last applied values (shallow equality on stable fields / JSON signature for small payloads) and only call `setState` when something changed. Any field whose value is unchanged keeps its previous reference; `freshIds` updates only when its contents change.
- Derive per-screen lists (`singleActive`, `acceptedOrders`, `sortedPool`, markers) with `useMemo`; memoize row components (`OrderCard`, `TripCard`, `ActiveOrderCard`, `HistoryRowCard`) with `React.memo` and pass stable `useCallback` handlers.
- Keep transient per-screen state (e.g. `claimingKey`) local to the screen as today.
- Poll only while `access === "ready"` and (`online || hasActiveWork`) as today; foreground-only polling (`AppState === "active"`) unchanged.

**Orders history:**

- Remove the `useFocusEffect` full reload. History loads only when Completed/Cancelled is selected (or arrives via `?tab=completed|cancelled`) when it is never loaded, older than 60 s, or the delivery version has changed. Pull-to-refresh forces a reload. Keep result/error/loading state; stale data stays visible while refreshing. History never runs on the 15 s tick.
- **Invalidation on completion/cancellation:** the provider derives a `deliveryVersion` that increments whenever the live snapshot's active-order or delivered-today id sets change (from `get_rider_my_orders`) and resets on sign-out/account switch. A just-completed or removed delivery therefore shows in history on the next Orders focus without waiting for the 60 s window. (My call — keeps the cache local to Orders while preserving today's "completed order appears immediately" behavior.)
- **Chip counts before history loads:** Completed/Cancelled chips omit their count (label only) until history has loaded for the session; once loaded they show the real counts and keep them cached. This avoids showing a misleading "0" while keeping history lazy. (My call.)

### 2. Shared UI primitives (`src/components/ui.tsx`)

- `ScreenScroll` stays for simple screens.
- Add a `ListScreen` helper wrapping `FlatList` with canvas background, horizontal gutter 14, gap 10, refresh control, `showsVerticalScrollIndicator={false}`, `keyboardShouldPersistTaps="handled"`, bottom padding ≥ 20, and a `ListHeaderComponent`.
- Add `Sheet` (RN `Modal`-based bottom sheet, backdrop tap + hardware back to close, safe-area bottom padding, max height ~70%) for the Orders filter. No new dependency.
- Add compact stat sizing / skeleton-row variants as needed for list-first layouts.
- Keep existing exports and props so untouched screens compile unchanged (additive only).

### 3. Home (`app/(tabs)/index.tsx`) — one-screen command centre

Reference sketch, 360 dp wide:

```
┌──────────────────────────────────────┐
│ Assalamu alaikum        [bell] [AR]  │  greeting + notif + initials
│ Rahim                                │
├──────────────────────────────────────┤
│ ● You are online          [switch]   │  hero duty card (brand forest)
│   Within 3.5 km · 6 nearby           │
│   [GPS active]  Saved to profile     │
├──────────────────────────────────────┤
│  ৳420 today     12 delivered   4.8★  │  one compact earnings strip
│  This week ৳2,150 · 47 ratings       │
├──────────────────────────────────────┤
│ ACTIVE DELIVERY                      │  only when active work exists
│ #ORD-1042 · ৳80 · Next: Pick up      │
│ Customer name · 1.2 km route Continue›│
├──────────────────────────────────────┤
│ NEARBY · 6 within 3.5 km    View all ›│
│ [store] #ORD-1043  ৳95   0.4 km away │  nearest order row
└──────────────────────────────────────┘
```

- Header stays compact (`ScreenHeader`): greeting eyebrow, first name title, zone/status subtitle, bell + initials avatar.
- Duty hero card: same online/offline switch and `setDuty` logic, GPS pill + `refreshLocation`, status text. Offline copy explains going online unlocks orders; missing GPS shows "Find GPS".
- Earnings strip: single card — today's earnings prominent + deliveries today + rating; secondary line shows week earnings/deliveries. Uses live `mine.earnings` + summary `earnings`/`stats`; shows `—`/skeleton until summary arrives. Rating math/labels unchanged.
- Active card: only when `activeTrip` or single active orders exist. Shows next action from `activeOrderStage` / `tripRemainingStops`; opens `/trip` or `/orders/[id]`. If multiple active, show count + lead order.
- Nearby card: online + pool > 0 → nearest order card + "View all (N) →" to Orders; online + none → slim "No nearby orders yet" row; offline → slim "Nearby orders locked — go online" row. Uses existing pool/radius/GPS-denied notices; long explanatory paragraphs move to Orders/Map.
- Error notice + sync footnote sit below the main cards (still in scroll as fallback, under the fold in the common case).
- Loading: skeleton of hero + strip + card only on first load with no cached data; never blocks on summary.
- All accessibility labels kept (switch role; labels with order number/earning/distance).

### 4. Orders (`app/(tabs)/orders.tsx`) — list-first

- Fixed `ScreenHeader` (title + online badge + short subtitle).
- Status `ChipTabs` (Available, Accepted, Active, Completed, Cancelled) directly under the header, outside the list, so they stay put while the list scrolls. Completed/Cancelled counts appear only after history loads (see history rules).
- One `FlatList` renders the active tab's rows:
  - **Available:** pool orders (or trips when pool type = Trips) via memoized `OrderCard`/`TripCard`.
  - **Accepted:** `ActiveOrderCard` list.
  - **Active:** `ActiveTripCard` (if any) + single active `ActiveOrderCard`s.
  - **Completed / Cancelled:** `HistoryRowCard` list (lazy loaded per history rules).
- List header (`ListHeaderComponent`, scrolls with content): error/action notices, slim location chip row when online on Available (`Searching 3.5 km around you` + `Find GPS` when missing + `Map` link), and one compact controls row: `[Orders | Trips]` segmented (Available only) + `Filter/Sort` pill showing e.g. "Nearest". Tapping the pill opens the bottom `Sheet`:
  - Pool type: Orders / Trips (Available only)
  - Sort by: Nearest / Payout / Pickup (Orders only)
  - "Done" closes; values persist in screen state for the session. Defaults: Orders + Nearest (current defaults).
- Empty/loading/error states: same wording/actions as today, compacted; skeleton shows 2–3 compact card rows. Keep `Map` shortcut and widen-radius hint.
- Claim confirmations/Alerts, `claimOrder`, `claimTrip`, `claimingKey`, `actionError`, refresh behavior and navigation stay identical.
- FlatList config: `keyExtractor` by id, `initialNumToRender={6}`, `maxToRenderPerBatch={6}`, `windowSize={7}`, `removeClippedSubviews`, `ItemSeparatorComponent` gap 10, `contentContainerStyle` horizontal padding 14. Rows `React.memo`ed; handlers stable via `useCallback`; pass booleans (`claiming`, `fresh`, `claimDisabled`) so unrelated rows don't re-render.

### 5. Order detail (`app/orders/[id].tsx`)

Keep the native stack header (title "Delivery details", dark forest) as the back affordance.

**Active single order (task-first):**

1. Summary block: order number eyebrow, customer name title, placed time; status badge; 2 compact tiles (Rider earning, Cash to collect COD) or one combined card.
2. Progress card: `WorkflowStepper` + the "Next · label" action banner.
3. Primary task expanded at top:
   - Before pickup done: "Shopping list & checklist" (`PickupChecklist`) expanded; requested-stores list folded into this section (no near-duplicate section).
   - After pickup done: "Cash & delivery" (`DeliveryCashCard` + `DeliveryContactCard`) expanded so handover info is immediate.
4. Collapsed secondary sections (default collapsed):
   - `Customer & drop-off` (contact card) — before pickup; after pickup contact lives in the open section.
   - `Route map` — mounts `TileMap` only when expanded (conditional render), removing default tile downloads.
   - `Proof of delivery` — conditional on pickup done as today.
   - `Report an issue` — `IssueReportForm` inside a collapsed section.
5. Sticky footer: `ActiveOrderConfirmAction` unchanged (hold-to-confirm pickup / deliver & cash confirm). `useActiveOrderFlow` logic unchanged.

**Available pool order:** summary (order number, "Nearby order", status, placed time), earnings/COD tiles, distance strip; `Items & stores` (pickup stops + shopping list) first; `Customer & drop-off` (address hidden until claim, preview map link) and `Map preview` (mount map only when expanded) collapsed; sticky footer claim / go-online unchanged.

**Trip order + history order:** same compact header/tiles using the shared block; keep trip notice and "Open trip stop list" footer; no behavior change. History detail stays two tiles + drop-off card.

- Loading / not-found states keep current logic (pool → active → trip → history lookup). Skeleton matches the compact layout.

### 6. Map (`src/components/map/TileMap.tsx` + `app/(tabs)/map.tsx`)

- Keep OSM raster tiles, marker kinds/colors, radius ring, zoom limits, `MAX_TILES`, attribution, props and all states.
- Panning: coalesce gesture moves so state commits at most once per animation frame (latest target in a ref, `requestAnimationFrame` schedule; skip if unchanged), and memoize tile elements (`React.memo`) so a move only recalculates positions. No new native dependency (no gesture-handler/reanimated).
- Reduce overdraw: keep `MAX_TILES` cap; fixed-size tile views; no shadow/elevation on tiles.
- Map screen: keep markers `useMemo`; keep floating top chips and bottom panel; render expanded panel list content only when expanded.
- Verify zoom/recenter still work and `PanResponder` release/terminate clears the gesture ref.

### 7. Release and compatibility (my calls — check these)

- **Version bump:** `app.json` → `expo.version: "0.3.0"`, `android.versionCode: 4`. Required so the APK installs as an upgrade over v0.2.2 (same signing key, higher versionCode); otherwise Android rejects the upgrade.
- **Workflow hard-coded version strings:** `.github/workflows/build-rider-apk.yml` asserts `versionCode='3'` / `versionName='0.2.2'` and uses release tag `rider-v0.2.2` plus notes text. Update only those literals to `4` / `0.3.0` / `rider-v0.3.0` (and README version lines). Signing, alignment, verification, emulator test and publication mechanics unchanged.
- **No push during implementation:** push to `main` triggers the APK build + release publication. Keep work local on a branch/commit; the human decides when to push/release.
- **`android/` folder:** generated; not hand-edited (CI runs `prebuild --clean`). Leave as-is.

### 8. Verification

- `npm run typecheck` in `apps/rider-mobile` (strict; zero `any`/unused vars).
- Root `npm run build` (Next.js) to confirm no cross-app breakage.
- Root branding validators from the README (`node scripts/validate-phase6a.mjs`, `node scripts/validate-phase6a1-branding.mjs`) if present and quick.
- No device/emulator locally; visual proof comes from CI's Android 15 emulator launch after the human pushes. Before that, verify layout math against 320–432 dp widths by inspection (fixed paddings, flexShrink/numberOfLines on text, no horizontal overflow).
- On push, CI must still pass: typecheck → prebuild → signed APK (v1+v2+v3) → 16 KB alignment → metadata assertions → Android 15 install/launch → release publish (`rider-v0.3.0`).

## What's left to the builder

- Exact component decomposition; what goes in `ui.tsx` vs new files.
- How snapshot equality is computed (helper placement, fields compared).
- Exact spacing/type scale within existing tokens; FlatList tuning numbers.
- Copy tightening within existing meaning (must not remove required safety/COD/GPS disclosures).
- Implementation order: primitives → provider/api split → Orders list → Home → Detail → Map → version/workflow strings.
