import { timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { runAutoDispatch } from "@/lib/delivery/autoDispatch";
import { getServiceSupabase } from "@/lib/supabase/service";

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

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "SUPABASE_SERVICE_ROLE_KEY is not configured on the server. Auto-dispatch cannot run.",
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
