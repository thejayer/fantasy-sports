import { NextResponse } from "next/server";

import { parseAgentRunsPayload } from "@/lib/agents";
import { NO_STORE, readTextCapped } from "@/lib/body-limit";
import { actorForIngestRequest } from "@/lib/ingest-auth";
import { extractIngestToken } from "@/lib/ingest-token";
import { upsertAgentRuns } from "@/lib/vibe-store";

export const dynamic = "force-dynamic";

const MAX_AGENTS_INGEST_BYTES = 2 * 1024 * 1024;

export async function POST(request: Request) {
  if (!extractIngestToken(request)) {
    return NextResponse.json(
      { error: "ingest token required" },
      { status: 401, headers: NO_STORE },
    );
  }
  const actor = await actorForIngestRequest(request);
  if (!actor) {
    return NextResponse.json(
      { error: "invalid ingest token" },
      { status: 401, headers: NO_STORE },
    );
  }

  const read = await readTextCapped(request, MAX_AGENTS_INGEST_BYTES);
  if (!read.ok) {
    return NextResponse.json(
      { error: read.status === 413 ? "payload too large" : "invalid body" },
      { status: read.status, headers: NO_STORE },
    );
  }

  let payload: unknown;
  const contentType = request.headers.get("content-type") || "";
  try {
    if (contentType.includes("text/") || contentType.includes("csv")) {
      payload = read.text;
    } else {
      payload = JSON.parse(read.text);
    }
  } catch {
    return NextResponse.json(
      { error: "invalid body" },
      { status: 400, headers: NO_STORE },
    );
  }

  const runs = parseAgentRunsPayload(payload);
  const { added } = await upsertAgentRuns(actor, runs);
  return NextResponse.json(
    {
      ok: true,
      added,
      parsed: runs.length,
      beta: true,
    },
    { headers: NO_STORE },
  );
}
