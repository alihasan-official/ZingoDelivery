import { timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { runAutoDispatch } from "@/lib/delivery/autoDispatch";
import { getPrivilegedSupabase } from "@/lib/supabase/runtimeKey";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function secretMatches(provided: string | null, expected: string): boolean {
  if (!provided) {
    return false;
  }
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  if (providedBuffer.length !== expectedBuffer.length) {
    return false;
  }
  return timingSafeEqual(providedBuffer, expectedBuffer);
}

/**
 * External-cron entry point for auto-dispatch. Creation itself is the
 * DB-native engine (run_auto_dispatch_db, pg_cron every minute,
 * migrations 023/036); this route exists for deployments that also
 * poke dispatch over HTTP. runAutoDispatch drains queued pushes,
 * delegates to that same engine (advisory-locked, so it cannot race
 * the schedule), drains again, and OSRM-optimizes new trips.
 */
async function handleAutoDispatch() {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured on the server." },
      { status: 503 },
    );
  }

  const headerStore = await headers();
  const authorization = headerStore.get("authorization") ?? "";
  const bearer = authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : null;
  const provided = bearer ?? headerStore.get("x-cron-secret");
  if (!secretMatches(provided, cronSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // An invalid environment key still builds a client that fails on first
  // use, so resolve a key that actually works (see runtimeKey.ts).
  const supabase = await getPrivilegedSupabase(cronSecret);
  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "No working Supabase server key is configured. Auto-dispatch cannot run.",
      },
      { status: 503 },
    );
  }

  const summary = await runAutoDispatch(supabase, "cron");
  return NextResponse.json(summary, {
    status: summary.status === "failed" ? 500 : 200,
  });
}

export async function GET() {
  return handleAutoDispatch();
}

export async function POST() {
  return handleAutoDispatch();
}
