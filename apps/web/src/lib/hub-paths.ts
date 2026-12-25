/**
 * Snapshot vs hub-native store roots.
 *
 * Prod Cloud Run uses one RW GCS mount and sets both `SJ_DATA_DIR` and
 * `SJ_HUB_DIR` to `/app/data/sj` (dual FUSE failed PORT probes). Sync skips
 * `platform: hub` and refuses `sport=golf` overwrite. Locally, unset
 * `SJ_HUB_DIR` still defaults to a sibling `data/hub` next to `SJ_DATA_DIR`.
 */

import path from "path";

/** Writable hub-native root (golf, hub_members, auction_room). */
export function hubDataRoot(): string {
  if (process.env.SJ_HUB_DIR) return process.env.SJ_HUB_DIR;
  if (process.env.SJ_DATA_DIR) {
    return path.resolve(process.env.SJ_DATA_DIR, "..", "hub");
  }
  return path.resolve(process.cwd(), "../../data/hub");
}

/** ESPN / synced snapshot roots (read-mostly). */
export function snapshotDataRoots(): string[] {
  const roots = [
    process.env.SJ_DATA_DIR,
    path.resolve(process.cwd(), "../../data/sj"),
    path.resolve(process.cwd(), "../../fixtures/sj"),
    path.resolve(process.cwd(), "fixtures/sj"),
  ].filter((value): value is string => Boolean(value));
  return [...new Set(roots)];
}

const SAFE_LEAGUE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

export function isSafeLeagueId(leagueId: string): boolean {
  return SAFE_LEAGUE_ID_RE.test(leagueId);
}

export function assertSafeLeagueId(leagueId: string): string {
  if (!isSafeLeagueId(leagueId)) {
    throw new Error(`Invalid leagueId: ${leagueId}`);
  }
  return leagueId;
}

/**
 * Resolve path segments under `root` and assert the result stays strictly
 * inside `root` so traversal segments cannot escape the store directory.
 */
export function resolveUnderRoot(root: string, ...segments: string[]): string {
  const resolvedRoot = path.resolve(root);
  const resolvedTarget = path.resolve(resolvedRoot, ...segments);
  if (
    resolvedTarget !== resolvedRoot &&
    !resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`)
  ) {
    throw new Error("Path escapes data root");
  }
  return resolvedTarget;
}

/**
 * All roots to search for league data.
 * Hub root is first so hub-native golf wins over a stale fixture copy.
 */
export function dataRoots(): string[] {
  return [...new Set([hubDataRoot(), ...snapshotDataRoots()])];
}
