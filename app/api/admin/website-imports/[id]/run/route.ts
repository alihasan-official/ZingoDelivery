import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid } from "@/lib/forms/parse";
import { toWebsiteJobView } from "@/lib/website-import/adminTypes";
import { runWebsiteImportJob } from "@/lib/website-import/jobRunner";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid import job id." }, { status: 400 });
  }

  const { supabase } = await requireAdmin();
  const result = await runWebsiteImportJob(supabase, id, {
    budgetMs: 28_000,
    trigger: "admin",
  });

  return NextResponse.json(
    {
      error: result.error,
      claimed: result.claimed,
      job: result.job ? toWebsiteJobView(result.job) : null,
    },
    { status: result.error && !result.claimed ? 500 : 200 },
  );
}
