# DeliveryHobe Rider Android app (Phase 6A scaffold)

Expo SDK 57 / expo-router Android target for delivery riders.

- App name: `DeliveryHobe Rider`
- Android package: `com.deliveryhobe.rider`
- Deep link scheme: `dhrider` (example: `dhrider://orders/<orderId>`)
- Shared rules: `@deliveryhobe/domain` (`packages/deliveryhobe-domain`)
- Backend: Supabase via public anon/publishable key only

## Setup

1. `cp .env.example .env.local` and fill in `EXPO_PUBLIC_SUPABASE_URL` and the
   public anon/publishable key. Never use a service-role or `sb_secret_` key.
2. `npm install` in this directory.
3. `npm run typecheck` (requires installed dependencies).
4. `npm run android` or `npx expo prebuild --platform android`.
5. An administrator must approve the rider profile
   (`dh_admin_set_rider_approval`) before the rider can go online or claim
   orders.

## Implemented in the shell

- Supabase client with SecureStore session storage and auto-refresh.
- Auth provider and email/password sign-in screen.
- Tabs: Duty, Available, Active, Earnings, Profile.
- Duty online/offline toggle calling `dh_set_rider_duty`.
- Available order pool via `dh_list_available_orders` and claim via
  `dh_claim_order` (database enforces eligibility and non-owner rules).
- Active orders list, earnings ledger list, order detail screen and
  `dhrider://orders/<id>` deep link target.

## Not implemented yet

Pickup/delivery proof capture UI (RPCs exist: `dh_record_proof`,
`dh_transition_order`), background location/foreground service, push
notifications, route map/navigation, payout/withdrawal flows, phone OTP and
password reset. No APK/AAB has been built or device-tested in Phase 6A.
