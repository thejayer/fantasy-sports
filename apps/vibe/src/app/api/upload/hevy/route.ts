import { NextResponse } from "next/server";

import { contentLengthOverCap, NO_STORE } from "@/lib/body-limit";
import { parseHevyWorkoutCsv } from "@/lib/hevy-csv";
import { getVibeActor } from "@/lib/session";
import { upsertWorkouts } from "@/lib/vibe-store";

export const dynamic = "force-dynamic";

const MAX_HEVY_UPLOAD_BYTES = 10 * 1024 * 1024;
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

export async function POST(request: Request) {
  const actor = await getVibeActor();
  if (!actor) {
    return NextResponse.json(
      { error: "sign in required" },
      { status: 401, headers: NO_STORE },
    );
  }
  if (
    contentLengthOverCap(
      request.headers,
      MAX_HEVY_UPLOAD_BYTES + MULTIPART_OVERHEAD_BYTES,
    )
  ) {
    return NextResponse.json(
      { error: `file too large (max ${MAX_HEVY_UPLOAD_BYTES} bytes)` },
      { status: 413, headers: NO_STORE },
    );
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "invalid multipart upload" },
      { status: 400, headers: NO_STORE },
    );
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "file required" },
      { status: 400, headers: NO_STORE },
    );
  }
  if (file.size > MAX_HEVY_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: `file too large (max ${MAX_HEVY_UPLOAD_BYTES} bytes)` },
      { status: 413, headers: NO_STORE },
    );
  }
  const text = await file.text();
  const workouts = parseHevyWorkoutCsv(text);
  const { added } = await upsertWorkouts(actor, workouts);
  return NextResponse.json(
    { ok: true, added, parsed: workouts.length },
    { headers: NO_STORE },
  );
}
