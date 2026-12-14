import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth/require-admin";
import { processImportBatch } from "@/lib/catalog/importWorker";

export const runtime = "nodejs";
export const maxDuration = 60;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const { supabase } = await requireAdmin();

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Expected a JSON body." },
      { status: 400 },
    );
  }

  const batchId =
    payload && typeof payload === "object" && "batchId" in payload
      ? String((payload as { batchId?: unknown }).batchId ?? "")
      : "";

  if (!UUID_PATTERN.test(batchId)) {
    return NextResponse.json(
      { error: "Invalid import batch id." },
      { status: 400 },
    );
  }

  const result = await processImportBatch(supabase, batchId);

  if (result.error && !result.progress) {
    return NextResponse.json(
      { error: result.error, progress: null },
      { status: 500 },
    );
  }

  return NextResponse.json({
    error: result.error,
    progress: result.progress,
  });
}
