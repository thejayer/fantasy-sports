import { describe, expect, it } from "vitest";

import { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import {
  APEX_HOST,
  AUTH_COOKIE_EXPIRES_EPOCH,
  SHARED_SESSION_COOKIE_DOMAIN,
  appendAuthCookieDeletions,
  applySharedSessionCookies,
  authCookieDeletionHeaders,
  expireHostOnlyAuthCookies,
  hostnameFromHostHeader,
  isAuthTransitionPath,
  isCallbackCookieName,
  isHostOnlyAuthCookieName,
  isLoopbackHost,
  isSessionCookieName,
  isSharedSessionHost,
  isSignOutClearingPath,
  isVercelPreviewHost,
  rewriteAuthSetCookieHeaders,
  sessionCookieDomain,
  sessionCookieDomainFromAuthUrl,
  sharedAuthCookies,
  stripCookieDomain,
  withCookieDomain,
} from "./auth-cookies";

function cookiesNamed(headers: readonly string[], name: string): string[] {
  return headers.filter((cookie) => cookie.split("=", 1)[0] === name);
}

function isSharedDomainExpiry(cookie: string): boolean {
  return (
    cookie.includes("Max-Age=0") &&
    cookie.includes(`Expires=${AUTH_COOKIE_EXPIRES_EPOCH}`) &&
    /Domain=\.strictlyjayers\.com/i.test(cookie)
  );
}

function isHostOnlyExpiry(cookie: string): boolean {
  return (
    cookie.includes("Max-Age=0") &&
    cookie.includes(`Expires=${AUTH_COOKIE_EXPIRES_EPOCH}`) &&
    !/domain=/i.test(cookie)
  );
}

describe("sessionCookieDomain", () => {
  it("uses the shared parent domain on the apex and product hosts", () => {
    expect(sessionCookieDomain("strictlyjayers.com")).toBe(
      SHARED_SESSION_COOKIE_DOMAIN,
    );
    expect(sessionCookieDomain("fantasy.strictlyjayers.com")).toBe(
      SHARED_SESSION_COOKIE_DOMAIN,
    );
    expect(sessionCookieDomain("fitness.strictlyjayers.com:443")).toBe(
      SHARED_SESSION_COOKIE_DOMAIN,
    );
    expect(sessionCookieDomain("vibe.strictlyjayers.com")).toBe(
      SHARED_SESSION_COOKIE_DOMAIN,
    );
  });

  it("stays host-only on localhost, loopback, and Vercel previews", () => {
    expect(sessionCookieDomain("localhost")).toBeUndefined();
    expect(sessionCookieDomain("localhost:3000")).toBeUndefined();
    expect(sessionCookieDomain("127.0.0.1:3002")).toBeUndefined();
    expect(sessionCookieDomain("sj.localhost")).toBeUndefined();
    expect(sessionCookieDomain("preview.vercel.app")).toBeUndefined();
    expect(
      sessionCookieDomain("sj-www-git-main-someone.vercel.app"),
    ).toBeUndefined();
  });

  it("does not set Domain on suffix spoofs or unrelated hosts", () => {
    expect(sessionCookieDomain("evil-strictlyjayers.com")).toBeUndefined();
    expect(sessionCookieDomain("strictlyjayers.com.evil.test")).toBeUndefined();
    expect(sessionCookieDomain("example.com")).toBeUndefined();
  });

  it("reads AUTH_URL / SITE_URL the same way", () => {
    expect(
      sessionCookieDomainFromAuthUrl("https://fantasy.strictlyjayers.com"),
    ).toBe(SHARED_SESSION_COOKIE_DOMAIN);
    expect(sessionCookieDomainFromAuthUrl("http://127.0.0.1:3000")).toBeUndefined();
    expect(sessionCookieDomainFromAuthUrl("not a url")).toBeUndefined();
  });
});

describe("host helpers", () => {
  it("strips ports and recognises loopback / Vercel / SJ hosts", () => {
    expect(hostnameFromHostHeader("Fantasy.StrictlyJayers.com:443")).toBe(
      "fantasy.strictlyjayers.com",
    );
    expect(isLoopbackHost("127.0.0.1")).toBe(true);
    expect(isVercelPreviewHost("foo.vercel.app")).toBe(true);
    expect(isSharedSessionHost(APEX_HOST)).toBe(true);
    expect(isSharedSessionHost("not-sj.com")).toBe(false);
  });
});

describe("cookie name matchers", () => {
  it("matches session and callback cookies including chunks", () => {
    expect(isSessionCookieName("__Secure-authjs.session-token")).toBe(true);
    expect(isSessionCookieName("__Secure-authjs.session-token.0")).toBe(true);
    expect(isSessionCookieName("authjs.session-token.1")).toBe(true);
    expect(isCallbackCookieName("__Secure-authjs.callback-url")).toBe(true);
    expect(isCallbackCookieName("authjs.callback-url.2")).toBe(true);
    expect(isSessionCookieName("__Secure-authjs.pkce.code_verifier")).toBe(
      false,
    );
  });

  it("keeps CSRF and PKCE host-only", () => {
    expect(isHostOnlyAuthCookieName("__Host-authjs.csrf-token")).toBe(true);
    expect(isHostOnlyAuthCookieName("__Secure-authjs.pkce.code_verifier")).toBe(
      true,
    );
    expect(isHostOnlyAuthCookieName("__Secure-authjs.state")).toBe(true);
    expect(isHostOnlyAuthCookieName("__Secure-authjs.session-token")).toBe(
      false,
    );
  });
});

describe("rewriteAuthSetCookieHeaders", () => {
  it("adds Domain to session and callback cookies and expires host-only leftovers", () => {
    const rewritten = rewriteAuthSetCookieHeaders(
      [
        "__Secure-authjs.session-token=abc; Path=/; HttpOnly; Secure; SameSite=Lax",
        "__Secure-authjs.callback-url=xyz; Path=/; HttpOnly; Secure; SameSite=Lax",
        "__Host-authjs.csrf-token=csrf; Path=/; HttpOnly; Secure; SameSite=Lax",
        "__Secure-authjs.pkce.code_verifier=pkce; Path=/; HttpOnly; Secure; SameSite=Lax",
      ],
      {
        domain: SHARED_SESSION_COOKIE_DOMAIN,
        expireHostOnly: true,
        secure: true,
      },
    );
    const session = rewritten.find((c) =>
      c.startsWith("__Secure-authjs.session-token=abc"),
    );
    expect(session).toMatch(/Domain=\.strictlyjayers\.com/i);
    const callback = rewritten.find((c) =>
      c.startsWith("__Secure-authjs.callback-url=xyz"),
    );
    expect(callback).toMatch(/Domain=\.strictlyjayers\.com/i);
    const csrf = rewritten.find((c) => c.startsWith("__Host-authjs.csrf-token"));
    expect(csrf).not.toMatch(/domain=/i);
    const pkce = rewritten.find((c) =>
      c.startsWith("__Secure-authjs.pkce.code_verifier"),
    );
    expect(pkce).not.toMatch(/domain=/i);
    expect(
      rewritten.some(
        (c) =>
          c.startsWith("__Secure-authjs.session-token=") &&
          c.includes("Max-Age=0") &&
          !/domain=/i.test(c),
      ),
    ).toBe(true);
  });

  it("strips Domain on localhost so cookies stay host-only", () => {
    const rewritten = rewriteAuthSetCookieHeaders(
      [
        "authjs.session-token=abc; Path=/; Domain=.strictlyjayers.com; HttpOnly; SameSite=Lax",
      ],
      { domain: undefined, expireHostOnly: false, secure: false },
    );
    expect(rewritten).toHaveLength(1);
    expect(rewritten[0]).not.toMatch(/domain=/i);
  });

  it("never puts Domain on a __Host- CSRF cookie even if Auth.js did", () => {
    const rewritten = rewriteAuthSetCookieHeaders(
      [
        "__Host-authjs.csrf-token=x; Path=/; Domain=.strictlyjayers.com; Secure",
      ],
      {
        domain: SHARED_SESSION_COOKIE_DOMAIN,
        expireHostOnly: false,
        secure: true,
      },
    );
    expect(rewritten[0]).not.toMatch(/domain=/i);
  });
});

describe("applySharedSessionCookies", () => {
  it("rewrites the session cookie on an OAuth callback to the apex", () => {
    const request = new Request(
      "https://strictlyjayers.com/api/auth/callback/google",
      { headers: { host: "strictlyjayers.com" } },
    );
    const response = new Response(null, {
      status: 302,
      headers: {
        "set-cookie":
          "__Secure-authjs.session-token=tok; Path=/; HttpOnly; Secure; SameSite=Lax",
      },
    });
    const next = applySharedSessionCookies(request, response);
    const cookies = next.headers.getSetCookie();
    expect(
      cookies.some(
        (c) =>
          c.startsWith("__Secure-authjs.session-token=tok") &&
          /Domain=\.strictlyjayers\.com/i.test(c),
      ),
    ).toBe(true);
    expect(
      cookies.some(
        (c) =>
          c.startsWith("__Secure-authjs.session-token=") &&
          c.includes("Max-Age=0") &&
          !/domain=/i.test(c),
      ),
    ).toBe(true);
  });

  it("leaves localhost callbacks host-only", () => {
    const request = new Request("http://127.0.0.1:3002/api/auth/callback/google", {
      headers: { host: "127.0.0.1:3002" },
    });
    const response = new Response(null, {
      headers: {
        "set-cookie": "authjs.session-token=tok; Path=/; HttpOnly; SameSite=Lax",
      },
    });
    const next = applySharedSessionCookies(request, response);
    const cookies = next.headers.getSetCookie();
    expect(cookies.every((c) => !/domain=/i.test(c))).toBe(true);
  });
});

describe("expireHostOnlyAuthCookies", () => {
  it("covers the unchunked name and .0 / .1 chunks", () => {
    const expired = expireHostOnlyAuthCookies(true);
    expect(expired.some((c) => c.startsWith("__Secure-authjs.session-token="))).toBe(
      true,
    );
    expect(
      expired.some((c) => c.startsWith("__Secure-authjs.session-token.0=")),
    ).toBe(true);
    expect(
      expired.some((c) => c.startsWith("__Secure-authjs.callback-url.1=")),
    ).toBe(true);
    expect(expired.every((c) => c.includes("Max-Age=0"))).toBe(true);
    expect(
      expired.every((c) => c.includes(`Expires=${AUTH_COOKIE_EXPIRES_EPOCH}`)),
    ).toBe(true);
    expect(expired.every((c) => !/domain=/i.test(c))).toBe(true);
  });
});

const SHARED_DELETION_NAMES = [
  "__Secure-authjs.session-token",
  "authjs.session-token",
  "__Secure-authjs.session-token.0",
  "__Secure-authjs.session-token.7",
  "__Secure-authjs.callback-url",
  "authjs.callback-url",
  "__Secure-authjs.callback-url.3",
  "authjs.callback-url.7",
] as const;

describe("authCookieDeletionHeaders", () => {
  it("emits Domain and host-only Max-Age=0 deletions on a shared host", () => {
    const headers = authCookieDeletionHeaders({
      domain: SHARED_SESSION_COOKIE_DOMAIN,
      secure: true,
    });
    for (const name of SHARED_DELETION_NAMES) {
      const named = cookiesNamed(headers, name);
      expect(named.some(isSharedDomainExpiry)).toBe(true);
      expect(named.some(isHostOnlyExpiry)).toBe(true);
    }
    expect(
      headers.every((c) => c.includes("HttpOnly") && /SameSite=Lax/i.test(c)),
    ).toBe(true);
    expect(
      headers.every((c) => c.includes(`Expires=${AUTH_COOKIE_EXPIRES_EPOCH}`)),
    ).toBe(true);
  });

  it("Next.js ResponseCookies collapses dual same-name deletions and drops Max-Age=0", () => {
    const headers = new Headers();
    for (const cookie of authCookieDeletionHeaders({
      domain: SHARED_SESSION_COOKIE_DOMAIN,
      secure: true,
    })) {
      headers.append("set-cookie", cookie);
    }
    const before = cookiesNamed(
      headers.getSetCookie(),
      "__Secure-authjs.session-token",
    );
    expect(before).toHaveLength(2);
    expect(before.every((c) => c.includes("Max-Age=0"))).toBe(true);

    const bag = new ResponseCookies(headers);
    const session = bag.getAll().filter((c) => c.name === "__Secure-authjs.session-token");
    expect(session).toHaveLength(1);
    expect(session[0]?.maxAge).toBeUndefined();
  });

  it("emits host-only Max-Age=0 deletions only when Domain is unset", () => {
    const headers = authCookieDeletionHeaders({
      domain: undefined,
      secure: false,
    });
    for (const name of SHARED_DELETION_NAMES) {
      const named = cookiesNamed(headers, name);
      expect(named.length).toBeGreaterThan(0);
      expect(named.every(isHostOnlyExpiry)).toBe(true);
      expect(named.some(isSharedDomainExpiry)).toBe(false);
    }
  });
});

describe("appendAuthCookieDeletions", () => {
  it("appends both Domain and host-only deletions on a shared host", () => {
    const request = new Request("https://strictlyjayers.com/api/signout-all", {
      method: "POST",
      headers: { host: "strictlyjayers.com" },
    });
    const response = new Response(null, {
      status: 303,
      headers: { location: "/signed-out" },
    });
    const res = appendAuthCookieDeletions(request, response);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const cookies = res.headers.getSetCookie();
    for (const name of SHARED_DELETION_NAMES) {
      const named = cookiesNamed(cookies, name);
      expect(named.some(isSharedDomainExpiry)).toBe(true);
      expect(named.some(isHostOnlyExpiry)).toBe(true);
    }
    expect(
      cookiesNamed(cookies, "__Secure-authjs.session-token").every((c) =>
        /(?:^|; )Secure(?:;|$)/i.test(c),
      ),
    ).toBe(true);
  });

  it("uses the product host the same way as the apex", () => {
    const request = new Request(
      "https://fantasy.strictlyjayers.com/api/auth/signout-all",
      { method: "POST", headers: { host: "fantasy.strictlyjayers.com" } },
    );
    const res = appendAuthCookieDeletions(
      request,
      new Response(null, { status: 303, headers: { location: "/login" } }),
    );
    const cookies = res.headers.getSetCookie();
    const session = cookiesNamed(cookies, "__Secure-authjs.session-token");
    expect(session.some(isSharedDomainExpiry)).toBe(true);
    expect(session.some(isHostOnlyExpiry)).toBe(true);
  });

  it("emits host-only Max-Age=0 deletions only on loopback", () => {
    const request = new Request("http://localhost:3002/api/signout-all", {
      method: "POST",
      headers: { host: "localhost:3002" },
    });
    const res = appendAuthCookieDeletions(
      request,
      new Response(null, { status: 303, headers: { location: "/signed-out" } }),
    );
    const cookies = res.headers.getSetCookie();
    expect(cookies.every((c) => !/domain=/i.test(c))).toBe(true);
    for (const name of SHARED_DELETION_NAMES) {
      expect(cookiesNamed(cookies, name).some(isHostOnlyExpiry)).toBe(true);
    }
  });

  it("emits host-only Max-Age=0 deletions only on a Vercel preview host", () => {
    const request = new Request(
      "https://sj-www-git-main-someone.vercel.app/api/signout-all",
      {
        method: "POST",
        headers: { host: "sj-www-git-main-someone.vercel.app" },
      },
    );
    const res = appendAuthCookieDeletions(
      request,
      new Response(null, { status: 303, headers: { location: "/signed-out" } }),
    );
    const cookies = res.headers.getSetCookie();
    expect(cookies.every((c) => !/domain=/i.test(c))).toBe(true);
    expect(
      cookiesNamed(cookies, "__Secure-authjs.session-token").some(isHostOnlyExpiry),
    ).toBe(true);
  });

  it("does not clear cookies on 4xx (CSRF / expired hop)", () => {
    const request = new Request("https://strictlyjayers.com/api/signout-all", {
      method: "POST",
      headers: { host: "strictlyjayers.com" },
    });
    const forbidden = appendAuthCookieDeletions(
      request,
      new Response("Forbidden", { status: 403 }),
    );
    expect(forbidden.headers.getSetCookie()).toEqual([]);
    const expired = appendAuthCookieDeletions(
      request,
      new Response("expired", { status: 400 }),
    );
    expect(expired.headers.getSetCookie()).toEqual([]);
  });
});

describe("sharedAuthCookies", () => {
  it("sets Domain from a production AUTH_URL and omits it on localhost", () => {
    const prod = sharedAuthCookies("https://strictlyjayers.com");
    expect(prod.sessionToken.name).toBe("__Secure-authjs.session-token");
    expect(prod.sessionToken.options.domain).toBe(SHARED_SESSION_COOKIE_DOMAIN);
    expect(prod.callbackUrl.options.domain).toBe(SHARED_SESSION_COOKIE_DOMAIN);
    expect(prod.sessionToken.options.secure).toBe(true);

    const local = sharedAuthCookies("http://localhost:3000");
    expect(local.sessionToken.name).toBe("authjs.session-token");
    expect(local.sessionToken.options.domain).toBeUndefined();
    expect(local.sessionToken.options.secure).toBe(false);
  });
});

describe("isAuthTransitionPath", () => {
  it("matches sign-in, callback, and sign-out", () => {
    expect(isAuthTransitionPath("/api/auth/callback/google")).toBe(true);
    expect(isAuthTransitionPath("/api/auth/signout")).toBe(true);
    expect(isAuthTransitionPath("/api/auth/signin")).toBe(true);
    expect(isAuthTransitionPath("/api/auth/session")).toBe(false);
  });
});

describe("isSignOutClearingPath", () => {
  it("matches the four-app sign-out-everywhere routes only", () => {
    expect(isSignOutClearingPath("/api/signout-all")).toBe(true);
    expect(isSignOutClearingPath("/api/auth/signout-all")).toBe(true);
    expect(isSignOutClearingPath("/api/auth/signout-chain")).toBe(true);
    expect(isSignOutClearingPath("/api/auth/signout")).toBe(false);
    expect(isSignOutClearingPath("/api/auth/session")).toBe(false);
    expect(isSignOutClearingPath("/api/health")).toBe(false);
  });
});

describe("domain helpers", () => {
  it("adds and strips Domain without eating other attributes", () => {
    const raw =
      "authjs.session-token=x; Path=/; HttpOnly; Secure; SameSite=Lax";
    const withDomain = withCookieDomain(raw, SHARED_SESSION_COOKIE_DOMAIN);
    expect(withDomain).toMatch(/Domain=\.strictlyjayers\.com/);
    expect(stripCookieDomain(withDomain)).not.toMatch(/domain=/i);
  });
});
