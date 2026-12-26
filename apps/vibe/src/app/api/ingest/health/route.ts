import { NextResponse } from "next/server";

import { NO_STORE, readTextCapped } from "@/lib/body-limit";
import { parseHealthAutoExport } from "@/lib/health-auto-export";
import { actorForIngestRequest } from "@/lib/ingest-auth";
import { extractIngestToken } from "@/lib/ingest-token";
import { upsertWorkouts } from "@/lib/vibe-store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_HEALTH_INGEST_BYTES = 10 * 1024 * 1024;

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

  const read = await readTextCapped(request, MAX_HEALTH_INGEST_BYTES);
  if (!read.ok) {
    return NextResponse.json(
      { error: read.status === 413 ? "payload too large" : "invalid json" },
      { status: read.status, headers: NO_STORE },
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(read.text);
  } catch {
    return NextResponse.json(
      { error: "invalid json" },
      { status: 400, headers: NO_STORE },
    );
  }

  const workouts = parseHealthAutoExport(payload);
  if (!workouts.length) {
    return NextResponse.json(
      {
        ok: true,
        added: 0,
        parsed: 0,
        note: "no workouts recognized",
      },
      { headers: NO_STORE },
    );
  }
  const { added } = await upsertWorkouts(actor, workouts);
  return NextResponse.json(
    {
      ok: true,
      added,
      parsed: workouts.length,
    },
    { headers: NO_STORE },
  );
}
