# DeliveryHobe Customer Android app (Phase 6A scaffold)

Expo SDK 57 / expo-router Android target for customers.

- App name: `DeliveryHobe Customer`
- Android package: `com.deliveryhobe.customer`
- Deep link scheme: `dhcustomer` (example: `dhcustomer://orders/<orderId>`)
- Shared rules: `@deliveryhobe/domain` (`packages/deliveryhobe-domain`)
- Backend: Supabase via public anon/publishable key only

## Setup

1. `cp .env.example .env.local` and fill in `EXPO_PUBLIC_SUPABASE_URL` and the
   public anon/publishable key. Never use a service-role or `sb_secret_` key.
2. `npm install` in this directory.
3. `npm run typecheck` (requires installed dependencies).
4. `npm run android` or `npx expo prebuild --platform android`.

## Implemented in the shell

- Supabase client with SecureStore session storage and auto-refresh.
- Auth provider, email/password sign-in screen (provider must be enabled in
  Supabase Auth).
- Tab navigation: Home, Orders, Profile.
- Own-orders list and order detail screen backed by RLS-protected
  `dh_orders`; `dhcustomer://orders/<id>` deep link target.
- Shared domain status labels and fee/COD formatting basics.

## Not implemented yet

Order creation, address picker/map, live tracking, proof upload, complaints/
feedback UI, push notifications, background location, password reset and phone
OTP. No APK/AAB has been built or device-tested in Phase 6A.
