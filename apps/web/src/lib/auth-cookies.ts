/**
 * Shared Auth.js cookie policy for the four Strictly Jayers hosts.
 *
 * Session + callback-url cookies use Domain=.strictlyjayers.com so one Google
 * sign-in on the apex covers fantasy / fitness / vibe. CSRF (__Host-) and
 * PKCE / state / nonce stay host-only — OAuth runs on the apex.
 *
 * This file is copied to apps/web, apps/fitness and apps/vibe; packages/sj-ui
 * check.sh fails if the copies drift.
 */

export const SHARED_SESSION_COOKIE_DOMAIN = ".strictlyjayers.com";

export const APEX_HOST = "strictlyjayers.com";

/** Exact hosts that may appear in a post-login callbackUrl. No suffix matching. */
export const ALLOWED_CALLBACK_HOSTS: readonly string[] = [
  "strictlyjayers.com",
  "fantasy.strictlyjayers.com",
  "fitness.strictlyjayers.com",
  "vibe.strictlyjayers.com",
];

const SESSION_COOKIE_BASES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
] as const;

const CALLBACK_COOKIE_BASES = [
  "authjs.callback-url",
  "__Secure-authjs.callback-url",
] as const;

const HOST_ONLY_COOKIE_BASES = [
  "authjs.csrf-token",
  "__Host-authjs.csrf-token",
  "authjs.pkce.code_verifier",
  "__Secure-authjs.pkce.code_verifier",
  "authjs.state",
  "__Secure-authjs.state",
  "authjs.nonce",
  "__Secure-authjs.nonce",
] as const;

/** Chunk suffixes Auth.js appends when a cookie exceeds ~4 KB. */
const CHUNK_INDEXES = [0, 1, 2, 3, 4, 5, 6, 7] as const;

export function hostnameFromHostHeader(
  host: string | null | undefined,
): string {
  if (!host) return "";
  const trimmed = host.trim().toLowerCase();
  if (!trimmed) return "";
  // Strip :port, including IPv6 "[::1]:3000".
  if (trimmed.startsWith("[")) {
    const end = trimmed.indexOf("]");
    return end === -1 ? trimmed : trimmed.slice(1, end);
  }
  const colon = trimmed.lastIndexOf(":");
  if (colon > -1 && /^\d+$/.test(trimmed.slice(colon + 1))) {
    return trimmed.slice(0, colon);
  }
  return trimmed;
}

export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host.endsWith(".localhost")
  );
}

export function isVercelPreviewHost(hostname: string): boolean {
  return hostname.toLowerCase().endsWith(".vercel.app");
}

export function isSharedSessionHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === APEX_HOST || host.endsWith(`.${APEX_HOST}`);
}

/**
 * Domain attribute for the session (and callback-url) cookie.
 * Host-only on localhost, loopback, and Vercel previews.
 */
export function sessionCookieDomain(
  hostHeader: string | null | undefined,
): string | undefined {
  const hostname = hostnameFromHostHeader(hostHeader);
  if (!hostname) return undefined;
  if (isLoopbackHost(hostname) || isVercelPreviewHost(hostname)) {
    return undefined;
  }
  if (isSharedSessionHost(hostname)) return SHARED_SESSION_COOKIE_DOMAIN;
  return undefined;
}

export function sessionCookieDomainFromAuthUrl(
  authUrl: string | undefined = process.env.AUTH_URL || process.env.SITE_URL,
): string | undefined {
  if (!authUrl) return undefined;
  try {
    return sessionCookieDomain(new URL(authUrl).host);
  } catch {
    return undefined;
  }
}

export function secureAuthCookies(
  authUrl: string | undefined = process.env.AUTH_URL,
): boolean {
  return Boolean(authUrl?.startsWith("https://"));
}

function withChunks(bases: readonly string[]): string[] {
  const names = [...bases];
  for (const base of bases) {
    for (const i of CHUNK_INDEXES) names.push(`${base}.${i}`);
  }
  return names;
}

export function sessionCookieNames(): string[] {
  return withChunks(SESSION_COOKIE_BASES);
}

export function callbackCookieNames(): string[] {
  return withChunks(CALLBACK_COOKIE_BASES);
}

export function hostOnlyAuthCookieNames(): string[] {
  return withChunks(HOST_ONLY_COOKIE_BASES);
}

