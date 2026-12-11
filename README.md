# ZingoDelivery v3.0

Hybrid inventory & delivery platform for Chittagong City, Bangladesh. One
Next.js codebase serves three role-based apps:

| App | Route | Audience |
| --- | --- | --- |
| Storefront | `/` | Customers |
| Admin panel | `/admin` | Admins |
| Rider console | `/rider` | Riders |

Cash on Delivery (COD) only. Currency is BDT (`৳`).

## Stack

- Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS v3
- Supabase Postgres + Auth via `@supabase/ssr`
- OpenStreetMap + Leaflet for pinning (loaded with `next/dynamic`, `ssr: false`)
- OSRM for server-side driving distance, with a Haversine × 1.35 fallback

## Local setup

```bash
npm install
npm run dev
```

Create `.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable-or-anon-key>
# NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>   # also supported
```

Only the publishable/anon key belongs in the browser bundle. Never expose the
service-role key.

## Database migrations

Run these in the Supabase SQL Editor in order. All are idempotent.

1. `supabase/migrations/001_zingo_schema.sql` — tables, RLS, atomic order/stock
   RPCs, zones and categories seed data
2. `supabase/migrations/002_product_images_storage.sql` — product image bucket
   and admin-only storage policies
3. `supabase/migrations/003_step6_fulfillment_cod_rider.sql` — admin user search,
   rider pickup transition, COD deposit reconciliation
4. `supabase/migrations/004_product_status_visibility.sql` — sold-out products
   stay visible on the storefront and status follows live stock
5. `supabase/migrations/005_rider_dispatch_pool.sql` — rider auto-dispatch pool
   (`get_available_rider_orders`, `get_rider_my_orders`, `claim_order_by_rider`)

After registering your account, promote it to admin:

```sql
UPDATE public.profiles SET role = 'admin'
WHERE id = (SELECT id FROM auth.users ORDER BY created_at ASC LIMIT 1);
```

Riders are promoted from **Admin → Riders** (search by email, phone, or name)
or with SQL:

```sql
UPDATE public.profiles SET role = 'rider', is_active = true
WHERE phone = '01712345678';
```

## Order lifecycle

```text
pending → confirmed → preparing → ready_for_pickup
        → out_for_delivery → delivered
```

- Admins confirm/prepare orders, progress split fulfillment tasks
  (own stock first, then lowest-cost supplier stock), assign a rider, and
  cancel anything not delivered.
- Riders confirm pickup, then confirm delivery and collect cash.
- COD deposits are reconciled in **Admin → COD desk**; partial deposits keep
  the ledger open until the rider's handover is complete.

Stock reservation, release, delivery settlement, and COD reconciliation are
`SECURITY DEFINER` RPCs. Direct table writes cannot bypass those guards.

## Product status

Product visibility is driven by a small status model:

| Status | Storefront |
| --- | --- |
| `draft` | Hidden |
| `published` | Visible; automatically shows **Out of stock** when available stock is zero |
| `out_of_stock` | Visible as sold out |
| `unavailable` | Hidden |
| `discontinued` | Hidden |

Stock changes (adding, editing, or deleting inventory sources) keep a published
product's status in sync: zero available switches it to `out_of_stock`, and new
stock switches it back to `published`. The admin catalog shows the effective
status with filters and counts, so a zero-stock product never reads as live.

## Returns & refunds

**Admin → Returns** reviews the `returns_refunds` ledger. Cancellations are
recorded automatically; customer return requests carry an optional proof photo
URL. Admins can:

- Approve with a refund amount capped at the order total
- Reject with an audit note
- Mark an approved COD refund as handed back to the customer

## Financial reports

**Admin → Reports** aggregates delivered orders over Today, 7-day, 30-day, or
custom ranges:

- Product revenue, product COGS, delivery revenue, rider cost, packaging cost
- Approved refunds and gross contribution
- Own-stock vs supplier-stock units, revenue, COGS, and gross margin

The same figures can be exported to CSV from the browser. Reports are computed
from order and fulfillment snapshots, so later price edits do not rewrite
history.

## Privacy boundary

Customers never see supplier names, shops, phones, purchase costs, or whether
stock came from own inventory or a supplier. The storefront reads only
`public_products_view`, which aggregates available stock and exposes no
sourcing columns. The rider console reads assigned orders only and never reads
fulfillment or supplier tables.

## Scripts

```bash
npm run dev     # development server
npm run build   # production build + type validation
npm run start   # serve the production build
```
