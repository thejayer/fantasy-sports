import { NextResponse } from "next/server";

import {
  FitnessConflictError,
  ensureAthleteDocument,
  saveAthleteSlices,
} from "@/lib/fitness-store";
import { getFitnessActor } from "@/lib/session";
import { storagePrefixForEmail } from "@/lib/user-key";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" } as const;
const MAX_ME_BODY_BYTES = 5 * 1024 * 1024;

function jsonNoStore(payload: unknown, status = 200) {
  return NextResponse.json(payload, { status, headers: NO_STORE });
}

function unauthorized() {
  return jsonNoStore({ error: "sign in required" }, 401);
}

async function readTextCapped(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; status: 400 | 413 }> {
  const declared = request.headers.get("content-length");
  if (declared !== null) {
    const parsed = Number(declared);
    if (Number.isFinite(parsed) && parsed > maxBytes) {
      return { ok: false, status: 413 };
    }
  }
  if (!request.body) return { ok: true, text: "" };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400 };
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return {
      ok: true,
      text: new TextDecoder("utf-8", { fatal: true }).decode(merged),
    };
  } catch {
    return { ok: false, status: 400 };
  }
}

function publicUser(actor: {
  email: string;
  name: string;
  image: string | null;
}) {
  return {
    email: actor.email,
    name: actor.name,
    image: actor.image,
  };
}

/** Current member's profile + training log. Path is derived from the session. */
export async function GET() {
  const actor = await getFitnessActor();
  if (!actor) return unauthorized();
  const document = await ensureAthleteDocument(actor);
  return jsonNoStore({
    user: publicUser(actor),
    storagePrefix: storagePrefixForEmail(actor.email),
    document,
  });
}

/**
 * Replace this member's slices. `email` / `userId` in the body are ignored —
 * isolation is the session, not the payload.
 */
export async function PUT(request: Request) {
  const actor = await getFitnessActor();
  if (!actor) return unauthorized();

  const read = await readTextCapped(request, MAX_ME_BODY_BYTES);
  if (!read.ok) {
    return jsonNoStore(
      { error: read.status === 413 ? "payload too large" : "invalid json" },
      read.status,
    );
  }

  let body: { slices?: unknown; migrate?: unknown } = {};
  try {
    body = JSON.parse(read.text) as { slices?: unknown; migrate?: unknown };
  } catch {
    return jsonNoStore({ error: "invalid json" }, 400);
  }

  try {
    const document = await saveAthleteSlices(actor, body.slices, {
      migrate: body.migrate === true,
    });
    return jsonNoStore({
      user: publicUser(actor),
      storagePrefix: storagePrefixForEmail(actor.email),
      document,
    });
  } catch (err) {
    if (err instanceof FitnessConflictError) {
      return jsonNoStore({ error: err.message }, 409);
    }
    throw err;
  }
}
