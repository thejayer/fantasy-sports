import { createHmac, randomBytes, timingSafeEqual } from "crypto";

import { getVibeSiteConfig } from "@/lib/site";

const STATE_TTL_MS = 15 * 60 * 1000;

export function stateSecret(
  env: Record<string, string | undefined> = process.env,
): string {
  const secret = env.AUTH_SECRET || env.SJ_VIBE_TOKEN_KEY;
  if (secret) return secret;
  if (env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET or SJ_VIBE_TOKEN_KEY is not set");
  }
  return "dev-vibe";
}

export function githubRedirectUri(): string {
  return `${getVibeSiteConfig().siteUrl}/api/github/callback`;
}

export function githubAuthorizeUrl(state: string): string {
  const id = process.env.GITHUB_CLIENT_ID?.trim();
  if (!id) throw new Error("GITHUB_CLIENT_ID is not set");
  const params = new URLSearchParams({
    client_id: id,
    redirect_uri: githubRedirectUri(),
    scope: "read:user repo",
    state,
    allow_signup: "false",
  });
  return `https://github.com/login/oauth/authorize?${params.toString()}`;
}

/** Post-OAuth landing. Exact paths only — never open redirects. */
export const OAUTH_RETURN_TO = ["/settings", "/setup"] as const;
export type OauthReturnTo = (typeof OAUTH_RETURN_TO)[number];
export const DEFAULT_OAUTH_RETURN_TO: OauthReturnTo = "/settings";

export function sanitizeOauthReturnTo(
  raw: string | null | undefined,
): OauthReturnTo {
  if (raw === "/setup" || raw === "/settings") return raw;
  return DEFAULT_OAUTH_RETURN_TO;
}

function signPayload(payload: string): string {
  return createHmac("sha256", stateSecret()).update(payload).digest("base64url");
}

function verifySig(payload: string, sig: string): boolean {
  const expected = signPayload(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createOauthState(
  email: string,
  now = Date.now(),
  returnTo?: string | null,
): string {
  const dest = sanitizeOauthReturnTo(returnTo);
  const nonce = randomBytes(12).toString("base64url");
  const payload = `${email}|${now}|${nonce}|${dest}`;
  const sig = signPayload(payload);
  return Buffer.from(`${payload}|${sig}`).toString("base64url");
}

export function readOauthState(
  state: string,
  now = Date.now(),
): { email: string; returnTo: OauthReturnTo } | null {
  try {
    const decoded = Buffer.from(state, "base64url").toString("utf8");
    const parts = decoded.split("|");
    let email: string;
    let tsRaw: string;
    let nonce: string;
    let returnToRaw: string | undefined;
    let sig: string;
    if (parts.length === 4) {
      [email, tsRaw, nonce, sig] = parts;
      returnToRaw = undefined;
    } else if (parts.length === 5) {
      [email, tsRaw, nonce, returnToRaw, sig] = parts;
    } else {
      return null;
    }
    const payload =
      parts.length === 4
        ? `${email}|${tsRaw}|${nonce}`
        : `${email}|${tsRaw}|${nonce}|${returnToRaw}`;
    if (!verifySig(payload, sig)) return null;
    const ts = Number(tsRaw);
    if (!Number.isFinite(ts) || now - ts > STATE_TTL_MS) return null;
    return { email, returnTo: sanitizeOauthReturnTo(returnToRaw) };
  } catch {
    return null;
  }
}

/** Where the GitHub callback should send the member after connect or error. */
export function oauthFinishPath(
  returnTo: OauthReturnTo,
  result: "connected" | "github-denied" | "github-exchange" | "github-oauth-unconfigured",
): string {
  if (returnTo === "/setup") {
    if (result === "connected") return "/setup?step=2&github=connected";
    return `/setup?error=${result}`;
  }
  if (result === "connected") return "/settings?github=connected";
  return `/settings?error=${result}`;
}

export async function exchangeGithubCode(
  code: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const id = process.env.GITHUB_CLIENT_ID?.trim();
  const secret = process.env.GITHUB_CLIENT_SECRET?.trim();
  if (!id || !secret) throw new Error("GitHub OAuth is not configured");
  const res = await fetchImpl("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      client_id: id,
      client_secret: secret,
      code,
      redirect_uri: githubRedirectUri(),
    }),
  });
  if (!res.ok) throw new Error(`GitHub token exchange failed (${res.status})`);
  const body = (await res.json()) as {
    access_token?: string;
    error?: string;
  };
  if (!body.access_token) {
    throw new Error(body.error || "GitHub token exchange returned no token");
  }
  return body.access_token;
}
