import path from "path";
import { afterEach, describe, expect, it } from "vitest";

import { feedPath } from "./feed-store";
import { isSafeLeagueId, resolveUnderRoot } from "./hub-paths";
import { recapFilePath } from "./recap-store";

describe("hub store path traversal hardening", () => {
  const prevHubDir = process.env.SJ_HUB_DIR;

  afterEach(() => {
    if (prevHubDir === undefined) delete process.env.SJ_HUB_DIR;
    else process.env.SJ_HUB_DIR = prevHubDir;
  });

  it("accepts standard league IDs and rejects traversal segments", () => {
    expect(isSafeLeagueId("football-main")).toBe(true);
    expect(isSafeLeagueId("hockey_2027")).toBe(true);

    for (const bad of ["..", "../etc", "a/b", "a\\b", "%2e%2e", ".hidden", ""]) {
      expect(isSafeLeagueId(bad)).toBe(false);
    }
  });

  it("rejects traversal in feedPath and recapFilePath", () => {
    process.env.SJ_HUB_DIR = "/tmp/sj-hub-test";
    expect(feedPath("football-main", 2026)).toBe(
      path.resolve("/tmp/sj-hub-test", "football-main", "2026", "feed.json"),
    );
    expect(() => feedPath("..", 2026)).toThrow(/Invalid leagueId/);
    expect(() => feedPath("../secret", 2026)).toThrow(/Invalid leagueId/);
    expect(() => feedPath("football-main", 2026.5)).toThrow(/Invalid season/);

    expect(() => recapFilePath("/tmp/sj-hub-test", "..", 2026, 1)).toThrow(
      /Invalid leagueId/,
    );
    expect(() => resolveUnderRoot("/tmp/sj-hub-test", "..", "escape")).toThrow(
      /escapes data root/,
    );
  });
});
