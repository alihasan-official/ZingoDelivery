# ZingoDelivery Rider (Expo SDK 57 / Android)

The ZingoDelivery rider app for Chittagong: sign in with an approved rider
account, go on duty, see nearby orders placed on the Zingo website, claim and
deliver them with cash-on-delivery handling, proof photos and earnings tracking.

- App name: `ZingoDelivery Rider`
- Android package: `com.deliveryhobe.rider`
- Deep link scheme: `dhrider` (example: `dhrider://orders/<orderId>`)
- Design system: `@zingo/design-system` (rider theme: primary `#047857`, forest
  `#0B3B24`, role accent `#FBBF24`)
- Live backend: ZingoDelivery Supabase project using the public publishable key
  only — never bundle a service-role or `sb_secret_` key.
- Launcher/splash assets are generated from the original ZingoDelivery artwork
  with `node scripts/generate-zingo-mobile-assets.mjs`.

## Setup

1. `cp .env.example .env.local` and fill in `EXPO_PUBLIC_SUPABASE_URL` plus
   `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or
   `EXPO_PUBLIC_SUPABASE_ANON_KEY`, which takes precedence in `src/lib/supabase.ts`).
2. `npm install` in this directory (workspace packages resolve locally).
3. `npm run typecheck`.
4. `npm run android` or `npx expo prebuild --platform android`.
5. Sign in with a Supabase Auth account that has an active `profiles` row with
   `role = 'rider'` and `is_active = true`. Rider accounts are created and
   activated by the Zingo admin team.

Optional: `EXPO_PUBLIC_RIDER_SUPPORT_WHATSAPP` (digits with country code, e.g.
`8801XXXXXXXXX`) adds a WhatsApp support link on the Profile tab.

## What the app does

- **Account gate**: reads `profiles` for the signed-in user. Non-rider,
  deactivated, or missing profiles see an access screen instead of the tabs.
- **Home tab**: online/offline duty switch backed by `profiles.is_available`
  (same field the web rider console uses), GPS + radius status on an embedded
  OpenStreetMap surface, today's overview (earnings, completed deliveries, COD
  cash, nearby count), current work and nearby order previews. Auto-refreshes
  every 15 seconds while online or carrying active work.
- **Embedded map**: `src/components/map/TileMap.tsx` renders OpenStreetMap raster
  tiles with plain React Native primitives (no native map module or API key) and
  draws the rider, pickup/drop-off pins and the search-radius ring as native
  views, so pins stay visible when tiles are offline. Tiles use the public OSM
  server by default; set `EXPO_PUBLIC_MAP_TILE_URL` (must contain `{z}`, `{x}`,
  `{y}`) to point at a policy-approved or self-hosted tile server.
- **Proximity pool**: Zingo website orders (`pending`, `confirmed`, `preparing`,
  `ready_for_pickup` in the open pool) appear in **Orders** when the nearest
  pickup stop or drop-off pin is within the chosen radius of the rider's
  GPS position. The app calls the additive `get_nearby_rider_orders` RPC from
  `supabase/migrations/057_rider_nearby_orders.sql` when deployed, and otherwise
  falls back to `get_available_rider_orders` plus the same haversine filter on
  the device. When GPS is unavailable the rider can opt into "Show all open
  orders without GPS" as a fallback.
- **Nearby order alerts**: new nearby orders discovered while on duty trigger
  the in-app 45-second Accept/Decline offer sheet, a local notification, sound
  toggle, vibration/haptics and the `fresh` highlight. Alert behaviour is
  configurable in Profile. Declined offers are hidden from future alerts but
  stay in the pool for other riders. Alert preferences are stored in
  `expo-secure-store`.
- **Claiming**: `claim_order_by_rider` for single orders and
  `claim_delivery_trip` for multi-order trips (`get_open_trips`). Server rules
  remain authoritative (on duty, max 2 active orders, COD limit ৳5,000, no
  trip mixing).
- **Active tab**: the guided delivery workflow (Accepted → Shop items → Confirm
  pickup → Deliver & collect) with a route map. Single orders show the pickup
  checklist (`set_order_item_picked_up` / `set_pickup_stop_completed`), pickup
  readiness gating, hold-to-confirm pickup (`mark_order_picked_up`), optional
  delivery proof photo uploaded to the private `delivery-proofs` bucket and
  attached with `attach_delivery_proof`, COD cash confirmation and
  hold-to-confirm delivery (`complete_rider_delivery`). Active trips show
  sequenced stops from `get_rider_active_trip` with hold-to-confirm completion
  keys (`complete_trip_stop`) and stop issue reporting
  (`record_trip_stop_exception`: wrong pin, customer unavailable, supplier
  closed, failed).
- **Navigation and contact**: Google Maps directions/search links for stops and
  drop-offs, `tel:` links for suppliers and customers.
- **Issue reporting**: `rider_issue_reports` insert per active delivery
  (customer unavailable, wrong address, item issue, payment issue, accident,
  other) plus WhatsApp support from Profile when configured.
- **Wallet tab**: earnings and customer COD cash are shown separately. Today's
  and period earnings come from `get_rider_earnings_summary`, payouts from
  `get_rider_payouts`, and the COD ledger meter from `get_rider_my_orders` with
  a deposit request form (`cod_deposit_requests`), request history, recent
  deliveries and the rider's last 50 delivered orders from `orders`. Client-side
  validation blocks a deposit request larger than the pending COD cash or one
  that overlaps an already-pending request; admin verification remains the
  source of truth.
- **Notifications**: in-app inbox from the `notifications` table with unread
  badge in the tab header, mark-one/mark-all read, and order deep links.
- **Profile**: profile details, account/duty badges, alert toggles, radius,
  location sharing explanation, background-location enablement, notification
  inbox, support links and sign out.
- **Location tracking**: foreground watcher while on duty or carrying active
  work (`expo-location`), optional Android background location with foreground
  service (`expo-task-manager` + `expo-location` task), and
  `update_rider_location` publishing only when the rider has an active delivery
  (the RPC rejects heartbeats from riders without active work). Single-flight
  sequence numbers and a session id protect against stale uploads.

## Backend notes

- Uses only Zingo's existing live RPCs/tables; the old Phase 6A `dh_*` scaffold
  calls belong to undeployed migrations and are not used.
- `supabase/migrations/057_rider_nearby_orders.sql` adds
  `get_nearby_rider_orders(p_lat, p_lng, p_radius_km)` returning the same pool
  projection plus pickup/delivery/nearest distances. It was applied to the live
  project on 2026-12-18; the app calls it first and still keeps the identical
  client-side haversine fallback.
- There is no native remote-push token table/RPC on this backend (`push_subscriptions`
  is web-push shaped). Order alerts therefore use local notifications while the
  app is running and the in-app `notifications` inbox for admin/rider messages.
- Rider profile details (vehicle, equipment, ID documents, approval workflow)
  have no backing tables in this schema; the Profile tab shows the real
  `profiles` fields instead of inventing data.

## Verification

- `npm run typecheck` (strict TypeScript, including checked-in shared packages)
- `node scripts/validate-phase6a.mjs` and
  `node scripts/validate-phase6a1-branding.mjs` from the repository root
- `.github/workflows/build-rider-apk.yml` builds the production-signed release
  APK (`ZingoDelivery-Rider-Release.apk`, arm64-v8a + armeabi-v7a + x86_64,
  version 0.3.0 / versionCode 4, minSdk 28 / Android 9, targetSdk 36 / Android
  16) with v1+v2+v3 signatures and legacy native-library packaging.
- Android SDK levels are pinned through the `expo-build-properties` plugin in
  `app.json` (`minSdkVersion: 28`, `compileSdkVersion: 36`,
  `targetSdkVersion: 36`, `buildToolsVersion: 36.0.0`).
- Release signing requires the repository secrets `ANDROID_KEYSTORE_BASE64`,
  `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`,
  plus the repository variable `ANDROID_RELEASE_CERT_SHA256` pinning the
  production certificate fingerprint. The workflow fails if they are missing
  or if the keystore/APK certificate differs; it never falls back to debug
  signing.
- The workflow verifies archive integrity, 16 KB `zipalign`, manifest metadata,
  v1/v2/v3 signature verification, 16 KB `PT_LOAD` alignment for 64-bit native
  libraries (4 KB for 32-bit ARM), then runs
  `apps/rider-mobile/scripts/android-emulator-test.sh` across an emulator
  matrix covering Android 9 through Android 16 (API 28, 29, 30, 31, 32, 33,
  34, 35 and 36). Each job installs and launches the exact production APK and
  checks the `dhrider://` deep link. Only after the whole matrix passes does
  the workflow upload the `deliveryhobe-rider-release` artifact and publish
  release `rider-v0.3.0` with its SHA-256 and aggregated verification report.
- Android support summary: minSdk 28 (Android 9) through targetSdk 36
  (Android 16), verified on CI emulators for every API level in that range.
  Physical-device behaviour for specific OEM builds is inferred from the
  stock emulator results and has not been separately device-tested.
- Releases `rider-v0.2.0` and `rider-v0.2.1` were signed with the public
  Android debug certificate. Uninstall any older `com.deliveryhobe.rider`
  install before installing the production-signed APK; `rider-v0.2.2` and
  later builds keep the new production signing identity and can be updated in
  place.
