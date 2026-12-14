import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth/require-admin";
import { detectImageType } from "@/lib/catalog/imageType";
import { WebsiteFetcher } from "@/lib/website-import/fetch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PREVIEW_BYTES = 8 * 1024 * 1024;

/**
 * Admin-only preview proxy. It re-uses the importer's SSRF-safe fetcher, so a
 * pasted remote image URL can never reach localhost/private networks and only
 * real JPEG/PNG/WebP bytes are returned (no HTML or SVG can execute in the
 * admin origin).
 */
export async function GET(request: Request) {
  await requireAdmin();

  const raw = new URL(request.url).searchParams.get("url")?.trim() ?? "";
  if (!raw) {
    return NextResponse.json({ error: "An image URL is required." }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return NextResponse.json({ error: "Invalid image URL." }, { status: 400 });
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return NextResponse.json(
      { error: "Only http:// and https:// images are supported." },
      { status: 400 },
    );
  }

  const fetcher = new WebsiteFetcher({
    sourceUrl: parsed.origin,
    auth: {
      type: "none",
      username: null,
      headerName: null,
      secret: null,
    },
    respectRobots: false,
    delayMs: 0,
    timeoutMs: 12_000,
  });

  try {
    const fetched = await fetcher.fetchImage(parsed.toString(), MAX_PREVIEW_BYTES);
    const type = detectImageType(fetched.bytes);
    if (!type) {
      return NextResponse.json(
        { error: "The URL did not return a supported image." },
        { status: 415 },
      );
    }

    return new NextResponse(Buffer.from(fetched.bytes), {
      status: 200,
      headers: {
        "content-type": type.mime,
        "content-length": String(fetched.bytes.byteLength),
        "cache-control": "private, max-age=3600",
        "x-content-type-options": "nosniff",
        "content-disposition": "inline",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "The image could not be loaded." },
      { status: 502 },
    );
  }
}
