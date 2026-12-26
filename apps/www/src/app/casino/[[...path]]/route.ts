import { auth } from "@/auth";
import { emailOnAllowlist } from "@/lib/auth-gate";
import { casinoUpstream } from "@/lib/casino";
import type { CasinoMember } from "@/lib/casino-identity";
import { proxyCasino } from "@/lib/casino-proxy";
import { isSameOriginRequest } from "@/lib/signout-chain";
import { getSiteConfig } from "@/lib/site";

/**
 * /casino/** reverse proxy to the private sj-casino service. Replaces the
 * old next.config rewrite so every request (images included) is gated here
 * and carries a Google ID token upstream. CASINO_URL is read per request.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_TEXT = {
  "cache-control": "no-store",
  "content-type": "text/plain; charset=utf-8",
} as const;

/** Signed-in member from the Auth.js session, or null. */
async function getMember(): Promise<CasinoMember | null> {
  if (process.env.AUTH_DEV_BYPASS === "1") {
    return { id: "dev-bypass", name: "Dev" };
  }
  const session = await auth();
  if (!session) return null;
  const user = (session.user ?? {}) as CasinoMember;
  const email =
    typeof user.email === "string" ? user.email.trim().toLowerCase() : "";
  if (!email || !(await emailOnAllowlist(email))) return null;
  return {
    googleSub: user.googleSub,
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
  };
}

function handleRead(request: Request): Promise<Response> {
  return proxyCasino(request, { getMember });
}

function handleMutation(request: Request): Promise<Response> | Response {
  if (!casinoUpstream()) {
    return new Response("Not Found", { status: 404, headers: NO_STORE_TEXT });
  }
  if (!isSameOriginRequest(request, getSiteConfig().siteUrl)) {
    return new Response("Forbidden", { status: 403, headers: NO_STORE_TEXT });
  }
  return proxyCasino(request, { getMember });
}

export const GET = handleRead;
export const HEAD = handleRead;
export const POST = handleMutation;
export const PUT = handleMutation;
export const PATCH = handleMutation;
export const DELETE = handleMutation;
export const OPTIONS = handleMutation;
