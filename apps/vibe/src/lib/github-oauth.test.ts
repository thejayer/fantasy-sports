import { createHmac } from "crypto";
import { afterEach, describe, expect, it } from "vitest";

import {
  createOauthState,
  DEFAULT_OAUTH_RETURN_TO,
  oauthFinishPath,
  readOauthState,
  sanitizeOauthReturnTo,
  stateSecret,
} from "./github-oauth";

const EMAIL = "member@example.test";

afterEach(() => {
  delete process.env.AUTH_SECRET;
  delete process.env.SJ_VIBE_TOKEN_KEY;
});

describe("GitHub OAuth state secret", () => {
  it("uses AUTH_SECRET when set", () => {
    expect(stateSecret({ AUTH_SECRET: "from-auth" })).toBe("from-auth");
  });

  it("falls back to a local string only outside production", () => {
    expect(stateSecret({ NODE_ENV: "development" })).toBe("dev-vibe");
  });

  it("fails closed in production when no secret is configured", () => {
    expect(() => stateSecret({ NODE_ENV: "production" })).toThrow(/AUTH_SECRET/);
  });
});

describe("sanitizeOauthReturnTo", () => {
  it("allowlists only /setup and /settings, defaulting to /settings", () => {
    expect(sanitizeOauthReturnTo("/setup")).toBe("/setup");
    expect(sanitizeOauthReturnTo("/settings")).toBe("/settings");
    expect(DEFAULT_OAUTH_RETURN_TO).toBe("/settings");
  });

  it("rejects missing, external, and open-redirect shaped values", () => {
    expect(sanitizeOauthReturnTo(null)).toBe("/settings");
    expect(sanitizeOauthReturnTo(undefined)).toBe("/settings");
    expect(sanitizeOauthReturnTo("")).toBe("/settings");
    expect(sanitizeOauthReturnTo("/settings/../setup")).toBe("/settings");
    expect(sanitizeOauthReturnTo("/setup?next=https://evil.example")).toBe(
      "/settings",
    );
    expect(sanitizeOauthReturnTo("//evil.example")).toBe("/settings");
    expect(sanitizeOauthReturnTo("https://example.com/setup")).toBe("/settings");
    expect(sanitizeOauthReturnTo("/login")).toBe("/settings");
  });
});

function legacyFourPart(email: string, now: number, nonce = "n1n2n3n4n5n6"): string {
  const payload = `${email}|${now}|${nonce}`;
  const sig = createHmac("sha256", stateSecret())
    .update(payload)
    .digest("base64url");
  return Buffer.from(`${payload}|${sig}`).toString("base64url");
}

describe("OAuth state signing", () => {
  it("round-trips email and allowlisted returnTo", () => {
    const now = 1_700_000_000_000;
    const state = createOauthState(EMAIL, now, "/setup");
    expect(readOauthState(state, now)).toEqual({
      email: EMAIL,
      returnTo: "/setup",
    });
  });

  it("defaults omitted returnTo to /settings", () => {
    const now = 1_700_000_000_000;
    const state = createOauthState(EMAIL, now);
    expect(readOauthState(state, now)?.returnTo).toBe("/settings");
  });

  it("never signs an external returnTo — stores /settings instead", () => {
    const now = 1_700_000_000_000;
    const state = createOauthState(EMAIL, now, "https://evil.example/phish");
    const parsed = readOauthState(state, now);
    expect(parsed?.returnTo).toBe("/settings");
    const decoded = Buffer.from(state, "base64url").toString("utf8");
    expect(decoded).not.toContain("evil.example");
    expect(decoded).toContain("|/settings|");
  });

  it("reads legacy 4-part tokens and defaults returnTo to /settings", () => {
    const now = 1_700_000_000_000;
    const state = legacyFourPart(EMAIL, now);
    expect(readOauthState(state, now)).toEqual({
      email: EMAIL,
      returnTo: "/settings",
    });
  });

  it("rejects a tampered returnTo (HMAC mismatch)", () => {
    const now = 1_700_000_000_000;
    const state = createOauthState(EMAIL, now, "/setup");
    const decoded = Buffer.from(state, "base64url").toString("utf8");
    const tampered = decoded.replace("|/setup|", "|/settings|");
    const bad = Buffer.from(tampered).toString("base64url");
    expect(readOauthState(bad, now)).toBeNull();
  });

  it("rejects expired and malformed state", () => {
    const now = 1_700_000_000_000;
    const state = createOauthState(EMAIL, now, "/setup");
    expect(readOauthState(state, now + 16 * 60 * 1000)).toBeNull();
    expect(readOauthState("not-valid-state", now)).toBeNull();
    expect(readOauthState("", now)).toBeNull();
  });
});

describe("oauthFinishPath", () => {
  it("sends setup returns to /setup with step=2 on success", () => {
    expect(oauthFinishPath("/setup", "connected")).toBe(
      "/setup?step=2&github=connected",
    );
    expect(oauthFinishPath("/setup", "github-denied")).toBe(
      "/setup?error=github-denied",
    );
    expect(oauthFinishPath("/setup", "github-exchange")).toBe(
      "/setup?error=github-exchange",
    );
  });

  it("keeps the settings default for legacy / unlisted landings", () => {
    expect(oauthFinishPath("/settings", "connected")).toBe(
      "/settings?github=connected",
    );
    expect(oauthFinishPath("/settings", "github-denied")).toBe(
      "/settings?error=github-denied",
    );
  });
});
