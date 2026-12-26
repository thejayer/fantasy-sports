import { createHash, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

import { SJ_SNAPSHOTS_CACHE_TAG } from "@/lib/cache-tags";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" } as const;

function secureEquals(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Explicit snapshot-cache invalidation for sj-sync / operators.
 *
 * Auth: `Authorization: Bearer $SJ_REVALIDATE_SECRET`. When the secret is
 * unset, the route returns 503 so a misconfigured webhook fails loudly
 * instead of becoming an open purge endpoint.
 *
 * Best-effort from sync: see `sj.sync.notify_hub_revalidate`. TTL on
 * `unstable_cache` still bounds staleness across Cloud Run instances.
 */
export async function POST(request: Request) {
  const secret = process.env.SJ_REVALIDATE_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "SJ_REVALIDATE_SECRET is not configured" },
      { status: 503, headers: NO_STORE },
    );
  }

  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secureEquals(header, expected)) {
    return NextResponse.json(
      { ok: false, error: "unauthorized" },
      { status: 401, headers: NO_STORE },
    );
  }

  // Next.js 16+: second arg is cacheLife profile ("max" = stale-while-revalidate).
  revalidateTag(SJ_SNAPSHOTS_CACHE_TAG, "max");
  return NextResponse.json(
    {
      ok: true,
      revalidated: true,
      tag: SJ_SNAPSHOTS_CACHE_TAG,
    },
    { headers: NO_STORE },
  );
}
