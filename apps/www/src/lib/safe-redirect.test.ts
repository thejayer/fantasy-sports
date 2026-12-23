import { afterEach, describe, expect, it } from "vitest";

import { DEFAULT_CALLBACK_URL, safeCallbackUrl } from "./safe-redirect";

const APEX = "https://strictlyjayers.com/bets";
const FANTASY = "https://fantasy.strictlyjayers.com/leagues?tab=players";
const FITNESS = "https://fitness.strictlyjayers.com/";
const VIBE = "https://vibe.strictlyjayers.com/app.html";

afterEach(() => {
  delete process.env.AUTH_URL;
  delete process.env.SITE_URL;
});

describe("safeCallbackUrl", () => {
  it("defaults to /", () => {
    expect(DEFAULT_CALLBACK_URL).toBe("/");
    expect(safeCallbackUrl(null)).toBe("/");
    expect(safeCallbackUrl(undefined)).toBe("/");
    expect(safeCallbackUrl("")).toBe("/");
  });

  it("keeps same-origin paths", () => {
    expect(safeCallbackUrl("/bets?window=nfl")).toBe("/bets?window=nfl");
    expect(safeCallbackUrl("/")).toBe("/");
    expect(safeCallbackUrl("/people#crew")).toBe("/people#crew");
  });

  it("allows the four Strictly Jayers https hosts", () => {
    expect(safeCallbackUrl(APEX)).toBe(APEX);
    expect(safeCallbackUrl(FANTASY)).toBe(FANTASY);
    expect(safeCallbackUrl(FITNESS)).toBe(FITNESS);
    expect(safeCallbackUrl(VIBE)).toBe(VIBE);
  });

  it("rejects suffix spoofing, userinfo, backslashes, and protocol-relative URLs", () => {
    expect(safeCallbackUrl("https://evil-strictlyjayers.com/x")).toBe("/");
    expect(safeCallbackUrl("https://strictlyjayers.com.evil.test/x")).toBe("/");
    expect(safeCallbackUrl("https://notstrictlyjayers.com/")).toBe("/");
    expect(safeCallbackUrl("https://user@strictlyjayers.com/")).toBe("/");
    expect(safeCallbackUrl("https://user:pass@strictlyjayers.com/")).toBe("/");
    expect(safeCallbackUrl("//evil.example")).toBe("/");
    expect(safeCallbackUrl("/\\evil.example")).toBe("/");
    expect(safeCallbackUrl("\\\\evil.example")).toBe("/");
    expect(safeCallbackUrl("https://strictlyjayers.com\\@evil.test")).toBe("/");
  });

  it("rejects relative paths that normalize to a protocol-relative URL", () => {
    expect(safeCallbackUrl("/.//evil.example")).toBe("/");
    expect(safeCallbackUrl("/%2e%2e//evil.example")).toBe("/");
    expect(safeCallbackUrl("/..//evil.example")).toBe("/");
    expect(safeCallbackUrl("/x/..//evil.example")).toBe("/");
    expect(safeCallbackUrl("/\\evil.example")).toBe("/");
  });

  it("rejects non-default ports on allowlisted https hosts", () => {
    expect(safeCallbackUrl("https://strictlyjayers.com:8443/")).toBe("/");
    expect(safeCallbackUrl("https://strictlyjayers.com:443/")).toBe(
      "https://strictlyjayers.com/",
    );
  });

  it("rejects non-https off localhost, and javascript / data URLs", () => {
    expect(safeCallbackUrl("http://strictlyjayers.com/bets")).toBe("/");
    expect(safeCallbackUrl("http://fantasy.strictlyjayers.com/")).toBe("/");
    expect(safeCallbackUrl("javascript:alert(1)")).toBe("/");
    expect(safeCallbackUrl("data:text/html,x")).toBe("/");
  });

  it("allows http localhost only when this process is not a production SJ host", () => {
    expect(safeCallbackUrl("http://127.0.0.1:3000/leagues")).toBe(
      "http://127.0.0.1:3000/leagues",
    );
    expect(safeCallbackUrl("http://localhost:3003/")).toBe(
      "http://localhost:3003/",
    );

    process.env.AUTH_URL = "https://strictlyjayers.com";
    expect(safeCallbackUrl("http://127.0.0.1:3000/leagues")).toBe("/");
  });

  it("strips tab/CR/LF before validating", () => {
    expect(safeCallbackUrl("/\t/evil.example")).toBe("/");
    expect(safeCallbackUrl("/\n/evil.example")).toBe("/");
  });

  it("honours a custom fallback", () => {
    expect(safeCallbackUrl("https://evil.example", "/bets")).toBe("/bets");
  });

  it("rejects anything that is not a rooted path or allowlisted absolute URL", () => {
    expect(safeCallbackUrl("leagues")).toBe("/");
    expect(safeCallbackUrl("../leagues")).toBe("/");
  });

  it("treats percent-encoded slashes as path content, not an authority", () => {
    expect(safeCallbackUrl("/%2F%2Fevil.com")).toBe("/%2F%2Fevil.com");
  });

  it("keeps relative results on the caller origin", () => {
    const origin = "https://hub.example";
    for (const payload of ["//evil.com", "/\\evil.com", "/leagues", "/"]) {
      const resolved = new URL(safeCallbackUrl(payload), origin);
      expect(resolved.origin).toBe(origin);
    }
  });
});
