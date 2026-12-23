import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const signOut = vi.fn(async () => {
  throw new Error("signOut mutates Next cookies() and collapses Set-Cookie");
});
vi.mock("@/auth", () => ({ signOut: (...args: unknown[]) => signOut(...(args as [])) }));

import { verifyChain } from "@/lib/signout-chain";

import { GET, POST } from "./route";

const SECRET = "test-secret-for-signout";
const SITES = {
  SITE_URL: "https://fit.example.test",
  COMMUNITY_SITE_URL: "https://www.example.test",
  FANTASY_HUB_URL: "https://hub.example.test",
  FITNESS_URL: "https://fit.example.test",
  VIBE_URL: "https://vibe.example.test",
};
const OWN = "https://fit.example.test";

function post(headers: Record<string, string>) {
  return POST(new Request(`${OWN}/api/auth/signout-all`, { method: "POST", headers }));
}

beforeEach(() => {
  signOut.mockClear();
  Object.assign(process.env, SITES);
  process.env.AUTH_SECRET = SECRET;
});
afterEach(() => {
  for (const k of Object.keys(SITES)) delete process.env[k];
  delete process.env.AUTH_SECRET;
});

describe("POST /api/auth/signout-all (fitness)", () => {
  it("refuses a cross-site post and signs nobody out", async () => {
    const res = await post({ origin: "https://evil.test" });
    expect(res.status).toBe(403);
    expect(signOut).not.toHaveBeenCalled();
    expect((await post({})).status).toBe(403);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("signs out here, then hands off to www's hop with a signed token", async () => {
    const res = await post({ origin: OWN });
    expect(res.status).toBe(303);
    expect(signOut).not.toHaveBeenCalled();
    const loc = new URL(res.headers.get("location") ?? "");
    expect(loc.origin).toBe(SITES.COMMUNITY_SITE_URL);
    expect(loc.pathname).toBe("/api/auth/signout-chain");
    const rest = verifyChain(SECRET, loc.searchParams.get("t") ?? "", Date.now())?.rest;
    expect(rest).toBeDefined();
    expect(rest).not.toContain("fitness");
    expect(rest).not.toContain("www");
  });

  it("only clears this site and lands on /login when no shared secret is configured", async () => {
    delete process.env.AUTH_SECRET;
    const res = await post({ origin: OWN });
    expect(res.status).toBe(303);
    expect(signOut).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe("/login");
  });

  it("does nothing on GET", () => {
    const res = GET();
    expect(res.status).toBe(405);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("emits Domain and host-only Max-Age=0 deletions on a shared host", async () => {
    const res = await POST(
      new Request("https://fitness.strictlyjayers.com/api/auth/signout-all", {
        method: "POST",
        headers: {
          origin: "https://fitness.strictlyjayers.com",
          host: "fitness.strictlyjayers.com",
        },
      }),
    );
    expect(res.status).toBe(303);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const cookies = res.headers.getSetCookie();
    for (const name of [
      "__Secure-authjs.session-token",
      "authjs.session-token",
      "__Secure-authjs.session-token.0",
      "__Secure-authjs.callback-url",
      "authjs.callback-url",
    ]) {
      const named = cookies.filter((c) => c.split("=", 1)[0] === name);
      expect(
        named.some(
          (c) =>
            c.includes("Max-Age=0") &&
            c.includes("Expires=Thu, 01 Jan 1970 00:00:00 GMT") &&
            /Domain=\.strictlyjayers\.com/i.test(c),
        ),
      ).toBe(true);
      expect(
        named.some(
          (c) =>
            c.includes("Max-Age=0") &&
            c.includes("Expires=Thu, 01 Jan 1970 00:00:00 GMT") &&
            !/domain=/i.test(c),
        ),
      ).toBe(true);
    }
  });

  it("emits host-only Max-Age=0 deletions only on loopback", async () => {
    const res = await POST(
      new Request("http://localhost:3003/api/auth/signout-all", {
        method: "POST",
        headers: { origin: "http://localhost:3003", host: "localhost:3003" },
      }),
    );
    expect(res.status).toBe(303);
    const cookies = res.headers.getSetCookie();
    expect(cookies.every((c) => !/domain=/i.test(c))).toBe(true);
    expect(
      cookies.some(
        (c) =>
          c.split("=", 1)[0] === "__Secure-authjs.session-token" &&
          c.includes("Max-Age=0"),
      ),
    ).toBe(true);
  });

  it("does not clear cookies on a cross-site POST", async () => {
    const res = await POST(
      new Request("https://fitness.strictlyjayers.com/api/auth/signout-all", {
        method: "POST",
        headers: { origin: "https://evil.test", host: "fitness.strictlyjayers.com" },
      }),
    );
    expect(res.status).toBe(403);
    expect(res.headers.getSetCookie()).toEqual([]);
  });
});