export function isSessionCookieName(name: string): boolean {
  return /^(?:__Secure-)?authjs\.session-token(?:\.\d+)?$/.test(name);
}

export function isCallbackCookieName(name: string): boolean {
  return /^(?:__Secure-)?authjs\.callback-url(?:\.\d+)?$/.test(name);
}

export function isHostOnlyAuthCookieName(name: string): boolean {
  return (
    /^(?:__Host-)?authjs\.csrf-token(?:\.\d+)?$/.test(name) ||
    /^(?:__Secure-)?authjs\.pkce\.code_verifier(?:\.\d+)?$/.test(name) ||
    /^(?:__Secure-)?authjs\.state(?:\.\d+)?$/.test(name) ||
    /^(?:__Secure-)?authjs\.nonce(?:\.\d+)?$/.test(name)
  );
}

function cookieNameOf(setCookie: string): string {
  const eq = setCookie.indexOf("=");
  return (eq === -1 ? setCookie : setCookie.slice(0, eq)).trim();
}

export function stripCookieDomain(setCookie: string): string {
  return setCookie.replace(/;\s*domain=[^;]*/gi, "");
}

export function withCookieDomain(setCookie: string, domain: string): string {
  return `${stripCookieDomain(setCookie)}; Domain=${domain}`;
}

/** RFC 6265 deletion timestamp. Pair with Max-Age=0 — Next's compact() drops falsy maxAge: 0. */
export const AUTH_COOKIE_EXPIRES_EPOCH = "Thu, 01 Jan 1970 00:00:00 GMT";

