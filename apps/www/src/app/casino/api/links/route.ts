import { casinoUpstream } from "@/lib/casino";
import { casinoUnauthorized } from "@/lib/casino-gate";
import { getCasinoMember } from "@/lib/casino-member";
import { claimTeam, getLinksView } from "@/lib/casino-links";
import { proxyCasino } from "@/lib/casino-proxy";
import { isSameOriginRequest } from "@/lib/signout-chain";
import { getSiteConfig } from "@/lib/site";

/**
 * /casino/api/links: the casino's "Link my teams" API, with the portal's
 * hub data merged in. Lives under /casino/** so the sign-in gate (middleware)
 * and the session check in proxyCasino both apply, and it takes precedence
 * over the /casino catch-all proxy for this one path.
 *
 *  GET     the member's links, taken teams, and the leagues and teams to pick from
 *  POST    { league, team }: checked against the hub, then stored by the casino
 *  DELETE  { league } (own link) or { league, team } (mod): passed through
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" } as const;
const MAX_LINK_BODY_BYTES = 16 * 1024;
const deps = { getMember: getCasinoMember };

function off(): Response | null {
  return casinoUpstream() ? null : new Response(null, { status: 404, headers: NO_STORE });
}

function forbidden(): Response {
  return new Response("Forbidden", {
    status: 403,
    headers: { ...NO_STORE, "content-type": "text/plain; charset=utf-8" },
  });
}

async function readJsonCapped(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; value: unknown } | { ok: false; status: 400 | 413 }> {
  const declared = request.headers.get("content-length");
  if (declared !== null) {
    const parsed = Number(declared);
    if (Number.isFinite(parsed) && parsed > maxBytes) {
      return { ok: false, status: 413 };
    }
  }
  if (!request.body) return { ok: true, value: null };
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
  if (total === 0) return { ok: true, value: null };
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(merged);
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, status: 400 };
  }
}

export async function GET(): Promise<Response> {
  return off() ?? getLinksView(deps);
}

export async function POST(request: Request): Promise<Response> {
  const disabled = off();
  if (disabled) return disabled;
  if (!isSameOriginRequest(request, getSiteConfig().siteUrl)) return forbidden();
  if (!(await getCasinoMember())) return casinoUnauthorized();
  const parsed = await readJsonCapped(request, MAX_LINK_BODY_BYTES);
  if (!parsed.ok) {
    return Response.json(
      { error: parsed.status === 413 ? "Request body too large." : "Invalid JSON." },
      { status: parsed.status, headers: NO_STORE },
    );
  }
  return claimTeam(deps, parsed.value);
}

export function DELETE(request: Request): Promise<Response> | Response {
  const disabled = off();
  if (disabled) return disabled;
  if (!isSameOriginRequest(request, getSiteConfig().siteUrl)) return forbidden();
  return proxyCasino(request, { getMember: getCasinoMember });
}
