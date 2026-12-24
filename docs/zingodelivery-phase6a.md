# ZingoDelivery Phase 6A — Shared Foundation & Supabase Backend

This document records what Phase 6A implements inside the existing
ZingoDelivery repository, how the two Android application boundaries are
established, and which parts remain unimplemented or untested.

## Input note (important)

Phase 6A was requested with `deliveryhobe_phase5a`, `deliveryhobe_phase5b` and
the existing ZingoDelivery repository as inputs. The Phase 5A/5B report
directories were not present on this machine when Phase 6A started (searches of
the workspace and temporary storage found no such files). Implementation
therefore follows the explicit Phase 6A scope in the task brief, the existing
ZingoDelivery repository conventions, and the Phase 4 findings captured in the
project history. Any place where the missing Phase 5B architecture would have
made a different choice is listed under "Known gaps" below.

## Repository strategy and recoverability

- Working branch: `phase6a-foundation` (created from `main`).
- Base tag: `phase6a-base` at the original `main` commit `48c34af`.
- Pre-change backups are stored outside git in the Phase 6A output directory:
  - `backup/zingodelivery-pre-phase6a.bundle` (full git bundle)
  - `backup/zingodelivery-pre-phase6a-src.tar.gz` (source snapshot without
    `node_modules`, `.next`, `.git`)
- Existing migrations `001`–`052` were not deleted or modified.
- Existing web admin routes and tables remain in place. New ZingoDelivery tables
  use the `dh_` prefix in the `public` schema.

## Project structure

```text
ZingoDelivery/
  app/, components/, lib/, types/        Existing admin/storefront web app (preserved)
  app/admin/zingodelivery/page.tsx        New admin compatibility view for dh_orders
  lib/zingodelivery/admin.ts              Narrow adapter + shared domain labels
  packages/zingodelivery-domain/          Shared TypeScript domain package
  apps/customer-mobile/                  Expo SDK 57 customer Android target
  apps/rider-mobile/                     Expo SDK 57 rider Android target
  supabase/migrations/053..056           New ZingoDelivery migrations
  supabase/tests/zingodelivery/           Local PostgreSQL RLS/RPC test harness
  scripts/generate-zingodelivery-icons.py Placeholder icon generator
  scripts/validate-phase6a.mjs           Scaffold/config validator
```

### Shared domain package

`@zingodelivery/domain` is the single source of truth for:

- roles (`customer`, `rider`, `admin`) and role guards;
- order statuses (`pending`, `accepted`, `picked_up`, `delivered`,
  `cancelled`) and the transition table;
- delivery fee configuration and quote calculation/validation;
- rider eligibility validation;
- COD statuses, earning entry types and order money summary;
- shared error codes and `DhDomainError`.

Both mobile apps resolve it through their Metro config and TS path alias. The
admin app resolves it through the root `tsconfig.json` path alias.

The fee defaults (`base 30 BDT`, `15 BDT/km`, minimum `30 BDT`, max `50 km`,
pricing version `phase6a-v1`) are an explicit reconstruction default, not a
recovered production formula. They are mirrored in the
`dh_pricing_config` seed in migration 053.

## Supabase database foundation

Migrations (additive, idempotent, run after 052):

| Migration | Contents |
| --- | --- |
| `053_deliveryhobe_foundation.sql` | pricing config, service areas, customer profiles, customer addresses, rider profiles, rider duty, fee quotes, auto customer-profile provisioning |
| `054_deliveryhobe_orders.sql` | `dh_orders`, order validation trigger, status history, assignments/claims, pickup/delivery proofs |
| `055_deliveryhobe_finance_feedback.sql` | COD collections, rider earnings ledger, complaints, delivery feedback |
| `056_deliveryhobe_security.sql` | RLS policies for all 15 `dh_*` tables, SECURITY DEFINER RPCs, private storage buckets/policies, grants/revokes |

Key integrity rules enforced in SQL:

- New orders must start `pending`, unassigned, and must reference an active fee
  quote owned by the customer whose total matches `delivery_fee`.
- `total_collectable = delivery_fee + cod_amount`.
- Only one active assignment per order and per rider.
- Proof records require photo, signature or verified OTP.
- COD collected/deposited amounts cannot exceed expected/collected amounts.
- Feedback requires a delivered order owned by the customer.

### RPCs

- `dh_list_available_orders()` — limited-field pending pool for an approved,
  online, available rider.
- `dh_set_rider_duty(p_status, ...)` — online/offline duty toggle.
- `dh_claim_order(p_order_id)` — atomic claim with row locking, area, duty,
  active-order and COD-capacity checks.
- `dh_admin_assign_order(p_order_id, p_rider_id)` — admin assignment using the
  same eligibility checks.
- `dh_record_proof(...)` — assigned-rider pickup/delivery proof metadata.
- `dh_transition_order(p_order_id, p_target_status, p_reason)` — pickup,
  delivery and cancellation state changes with actor/ownership checks.
- `dh_admin_set_rider_approval(...)` — admin-only rider approval/suspension
  workflow; approval promotes `profiles.role` to `rider`.

### Storage

