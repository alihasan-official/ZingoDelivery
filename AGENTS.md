# ZingoDelivery — Engineering & Business Rules

You are building "ZingoDelivery" (Version 3.0), a Hybrid Inventory & Delivery Platform for Chittagong City, Bangladesh.
Working environment: Android Termux CLI (ARM64). Run shell commands (`npm install`, `npm run build`, `git`) directly to verify everything works before finishing a turn.

## 1. Strict Tech Stack & Next.js 15 Rules
- Pin Next.js 15 (`"next": "^15.5.0"`), React 19, TypeScript (strict), Tailwind CSS v3, and `lucide-react`. Keep standard `middleware.ts` at root (do NOT use Next.js 16 `proxy.ts`).
- ALWAYS `await cookies()`, `await headers()`, `await params`, and `await searchParams` in Server Components, Server Actions, and Route Handlers.
- Set `images: { unoptimized: true }` in `next.config.ts`.
- Use system sans font stack in `app/layout.tsx` (never fetch Google Fonts at build time).

## 2. Supabase SSR & Security Rules
- ONLY use `@supabase/ssr` and `@supabase/supabase-js`. NEVER use `@supabase/auth-helpers-nextjs`.
- Use `getAll()` and `setAll()` cookie handlers in server/middleware clients.
- ALWAYS verify auth on the server with `supabase.auth.getUser()`, NEVER `getSession()`.
- Support BOTH `process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY` and `process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` via fallback.
- NEVER import or expose `SUPABASE_SERVICE_ROLE_KEY` in client components.

## 3. Zero-API-Key Maps & Distance (OpenStreetMap + OSRM)
- Load `leaflet` ONLY via `next/dynamic(..., { ssr: false })` so SSR never throws `window is not defined`.
- Use custom SVG `L.divIcon` markers (never default Leaflet PNGs).
- Calculate driving distance server-side via OSRM (`https://router.project-osrm.org/route/v1/driving/...`) with a 3.5s `AbortController` timeout and `User-Agent: ZingoDelivery-CTG/1.0`. On timeout or non-200 response, fall back to Haversine distance multiplied by `1.35`.

## 4. Core Business & Privacy Rules
- Three role-based apps in one codebase: Customer Storefront (`/`), Admin Panel (`/admin`), Rider PWA (`/rider`).
- Customers must NEVER see Supplier Names, Shop Names, Supplier Phones, Purchase Costs, or Own vs. Supplier stock sources in UI, API responses, or client bundles.
- Payment: Cash on Delivery (COD) ONLY. Currency: BDT (`৳`).
- Zero `any` types, zero unused variables, zero `// TODO` placeholders. Always run `npm run build` and fix all errors before finishing.

## 5. Live GPS Tracking Rules
- Use ONE order-independent `update_rider_location` heartbeat per rider. The RPC must derive identity from `auth.uid()`, never accept a rider ID from the client, verify an active rider assignment, and upsert the single `rider_locations` row. Do not restore per-order RPC fan-out from the client.
- Keep `orders.rider_lat` / `rider_lng` / `rider_location_updated_at` as compatibility fan-out only; `rider_locations` is the source for active-order snapshots.
- Customer Realtime subscriptions must be filtered to the `rider_id` returned by the authenticated `get_live_order_tracking` snapshot. Never subscribe to all rider locations or infer the rider from a geographic bounding box.
- Preserve the 15-second customer polling fallback, single-flight rider uploads, stale-sequence protection, restrictive `rider_locations` RLS, and the `supabase_realtime` publication check documented in `README.md`.
- Browser GPS is foreground-only on Android: require HTTPS/secure context, show permission and server-acknowledgement diagnostics, and never claim guaranteed background tracking or present stale/hub fallback positions as live.
