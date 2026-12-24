# Zingo Customer Android app (Phase 6A scaffold, Phase 6A.1 branded)

Expo SDK 57 / expo-router Android target for ZingoDelivery customers, styled
with the shared `@zingo/design-system` tokens and components.

- App name: `Zingo Customer`
- Android package: `com.deliveryhobe.customer` (legacy ID kept so existing installs can update)
- Deep link scheme: `dhcustomer` (example: `dhcustomer://orders/<orderId>`)
- Shared rules: `@zingodelivery/domain` (`packages/zingodelivery-domain`)
- Design system: `@zingo/design-system` (`packages/zingo-design-system`)
- Backend: Supabase via public anon/publishable key only
- Launcher/splash assets are generated from the original ZingoDelivery artwork
  with `node scripts/generate-zingo-mobile-assets.mjs` (customer uses the
  brand mint accent `#22E58A`).

## Setup

1. `cp .env.example .env.local` and fill in `EXPO_PUBLIC_SUPABASE_URL` and the
   public anon/publishable key. Never use a service-role or `sb_secret_` key.
2. `npm install` in this directory (workspace packages resolve locally).
3. `npm run typecheck` (requires installed dependencies).
4. `npm run android` or `npx expo prebuild --platform android`.

## Implemented in the shell

- Supabase client with SecureStore session storage and auto-refresh.
- Auth provider, email/password sign-in screen (provider must be enabled in
  Supabase Auth).
- Tab navigation: Home, Orders, Profile with the ZingoDelivery forest header
  lockup and Ionicons iconography.
- Own-orders list and order detail screen backed by RLS-protected
  `dh_orders`; `dhcustomer://orders/<id>` deep link target.
- Shared domain status labels and fee/COD formatting basics.

## Not implemented yet

Order creation, address picker/map, live tracking, proof upload, complaints/
feedback UI, push notifications, background location, password reset and phone
OTP. No APK/AAB has been built or device-tested in Phase 6A/6A.1.
