import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  effectiveAllowlist,
  emptyMembersFile,
  upsertMember,
  type HubMembersFile,
} from "@/lib/profile-members";

const mocks = vi.hoisted(() => ({
  getBetsActor: vi.fn(),
  updateHubMembers: vi.fn(),
  dataSourceMode: vi.fn((): "fs" | "gcs" => "fs"),
}));

vi.mock("@/lib/session", () => ({
  getBetsActor: mocks.getBetsActor,
  devBypassEnabled: () => process.env.AUTH_DEV_BYPASS === "1",
}));
vi.mock("@/lib/members-store", () => ({
  updateHubMembers: mocks.updateHubMembers,
}));
vi.mock("@/lib/data-source", () => ({
  dataSourceMode: mocks.dataSourceMode,
}));
vi.mock("@/lib/site", () => ({
  getSiteConfig: () => ({
    siteUrl: "http://localhost:3002",
    fantasyHubUrl: "https://hub.example.test",
  }),
}));

import { PATCH } from "./route";

const email = "member@example.com";
let file: HubMembersFile;
let writes: number;

function request(
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request("http://localhost/api/profile", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.stubEnv("ALLOWED_EMAILS", "");
  vi.stubEnv("AUTH_DEV_BYPASS", "0");
  vi.clearAllMocks();
  mocks.dataSourceMode.mockReturnValue("fs");
  file = upsertMember(emptyMembersFile(), { email });
  writes = 0;
  mocks.getBetsActor.mockResolvedValue({ email, name: "Member" });
  mocks.updateHubMembers.mockImplementation(
    async (mutator: (current: HubMembersFile) => HubMembersFile) => {
      const next = mutator(file);
      file = next;
      writes += 1;
      return next;
    },
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("PATCH /api/profile", () => {
  it("lets a current member update username, bio, and avatar", async () => {
    const response = await PATCH(
      request({
        bio: "Still a member",
        display_name: "CurrentMember",
        avatar_url: "https://example.com/avatar.png",
      }),
    );

    expect(response.status).toBe(200);
    expect(file.members[0]).toMatchObject({
      email,
      bio: "Still a member",
      display_name: "CurrentMember",
      avatar_url: "https://example.com/avatar.png",
    });
    expect(writes).toBe(1);
  });

  it("rejects a signed-out caller", async () => {
    mocks.getBetsActor.mockResolvedValue(null);
    expect((await PATCH(request({ bio: "Nope" }))).status).toBe(403);
    expect(writes).toBe(0);
  });

  it("rejects a removed member despite a valid session", async () => {
    file = emptyMembersFile();
    const response = await PATCH(request({ bio: "A new bio" }));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "membership required" });
    expect(effectiveAllowlist([], file).has(email)).toBe(false);
    expect(writes).toBe(0);
  });

  it("rejects a JSON null body with 400, not 500", async () => {
    const response = await PATCH(request("null"));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid JSON" });
    expect(writes).toBe(0);
  });

  it("rejects an array body with 400", async () => {
    const response = await PATCH(request("[]"));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid JSON" });
    expect(writes).toBe(0);
  });

  it("rejects a primitive body with 400", async () => {
    const response = await PATCH(request("12"));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid JSON" });
    expect(writes).toBe(0);
  });

  it("rejects a non-string display_name without leaking internals", async () => {
    const response = await PATCH(request({ display_name: 12 }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid JSON" });
    expect(writes).toBe(0);
  });

  it("rejects a non-string bio and avatar_url", async () => {
    expect((await PATCH(request({ bio: true }))).status).toBe(400);
    expect((await PATCH(request({ avatar_url: { href: "x" } }))).status).toBe(
      400,
    );
    expect(writes).toBe(0);
  });

  it("accepts application/json with a charset parameter", async () => {
    const response = await PATCH(
      request(
        { bio: "Charset ok" },
        { "Content-Type": "application/json; charset=utf-8" },
      ),
    );
    expect(response.status).toBe(200);
  });

  it("rejects a missing or non-JSON content type with 415", async () => {
    const missing = await PATCH(
      new Request("http://localhost/api/profile", {
        method: "PATCH",
        headers: { Origin: "http://localhost" },
        body: JSON.stringify({ bio: "Nope" }),
      }),
    );
    expect(missing.status).toBe(415);
    expect(await missing.json()).toEqual({ error: "unsupported media type" });

    const plain = await PATCH(
      request({ bio: "Nope" }, { "Content-Type": "text/plain" }),
    );
    expect(plain.status).toBe(415);
    expect(writes).toBe(0);
  });

  it("rejects a cross-origin caller with 403", async () => {
    const response = await PATCH(
      request({ bio: "Nope" }, { Origin: "https://evil.test" }),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "forbidden" });
    expect(writes).toBe(0);
  });

  it("accepts Sec-Fetch-Site same-origin when Origin is omitted", async () => {
    const response = await PATCH(
      new Request("http://localhost/api/profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Sec-Fetch-Site": "same-origin",
        },
        body: JSON.stringify({ bio: "From fetch" }),
      }),
    );
    expect(response.status).toBe(200);
  });

  it("proxies to the hub with JSON content-type and Origin", async () => {
    mocks.dataSourceMode.mockReturnValue("gcs");
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ bio: "proxied" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await PATCH(request({ bio: "proxied" }));
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://hub.example.test/api/profile",
      expect.objectContaining({
        method: "PATCH",
        headers: expect.objectContaining({
          "content-type": "application/json",
          origin: "http://localhost",
        }),
      }),
    );
    expect(writes).toBe(0);
  });

  it("preserves explicit local development bypass", async () => {
    file = emptyMembersFile();
    vi.stubEnv("AUTH_DEV_BYPASS", "1");
    const res = await PATCH(request({ bio: "Local demo" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(file.members[0]).toMatchObject({ email, bio: "Local demo" });
  });

  it("rejects oversize profile bodies with 413 no-store", async () => {
    const res = await PATCH(request({ bio: "x".repeat(20 * 1024) }));
    expect(res.status).toBe(413);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(writes).toBe(0);
  });
});