/** Max-Age=0 + epoch Expires. Optional Domain so shared and host-only variants can coexist. */
export function expireAuthCookieHeader(
  name: string,
  options: { secure: boolean; domain?: string },
): string {
  const parts = [`${name}=`];
  if (options.domain) parts.push(`Domain=${options.domain}`);
  parts.push(
    "Path=/",
    "Max-Age=0",
    `Expires=${AUTH_COOKIE_EXPIRES_EPOCH}`,
    "SameSite=Lax",
    "HttpOnly",
  );
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

export function expireHostOnlyCookieHeader(
  name: string,
  secure: boolean,
): string {
  return expireAuthCookieHeader(name, { secure });
}

/** Host-only deletions for session + callback cookies (and Auth.js chunks). */
export function expireHostOnlyAuthCookies(secure: boolean): string[] {
  const names = [...sessionCookieNames(), ...callbackCookieNames()];
  return names.map((name) => expireHostOnlyCookieHeader(name, secure));
}

/**
 * Deletions for every session and callback cookie (including .0.. .7 chunks).
 * On a shared Strictly Jayers host this is BOTH Domain=.strictlyjayers.com
 * and a host-only Max-Age=0 line; loopback / Vercel preview is host-only.
 *
 * Two same-name cookies cannot go through cookies().set() — Next's jar is a
 * Map keyed by name, so the second write would clobber the first.
 */
export function authCookieDeletionHeaders(options: {
  domain: string | undefined;
  secure: boolean;
}): string[] {
  const names = [...sessionCookieNames(), ...callbackCookieNames()];
  const out: string[] = [];
  for (const name of names) {
    if (options.domain) {
      out.push(
        expireAuthCookieHeader(name, {
          secure: options.secure,
          domain: options.domain,
        }),
      );
    }
    out.push(expireHostOnlyCookieHeader(name, options.secure));
  }
  return out;
}

export function isSecureRequest(request: Request): boolean {
  try {
    if (new URL(request.url).protocol === "https:") return true;
  } catch {
    // ignore
  }
  const forwarded = request.headers.get("x-forwarded-proto");
  if (forwarded?.split(",")[0]?.trim() === "https") return true;
  return secureAuthCookies();
}

export function isAuthTransitionPath(pathname: string): boolean {
  return /\/api\/auth\/(callback|signout|signin)(\/|$)/.test(pathname);
}

/** Sign-out-everywhere routes. Middleware must not wrap these in Auth.js `auth()`. */
export function isSignOutClearingPath(pathname: string): boolean {
  return (
    pathname === "/api/signout-all" ||
    pathname === "/api/auth/signout-all" ||
    pathname === "/api/auth/signout-chain"
  );
}

/**
 * Rewrite Auth.js Set-Cookie headers: shared Domain on session/callback-url
 * when the request host is a Strictly Jayers host; never on CSRF/PKCE.
 */
export function rewriteAuthSetCookieHeaders(
  setCookies: readonly string[],
  options: { domain: string | undefined; expireHostOnly: boolean; secure: boolean },
): string[] {
  const out: string[] = [];
  for (const cookie of setCookies) {
    const name = cookieNameOf(cookie);
    if (isHostOnlyAuthCookieName(name)) {
      out.push(stripCookieDomain(cookie));
      continue;
    }
    if (
      options.domain &&
      (isSessionCookieName(name) || isCallbackCookieName(name))
    ) {
      out.push(withCookieDomain(cookie, options.domain));
      continue;
    }
    if (!options.domain && (isSessionCookieName(name) || isCallbackCookieName(name))) {
      out.push(stripCookieDomain(cookie));
      continue;
    }
    out.push(cookie);
  }
  if (options.expireHostOnly) {
    out.push(...expireHostOnlyAuthCookies(options.secure));
  }
  return out;
}

export function applySharedSessionCookies(
  request: Request,
  response: Response,
): Response {
  const host = request.headers.get("host");
  const domain = sessionCookieDomain(host);
  const secure = isSecureRequest(request);
  let pathname = "";
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    pathname = "";
  }
  const existing = response.headers.getSetCookie();
  const setsSession = existing.some((cookie) =>
    isSessionCookieName(cookieNameOf(cookie)),
  );
  const expireHostOnly =
    Boolean(domain) && (isAuthTransitionPath(pathname) || setsSession);

  if (existing.length === 0 && !expireHostOnly) return response;

  const rewritten = rewriteAuthSetCookieHeaders(existing, {
    domain,
    expireHostOnly,
    secure,
  });
  const headers = new Headers(response.headers);
  headers.delete("set-cookie");
  for (const cookie of rewritten) headers.append("set-cookie", cookie);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

type AuthRouteHandlers = {
  GET: (req: never, ctx?: never) => Response | Promise<Response>;
  POST: (req: never, ctx?: never) => Response | Promise<Response>;
};

/**
 * Append Max-Age=0 + epoch-Expires Set-Cookie headers on the returned
 * Response. Never cookies().set() and never Auth.js signOut() — both write
 * Next's mutable cookie jar. finalizeResponse then appendMutableCookies
 * re-parses headers through ResponseCookies (Map keyed by name) and
 * parseSetCookie compact() (drops falsy maxAge: 0), so dual Domain+host-only
 * deletions collapse and Max-Age=0 disappears.
 *
 * JWT sessions have no adapter / events.signOut side effect, so skipping
 * signOut() leaves mutableCookies empty and Next passes these headers
 * through untouched.
 *
 * 4xx responses did not sign anyone out (cross-site POST / expired hop) and
 * must not clear cookies.
 */
export function appendAuthCookieDeletions(
  request: Request,
  response: Response,
): Response {
  if (response.status >= 400) return response;
  const domain = sessionCookieDomain(request.headers.get("host"));
  const secure = isSecureRequest(request);
  response.headers.set("cache-control", "no-store");
  for (const cookie of authCookieDeletionHeaders({ domain, secure })) {
    response.headers.append("set-cookie", cookie);
  }
  return response;
}

export function wrapAuthHandlers<T extends AuthRouteHandlers>(handlers: T): T {
  const wrap =
    (method: T["GET"]): T["GET"] =>
    (async (req: Request, ctx?: unknown) => {
      const res = await method(req as never, ctx as never);
      return applySharedSessionCookies(req, res);
    }) as T["GET"];
  return { GET: wrap(handlers.GET), POST: wrap(handlers.POST) } as T;
}

/** Auth.js `cookies` override: session + callback-url only. CSRF/PKCE stay default (host-only). */
export function sharedAuthCookies(authUrl: string | undefined = process.env.AUTH_URL) {
  const secure = secureAuthCookies(authUrl);
  const domain = sessionCookieDomainFromAuthUrl(authUrl);
  const prefix = secure ? "__Secure-" : "";
  const options = {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure,
    ...(domain ? { domain } : {}),
  };
  return {
    sessionToken: {
      name: `${prefix}authjs.session-token`,
      options,
    },
    callbackUrl: {
      name: `${prefix}authjs.callback-url`,
      options,
    },
  };
}
