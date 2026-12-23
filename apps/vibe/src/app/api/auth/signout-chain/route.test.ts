import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const signOut = vi.fn(async () => {
  throw new Error("signOut mutates Next cookies() and collapses Set-Cookie");
});
vi.mock("@/auth", () => ({ signOut: (...args: unknown[]) => signOut(...(args as [])) }));

import { signChain } from "@/lib/signout-chain";

import { GET } from "./route";

const SECRET = "test-secret-for-signout";
const ENV = {
  SITE_URL: "https://www.example.test",
  FANTASY_HUB_URL: "https://hub.example.test",
  FITNESS_URL: "https://fit.example.test",
  VIBE_URL: "https://vibe.example.test",
};

function hop(url: string, host: string, token: string) {
  return GET(
    new Request(`${url}/api/auth/signout-chain?t=${encodeURIComponent(token)}`, {
      headers: { host },
    }),
  );
}

beforeEach(() => {
  signOut.mockClear();
  Object.assign(process.env, ENV);
  process.env.AUTH_SECRET = SECRET;
});
afterEach(() => {
  for (const k of Object.keys(ENV)) delete process.env[k];
  delete process.env.AUTH_SECRET;
});

describe("GET /api/auth/signout-chain", () => {
  it("emits Domain and host-only Max-Age=0 deletions on a shared host", async () => {
    const token = signChain(SECRET, ["hub", "fitness", "vibe"]);
    const res = await hop("https://strictlyjayers.com", "strictlyjayers.com", token);
    expect(res.status).toBe(303);
    expect(signOut).not.toHaveBeenCalled();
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
    const token = signChain(SECRET, []);
    const res = await hop("http://127.0.0.1:3002", "127.0.0.1:3002", token);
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

  it("does not clear cookies or sign out on a missing or bad token", async () => {
    const res = await hop("https://strictlyjayers.com", "strictlyjayers.com", "nope");
    expect(res.status).toBe(400);
    expect(signOut).not.toHaveBeenCalled();
    expect(res.headers.getSetCookie()).toEqual([]);
  });
});
