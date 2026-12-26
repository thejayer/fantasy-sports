import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/auth-gate", () => ({ emailOnAllowlist: vi.fn(async () => true) }));
vi.mock("@/lib/casino-proxy", () => ({
  proxyCasino: vi.fn(async () => new Response("proxied", { status: 200 })),
}));

import { proxyCasino } from "@/lib/casino-proxy";
import { POST } from "./route";

const ORIG_CASINO_URL = process.env.CASINO_URL;
const ORIG_SITE_URL = process.env.SITE_URL;

afterEach(() => {
  vi.clearAllMocks();
  if (ORIG_CASINO_URL === undefined) delete process.env.CASINO_URL;
  else process.env.CASINO_URL = ORIG_CASINO_URL;
  if (ORIG_SITE_URL === undefined) delete process.env.SITE_URL;
  else process.env.SITE_URL = ORIG_SITE_URL;
});

describe("/casino catch-all route CSRF gate", () => {
  it("blocks cross-origin POST with 403 no-store", async () => {
    process.env.CASINO_URL = "https://casino.internal";
    process.env.SITE_URL = "https://strictlyjayers.com";
    const req = new Request("https://strictlyjayers.com/casino/api/spin", {
      method: "POST",
      headers: { origin: "https://evil.example", "content-type": "application/json" },
      body: "{}",
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(proxyCasino).not.toHaveBeenCalled();
  });

  it("allows same-origin POST through to proxyCasino", async () => {
    process.env.CASINO_URL = "https://casino.internal";
    process.env.SITE_URL = "https://strictlyjayers.com";
    const req = new Request("https://strictlyjayers.com/casino/api/spin", {
      method: "POST",
      headers: { origin: "https://strictlyjayers.com", "content-type": "application/json" },
      body: "{}",
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(proxyCasino).toHaveBeenCalledTimes(1);
  });
});
