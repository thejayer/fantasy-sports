// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getLatestLeagues: vi.fn(),
  getLeagueSnapshot: vi.fn(),
  getViewer: vi.fn(),
}));

vi.mock("@/lib/data", () => ({
  getLatestLeagues: mocks.getLatestLeagues,
  getLeagueSnapshot: mocks.getLeagueSnapshot,
}));

vi.mock("@/lib/viewer", () => ({
  getViewer: mocks.getViewer,
}));

vi.mock("@/lib/session", () => ({
  devBypassEnabled: () => process.env.AUTH_DEV_BYPASS === "1",
}));

import LeaguesPage from "@/app/leagues/page";

const baseViewer = {
  email: "member@example.com",
  name: "Member",
  displayName: null,
  bio: null,
  imageUrl: null,
  avatarOverride: null,
  handle: "member",
  isAdmin: false,
  franchises: [],
  source: "session" as const,
};

beforeEach(() => {
  mocks.getLatestLeagues.mockResolvedValue([]);
  mocks.getLeagueSnapshot.mockResolvedValue(null);
  mocks.getViewer.mockResolvedValue(baseViewer);
  vi.stubEnv("AUTH_DEV_BYPASS", "");
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("LeaguesPage Create golf league CTA", () => {
  it("hides the link for non-admin members when dev bypass is off", async () => {
    render(await LeaguesPage());
    expect(screen.queryByRole("link", { name: /Create golf league/i })).toBeNull();
  });

  it("shows the link for admins", async () => {
    mocks.getViewer.mockResolvedValue({ ...baseViewer, isAdmin: true });
    render(await LeaguesPage());
    const link = screen.getByRole("link", { name: /Create golf league/i });
    expect(link.getAttribute("href")).toBe("/leagues/new");
  });

  it("shows the link when AUTH_DEV_BYPASS=1", async () => {
    vi.stubEnv("AUTH_DEV_BYPASS", "1");
    render(await LeaguesPage());
    const link = screen.getByRole("link", { name: /Create golf league/i });
    expect(link.getAttribute("href")).toBe("/leagues/new");
  });
});
