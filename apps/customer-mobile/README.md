# Zingo Customer Android app

Expo SDK 57 / expo-router Android target for ZingoDelivery customers, styled with
the shared `@zingo/design-system` iOS-inspired mobile primitives.

- App name: `Zingo Customer`
- Version: `0.2.0` (versionCode `2`)
- Android package: `com.zingodelivery.customer`
- Deep link scheme: `dhcustomer` (example: `dhcustomer://orders/<orderId>`)
- Shared rules: `@zingodelivery/domain` (`packages/zingodelivery-domain`)
- Design system: `@zingo/design-system` (`packages/zingo-design-system`)
- Backend: Supabase via public anon/publishable key only
- Launcher/splash assets are generated from the original ZingoDelivery artwork
  with `node scripts/generate-zingo-mobile-assets.mjs` (customer uses the
  brand mint accent `#22E58A`).

> **Upgrading from `com.deliveryhobe.customer`:** the Android application ID
> changed to `com.zingodelivery.customer`. Android treats this as a new app, so
> uninstall the old customer app before installing `0.2.0`. Session data is not
> migrated; sign in again after installing.

## Setup

1. `cp .env.example .env.local` and fill in `EXPO_PUBLIC_SUPABASE_URL` and the
   public anon/publishable key. Never use a service-role or `sb_secret_` key.
2. Optionally set `EXPO_PUBLIC_WEB_URL` to the deployed web origin so the app
   can call `/api/geo/route` and `/api/geo/search` with the signed-in Supabase
   Bearer token. Without it (or when offline) route estimates fall back to a
   local Haversine road-distance estimate and address search asks for manual
   coordinates.
3. `npm install` in this directory (workspace packages resolve locally).
4. `npm run typecheck` (requires installed dependencies).
5. `npm run android` or `npx expo prebuild --platform android`.

## What the app does

- **Authentication**: email/password sign-in and customer self sign-up with
  full name and optional phone stored in Supabase user metadata. Sessions are
  persisted with SecureStore and refreshed automatically.
- **Home**: greeting, active-delivery card, quick actions, rolling stats and
  recent deliveries with pull-to-refresh.
- **New delivery**: pick saved pickup and drop-off addresses, package category,
  description, optional weight, cash-on-delivery amount (up to ৳5,000) and
  rider notes. Distance comes from `/api/geo/route` when configured (OSRM) or a
  local Haversine road estimate, the fee is calculated from active
  `dh_pricing_config` using `@zingodelivery/domain`, and booking writes an
  active `dh_fee_quotes` row followed by a `pending` COD `dh_orders` row. The
  database enforces quote/order totals and service-area rules.
- **Orders**: segmented All / Active / Completed list and order detail with
  status timeline, route, package and payment breakdown, live activity log,
  `dh_transition_order` cancellation for pending/accepted orders, and
  `dh_feedback` star ratings for delivered orders.
- **Addresses**: saved addresses with add/edit/delete/default flows, optional
  place search via `/api/geo/search`, and active service-area detection.
- **Profile**: edit full name, phone and preferred language in
  `dh_customer_profiles`, app identity details and sign out.
- **Help & support**: submit `dh_complaints` (late delivery, damaged item,
  rider behaviour, payment, other) linked to an owned order and review request
  statuses.

## Notes

- Payments are cash on delivery only in this build.
- The database RLS policies and RPCs are the security boundary; client-side
  checks are for UX. Historical `dh_*` migrations 053–056 are unchanged.
- Live rider tracking map, push notifications, password reset and phone OTP
  are not implemented.
