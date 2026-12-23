import { afterEach, describe, expect, it } from "vitest";

import {
  APEX_ORIGIN,
  apexOriginFromEnv,
  shouldRedirectToApexLogin,
  unauthenticatedLoginUrl,
} from "./auth-redirect";

afterEach(() => {
  delete process.env.COMMUNITY_SITE_URL;
  delete process.env.SITE_URL;
  delete process.env.AUTH_URL;
});

describe("shouldRedirectToApexLogin", () => {
  it("sends product hosts to the apex and keeps the apex on-origin", () => {
    expect(shouldRedirectToApexLogin("fantasy.strictlyjayers.com")).toBe(true);
    expect(shouldRedirectToApexLogin("fitness.strictlyjayers.com")).toBe(true);
    expect(shouldRedirectToApexLogin("vibe.strictlyjayers.com")).toBe(true);
    expect(shouldRedirectToApexLogin("strictlyjayers.com")).toBe(false);
    expect(shouldRedirectToApexLogin("www.strictlyjayers.com")).toBe(false);
  });

  it("does not bounce localhost or Vercel previews", () => {
    expect(shouldRedirectToApexLogin("localhost:3000")).toBe(false);
    expect(shouldRedirectToApexLogin("127.0.0.1:3001")).toBe(false);
    expect(shouldRedirectToApexLogin("sj-hub.vercel.app")).toBe(false);
  });
});

describe("unauthenticatedLoginUrl", () => {
  it("builds an apex login URL with the encoded original URL", () => {
    const url = unauthenticatedLoginUrl({
      origin: "https://fantasy.strictlyjayers.com",
      host: "fantasy.strictlyjayers.com",
      pathname: "/leagues/football-main",
      search: "?tab=players",
    });
    expect(url.origin).toBe(APEX_ORIGIN);
    expect(url.pathname).toBe("/login");
    expect(url.searchParams.get("callbackUrl")).toBe(
      "https://fantasy.strictlyjayers.com/leagues/football-main?tab=players",
    );
  });

  it("stays on-origin for localhost with a relative callback", () => {
    const url = unauthenticatedLoginUrl({
      origin: "http://127.0.0.1:3001",
      host: "127.0.0.1:3001",
      pathname: "/leagues",
      search: "",
    });
    expect(url.origin).toBe("http://127.0.0.1:3001");
    expect(url.searchParams.get("callbackUrl")).toBe("/leagues");
  });

  it("stays on-origin on the apex", () => {
    const url = unauthenticatedLoginUrl({
      origin: APEX_ORIGIN,
      host: "strictlyjayers.com",
      pathname: "/bets",
      search: "?window=nfl",
    });
    expect(url.origin).toBe(APEX_ORIGIN);
    expect(url.searchParams.get("callbackUrl")).toBe("/bets?window=nfl");
  });
});

describe("apexOriginFromEnv", () => {
  it("prefers COMMUNITY_SITE_URL over SITE_URL", () => {
    process.env.SITE_URL = "https://fantasy.strictlyjayers.com";
    process.env.COMMUNITY_SITE_URL = "https://strictlyjayers.com";
    expect(apexOriginFromEnv()).toBe("https://strictlyjayers.com");
  });
});
