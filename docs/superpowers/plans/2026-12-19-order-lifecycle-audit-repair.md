# Order Lifecycle Audit and Repair Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Trace the complete Zingo/ZingoDelivery order lifecycle across web, rider Android app, Supabase, admin, realtime and payments; repair only evidence-backed failures; verify end-to-end consistency without destructive production operations.

**Architecture:** Read-only production inspection via the Supabase Management API plus repository-wide static tracing. Repairs are minimal, grouped by domain (backend/RPC, customer web, rider web/Android, admin), with corrective SQL migrations only for approved changes. Verification is build + typecheck + read-only SQL consistency probes + code-path assertion; no destructive operations against real orders.

**Tech Stack:** Next.js 15 / React 19 / TS strict / Tailwind v3, `@supabase/ssr`, Supabase Postgres/RLS/RPCs, Leaflet + OSRM, Expo 57 rider/customer apps, GitHub Actions migration apply.

**Spec:** `docs/superpowers/specs/2026-12-19-delivery-fee-platform-fee-hub-removal-design.md`

## Global Constraints

- Never reset the production database, delete migration history, modify customer orders/financial records, or run destructive SQL automatically.
- Do not overwrite production functions without reviewing dependencies; create corrective migrations for approved changes and test before deployment.
- Preserve architecture, branding, working features and backward compatibility; no unnecessary rewrites, placeholders, duplicates or silent suppression.
- Pricing authority: 3 km included; 30 BDT base; `30 + 5 * (distance_km - 3)` above 3 km; platform fee 5 BDT; keep `free_delivery_min` waiver. Do not silently change this policy.
- No `any`, unused variables, `// TODO`, `console.error`; `npm run build` and both app typechecks must pass.
- Supabase SSR only; `getUser()`; `getAll()/setAll()`; no service-role key in client.
- Report verified vs partially verified vs untested separately; never fabricate test results.

## Review Focus

- Duplicate checkout submission / double claim / double completion must be impossible.
- Cancelled or delivered orders must never re-enter active delivery.
- Customer, rider and admin must interpret the same status string identically.
- Rider assignment must survive app restart and be visible in customer tracking.
- Fees displayed must equal fees stored; 15 BDT/km must never enter active storefront pricing.
- Network/GPS/realtime failure must degrade safely, not fabricate success or live positions.

---

### Task 1: Complete system discovery (no writes)
- [x] Step 1: Integrate migration inventory, branch-collision and production DB object reports from the parallel audits.
- [x] Step 2: Enumerate order tables/relationships, statuses, triggers, RLS, RPCs and realtime publications from production (read-only).
- [x] Step 3: Trace frontend/Android/server actions/RPC paths for every order operation.
- [x] Step 4: Save a discovery summary to the final report; no code changes.

### Task 2: Build and validate the order state machine
- [x] Step 1: Extract all status literals from `types/database.ts`, migrations and UI.
- [x] Step 2: Build the allowed/observed transition map, marking atomicity and actor (customer/rider/admin/system).
- [x] Step 3: Identify invalid, skipped, unreachable or contradictory transitions with file/RPC evidence.
- [x] Step 4: Propose corrections only where evidence proves a defect.

### Task 3: Repair evidence-backed defects
- [x] Step 1: Backend/RPC/concurrency defects first (SQL corrective migration if required, reviewed for dependencies).
- [x] Step 2: Customer web defects (checkout, confirmation, tracking, cancellation, history).
- [x] Step 3: Rider web + `apps/rider-mobile` defects (pool, claim, shopping, pickup, delivery, earnings).
- [x] Step 4: Admin defects (live state, assignment, totals, auditability).
- [x] Step 5: Commit each logically grouped change; push without force.

### Task 4: Verification
- [x] Step 1: `npx tsc --noEmit`, `npm run build`.
- [x] Step 2: `apps/rider-mobile npm run typecheck`; `apps/customer-mobile` status documented (deps missing).
- [x] Step 3: Read-only production SQL probes for orphans, duplicates, RLS, function bodies, migration versions.
- [x] Step 4: Static end-to-end journey assertion (each required step mapped to code/DB evidence).
- [x] Step 5: Record exact commands and results.

### Task 5: Final report
- [x] Step 1: Produce all 17 required sections.
- [x] Step 2: Separate verified / partially verified / untested; list blockers honestly.
