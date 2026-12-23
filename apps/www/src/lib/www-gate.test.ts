import { afterEach, describe, expect, it } from "vitest";

import {
  AUTH_SURFACE_HEADER,
  PATHNAME_HEADER,
  applyAuthSurfaceHeader,
  isAuthSurfacePath,
  isCasinoPassthroughPath,
  isPublicUnauthenticatedPath,
  isTokenProtectedPath,
} from "./www-gate";

afterEach(() => {
  delete process.env.CASINO_URL;
});

describe("isPublicUnauthenticatedPath", () => {
  it("keeps login, signed-out, health, auth, me, and chrome public", () => {
    for (const path of [
      "/login",
      "/login/",
      "/signed-out",
      "/api/health",
      "/api/auth/callback/google",
      "/api/me",
      "/api/signout-all",
      "/robots.txt",
      "/sitemap.xml",
      "/favicon.ico",
      "/opengraph-image",
      "/icon",
      "/apple-icon",
      "/fonts/Archivo-latin-400.woff2",
    ]) {
      expect(isPublicUnauthenticatedPath(path)).toBe(true);
    }
  });

  it("walls off every user-facing page", () => {
    for (const path of [
      "/",
      "/ai",
      "/people",
      "/people/elon.jpg",
      "/hero-atmosphere.jpg",
      "/nope.png",
      "/nope.jpg",
      "/watch",
      "/palworld",
      "/bets",
      "/profile",
      "/casino",
    ]) {
      expect(isPublicUnauthenticatedPath(path)).toBe(false);
    }
  });

  it("keeps listed token-protected routes callable without a session", () => {
    expect(isTokenProtectedPath("/api/revalidate")).toBe(true);
    expect(isPublicUnauthenticatedPath("/api/revalidate")).toBe(true);
    expect(isPublicUnauthenticatedPath("/api/ingest/health")).toBe(true);
    expect(isPublicUnauthenticatedPath("/api/github/callback")).toBe(true);
    expect(isPublicUnauthenticatedPath("/api/cron/sync")).toBe(true);
  });
});

describe("isAuthSurfacePath", () => {
  it("is only login and signed-out", () => {
    expect(isAuthSurfacePath("/login")).toBe(true);
    expect(isAuthSurfacePath("/signed-out")).toBe(true);
    expect(isAuthSurfacePath("/")).toBe(false);
  });
});

describe("applyAuthSurfaceHeader", () => {
  it("sets the flag only on login and signed-out", () => {
    const login = applyAuthSurfaceHeader(new Headers(), "/login");
    expect(login.get(AUTH_SURFACE_HEADER)).toBe("1");
    expect(login.get(PATHNAME_HEADER)).toBe("/login");
    expect(
      applyAuthSurfaceHeader(new Headers(), "/signed-out").get(
        AUTH_SURFACE_HEADER,
      ),
    ).toBe("1");
    const home = applyAuthSurfaceHeader(new Headers(), "/");
    expect(home.get(AUTH_SURFACE_HEADER)).toBeNull();
    expect(home.get(PATHNAME_HEADER)).toBe("/");
  });

  it("drops a client-supplied flag on member pages", () => {
    const spoofed = new Headers({
      [AUTH_SURFACE_HEADER]: "1",
      [PATHNAME_HEADER]: "/login",
    });
    for (const path of [
      "/",
      "/ai",
      "/people",
      "/people/elon.jpg",
      "/nope.png",
      "/watch",
      "/palworld",
    ]) {
      const headers = applyAuthSurfaceHeader(spoofed, path);
      expect(headers.get(AUTH_SURFACE_HEADER)).toBeNull();
      expect(headers.get(PATHNAME_HEADER)).toBe(path);
    }
  });
});

describe("isCasinoPassthroughPath", () => {
  it("lets /casino through so the handler can 404 when the proxy is off", () => {
    delete process.env.CASINO_URL;
    expect(isCasinoPassthroughPath("/casino")).toBe(true);
    process.env.CASINO_URL = "https://casino.example";
    expect(isCasinoPassthroughPath("/casino")).toBe(false);
  });
});
