import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const authMock = vi.fn();
const readHubMembers = vi.fn();

vi.mock("@/auth", () => ({ auth: () => authMock() }));
vi.mock("@/lib/members-store", () => ({
  readHubMembers: () => readHubMembers(),
}));

async function loadSession() {
  vi.resetModules();
  return import("./session");
}

beforeEach(() => {
  authMock.mockReset();
  readHubMembers.mockReset();
  readHubMembers.mockResolvedValue(null);
  delete process.env.AUTH_DEV_BYPASS;
  delete process.env.SJ_DEV_VIEWER_EMAIL;
  delete process.env.ALLOWED_EMAILS;
});

afterEach(() => {
  delete process.env.AUTH_DEV_BYPASS;
  delete process.env.SJ_DEV_VIEWER_EMAIL;
  delete process.env.ALLOWED_EMAILS;
});

describe("getVibeActor", () => {
  it("returns the signed-in Google email when it is allowlisted", async () => {
    process.env.ALLOWED_EMAILS = "ada@sj.com";
    authMock.mockResolvedValue({
      user: { email: "Ada@SJ.com", name: "Ada", image: "https://example.com/a.png" },
    });
    const { getVibeActor } = await loadSession();
    await expect(getVibeActor()).resolves.toEqual({
      email: "ada@sj.com",
      name: "Ada",
      image: "https://example.com/a.png",
      source: "session",
    });
  });

  it("returns null when there is no session", async () => {
    authMock.mockResolvedValue(null);
    const { getVibeActor } = await loadSession();
    await expect(getVibeActor()).resolves.toBeNull();
  });

  it("returns null when the session email is no longer allowlisted", async () => {
    process.env.ALLOWED_EMAILS = "other@sj.com";
    authMock.mockResolvedValue({
      user: { email: "ada@sj.com", name: "Ada" },
    });
    const { getVibeActor } = await loadSession();
    await expect(getVibeActor()).resolves.toBeNull();
  });

  it("denies everyone when the allowlist is empty", async () => {
    readHubMembers.mockResolvedValue({ members: [] });
    authMock.mockResolvedValue({
      user: { email: "ada@sj.com", name: "Ada" },
    });
    const { getVibeActor } = await loadSession();
    await expect(getVibeActor()).resolves.toBeNull();
  });

  it("uses SJ_DEV_VIEWER_EMAIL under AUTH_DEV_BYPASS", async () => {
    process.env.AUTH_DEV_BYPASS = "1";
    process.env.SJ_DEV_VIEWER_EMAIL = "demo@example.com";
    const { getVibeActor } = await loadSession();
    await expect(getVibeActor()).resolves.toMatchObject({
      email: "demo@example.com",
      source: "bypass",
    });
    expect(authMock).not.toHaveBeenCalled();
  });
});
