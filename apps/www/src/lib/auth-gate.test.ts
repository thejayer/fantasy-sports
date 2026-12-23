import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const readHubMembers = vi.fn();

vi.mock("@/lib/members-store", () => ({
  readHubMembers: () => readHubMembers(),
}));

async function loadGate() {
  vi.resetModules();
  return import("./auth-gate");
}

beforeEach(() => {
  readHubMembers.mockReset();
  readHubMembers.mockResolvedValue(null);
  delete process.env.ALLOWED_EMAILS;
  delete process.env.AUTH_DEV_BYPASS;
});

afterEach(() => {
  delete process.env.ALLOWED_EMAILS;
  delete process.env.AUTH_DEV_BYPASS;
});

describe("allowGoogleSignIn", () => {
  it("admits an ALLOWED_EMAILS address with a verified Google email", async () => {
    process.env.ALLOWED_EMAILS = "ada@sj.com";
    const { allowGoogleSignIn } = await loadGate();
    await expect(allowGoogleSignIn("Ada@SJ.com", true)).resolves.toBe(true);
  });

  it("admits a hub_members.json address", async () => {
    readHubMembers.mockResolvedValue({ members: [{ email: "file@sj.com" }] });
    const { allowGoogleSignIn } = await loadGate();
    await expect(allowGoogleSignIn("file@sj.com", true)).resolves.toBe(true);
  });

  it("denies an unverified Google email even when allowlisted", async () => {
    process.env.ALLOWED_EMAILS = "ada@sj.com";
    const { allowGoogleSignIn } = await loadGate();
    await expect(allowGoogleSignIn("ada@sj.com", false)).resolves.toBe(false);
    await expect(allowGoogleSignIn("ada@sj.com", "true")).resolves.toBe(false);
    await expect(allowGoogleSignIn("ada@sj.com")).resolves.toBe(false);
  });

  it("denies everyone when the allowlist is empty", async () => {
    const { allowGoogleSignIn } = await loadGate();
    await expect(allowGoogleSignIn("ada@sj.com", true)).resolves.toBe(false);
  });

  it("denies a stranger even when AUTH_DEV_BYPASS=1", async () => {
    process.env.ALLOWED_EMAILS = "ada@sj.com";
    process.env.AUTH_DEV_BYPASS = "1";
    const { allowGoogleSignIn } = await loadGate();
    await expect(allowGoogleSignIn("eve@gmail.com", true)).resolves.toBe(false);
  });

  it("denies a missing profile email even under bypass", async () => {
    process.env.AUTH_DEV_BYPASS = "1";
    process.env.ALLOWED_EMAILS = "ada@sj.com";
    const { allowGoogleSignIn } = await loadGate();
    await expect(allowGoogleSignIn(undefined, true)).resolves.toBe(false);
    await expect(allowGoogleSignIn("", true)).resolves.toBe(false);
  });
});

describe("emailOnAllowlist", () => {
  it("re-checks hub_members.json (revocation is immediate)", async () => {
    readHubMembers.mockResolvedValue({ members: [{ email: "ada@sj.com" }] });
    const { emailOnAllowlist } = await loadGate();
    await expect(emailOnAllowlist("ada@sj.com")).resolves.toBe(true);
    readHubMembers.mockResolvedValue({ members: [] });
    await expect(emailOnAllowlist("ada@sj.com")).resolves.toBe(false);
  });
});
