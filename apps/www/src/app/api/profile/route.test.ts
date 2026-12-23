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
  dataSourceMode: vi.fn(() => "fs" as const),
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
  getSiteConfig: () => ({ fantasyHubUrl: "https://hub.example.test" }),
}));

import { PATCH } from "./route";

const email = "member@example.com";
let file: HubMembersFile;
let writes: number;

function request(body: Record<string, unknown>): Request {
  return new Request("http://localhost/api/profile", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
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

afterEach(() => vi.unstubAllEnvs());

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
    const response = await PATCH(
      new Request("http://localhost/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: "null",
      }),
    );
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

  it("preserves explicit local development bypass", async () => {
    file = emptyMembersFile();
    vi.stubEnv("AUTH_DEV_BYPASS", "1");
    expect((await PATCH(request({ bio: "Local demo" }))).status).toBe(200);
    expect(file.members[0]).toMatchObject({ email, bio: "Local demo" });
  });
});