Two private buckets are created:

- `deliveryhobe-proofs` (5 MB, image/jpeg, image/png, image/webp) with path
  convention `orders/<order_id>/<filename>`. Insert/update restricted to the
  assigned approved rider (or admin); select restricted to users who can view
  the order (customer owner, assigned rider, admin).
- `deliveryhobe-documents` (10 MB, images + PDF) with path convention
  `riders/<rider_id>/<filename>`. Riders can access only their own folder;
  admins can read all; deletes are admin-only.

## Authentication configuration requirements

- Supabase Auth is used by both mobile apps through `@supabase/supabase-js`
  with the public anon/publishable key and `expo-secure-store` session storage.
- Client code refuses to start if a key begins with `sb_secret_` or includes
  `service_role`. No service-role key is present in mobile apps or committed
  `.env` files.
- Authorization is enforced by database RLS/RPCs, not only client redirects.
  The mobile `(tabs)` layout redirects unauthenticated users to `/sign-in`, but
  server-side RLS is the security boundary.
- `profiles.role` defaults to `customer` via the existing auth trigger and is
  protected by `protect_profile_role()`; ordinary users cannot self-assign
  `admin`. Rider approval similarly protects `approval_status` with a trigger
  and policy checks.
- Existing admin login continues to use the legacy web app. New admin page is
  guarded by `requireAdmin()` and RLS admin policies.

Supabase dashboard configuration still required before production use:

1. Enable Email provider (and configure SMTP if needed) for the scaffolded
   email/password sign-in.
2. For phone auth, enable Phone provider and configure an SMS provider; set
   OTP expiry and rate limits. Phone OTP UI is not implemented in Phase 6A.
3. Add redirect URLs for both apps when email confirmation / magic links /
   password recovery are added (`dhcustomer://...`, `dhrider://...` or
   universal links).
4. Apply migrations 053–056 to a **test** Supabase project first and keep
   service-role usage server-side only.
5. Generate/refresh `types/database.ts` for the `dh_*` tables before removing
   the admin compatibility adapter.

## Android scaffolds

| App | Name | Android package | Scheme | Deep link example |
| --- | --- | --- | --- | --- |
| Customer | Zingo Customer | `com.zingodelivery.customer` | `dhcustomer` | `dhcustomer://orders/<orderId>` |
| Rider | Zingo Rider | `com.zingodelivery.rider` | `dhrider` | `dhrider://orders/<orderId>` |

Both use Expo SDK 57 / expo-router (matching the original APK SDK) with
separate names, placeholder icons, navigation shells and Supabase client
configuration. The Android package IDs were later renamed to
`com.zingodelivery.customer` and `com.zingodelivery.rider`; because Android
application IDs are the install identity, existing `com.deliveryhobe.*`
installs must be uninstalled and reinstalled once. The `dhcustomer` and
`dhrider` deep-link schemes are unchanged. Rider shell includes duty toggle, available
orders list/claim, active orders, earnings ledger and profile tabs. Customer
shell includes home, own-orders list, order detail (deep-link target),
profile and sign-in.

Not implemented/claimed in Phase 6A: background location, push notifications,
full order creation flow, address picker, proof camera upload UI, tracking
map, rider route navigation, payout/withdrawal UI, complete auth UX (phone OTP,
password reset). The apps have not been compiled to APK/AAB or tested on a
device because Expo dependencies and the Android SDK/Gradle toolchain are not
installed in this environment.

## Admin compatibility

- The existing admin dashboard, storefront, API routes and migrations remain
  untouched.
- A new read-only `/admin/zingodelivery` page queries `dh_orders` and uses the
  shared domain status labels. It handles the "migrations not yet applied"
  error without breaking the existing admin.
- Admin feature migration needs (legacy `orders`, `cod_ledger`, rider panels,
  dispatch, support, settlements vs new `dh_*` tables) are listed in the
  Phase 6A `08_admin_compatibility_report.json`.

## Validation performed

See `deliveryhobe_phase6a/10_build_and_test_results.json` for exact commands
and outcomes. Summary:

- Shared domain: TypeScript typecheck, build and 7 unit tests passed.
- Admin app: `tsc --noEmit` passed; `next build` result recorded separately.
- New SQL migrations applied to a disposable local PostgreSQL 18.7 database
  with stubbed Supabase `auth`/`storage` schemas; re-applied idempotently.
- Local RLS/RPC test script passed all scenarios (cross-customer isolation,
  ineligible rider claim, non-owner completion, self-escalation/self-approval,
  COD/earnings creation, storage policies, anonymous denial).
- No production database, credentials or services were used.
- Linting: repository has no ESLint configuration/dependency, so no lint run
  was fabricated.
- Mobile apps: config validation script only; no install/typecheck/APK build.

## Known gaps

See `11_known_gaps_and_blockers.json` and `12_phase6a_completion_report.json`.
Highlights: missing Phase 5A/5B inputs, no Phase 6A admin screen for managing
ZingoDelivery orders beyond read-only list, no server-side pricing authority
beyond quote/order consistency checks, no push/background location, no mobile
device tests, generated database types not refreshed.
