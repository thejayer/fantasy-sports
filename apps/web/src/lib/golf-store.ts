/**
 * Server-only golf snapshot writer (Node `fs`). Keep out of client bundles.
 *
 * Writes under `SJ_HUB_DIR` (see hub-paths) so ESPN sync/backfill never share
 * season directories or index.json with hub-native golf.
 */

import { promises as fs } from "fs";
import path from "path";

import type { buildGolfSnapshot } from "@/lib/golf";
import { hubDataRoot, snapshotDataRoots } from "@/lib/hub-paths";
import { mutateGolfDocument } from "@/lib/golf-document-store";
import type { GolfLineupsFile } from "@/lib/golf-lineup";
import { assertGolfWritesEnabled } from "@/lib/golf-rollout-gate";

export class GolfLeagueExistsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GolfLeagueExistsError";
  }
}

async function readIndex(
  root: string,
): Promise<{ generated_at?: string; leagues: Array<Record<string, unknown>> }> {
  try {
    const raw = await fs.readFile(path.join(root, "index.json"), "utf8");
    const parsed = JSON.parse(raw) as {
      generated_at?: string;
      leagues?: Array<Record<string, unknown>>;
    };
    return { generated_at: parsed.generated_at, leagues: parsed.leagues ?? [] };
  } catch {
    return { leagues: [] };
  }
}

/**
 * Write a v2 golf season into the hub store and upsert that store's index.json.
 * Hub index lists golf only — ESPN leagues come from the snapshot root index
 * and are merged at read time in getLeagueIndex.
 */
export async function writeGolfLeagueSnapshot(
  snapshot: ReturnType<typeof buildGolfSnapshot>,
  options: { preserveLineups?: boolean; createOnly?: boolean } = {},
): Promise<{ root: string; path: string }> {
  assertGolfWritesEnabled();
  const root = hubDataRoot();
  const seasonDir = path.join(
    root,
    snapshot.league_id,
    String(snapshot.season),
  );
  // Refuse to shadow any existing non-golf league across configured roots.
  const roots = [...new Set([root, ...snapshotDataRoots()])];
  for (const candidateRoot of roots) {
    const idx = await readIndex(candidateRoot);
    if (
      idx.leagues.some(
        (row) =>
          row.league_id === snapshot.league_id &&
          String(row.sport ?? "") !== "golf",
      )
    ) {
      throw new GolfLeagueExistsError(
        `league "${snapshot.league_id}" already exists for another sport`,
      );
    }
  }
  if (options.createOnly) {
    const hubIndex = await readIndex(root);
    const inIndex = hubIndex.leagues.some(
      (row) =>
        row.league_id === snapshot.league_id &&
        Number(row.season) === snapshot.season,
    );
    const onDisk = await fs
      .access(path.join(seasonDir, "manifest.json"))
      .then(() => true)
      .catch(() => false);
    if (inIndex || onDisk) {
      throw new GolfLeagueExistsError(
        `golf league "${snapshot.league_id}" (${snapshot.season}) already exists`,
      );
    }
  }
  const standingsTeams = snapshot.teams.map((team) => ({
    team_id: team.team_id,
    name: team.name,
    abbrev: team.abbrev,
    owners: team.owners,
    logo_url: team.logo_url,
    wins: team.wins,
    losses: team.losses,
    ties: team.ties,
    win_pct: team.win_pct,
    points_for: team.points_for,
    points_against: team.points_against,
    standing: team.standing,
    division: team.division,
  }));
  const rosterById: Record<string, unknown[]> = {};
  for (const team of snapshot.teams) {
    rosterById[String(team.team_id)] = team.roster ?? [];
  }
  const lineups: GolfLineupsFile =
    "lineups" in snapshot && snapshot.lineups
      ? snapshot.lineups
      : {
          period_label: snapshot.period_label,
          current_event_id: null,
          events: [],
          teams: {},
        };
  const scoreboard =
    "scoreboard" in snapshot && snapshot.scoreboard
      ? snapshot.scoreboard
      : {
          period_label: snapshot.period_label,
          current_event_id: null,
          events: [],
        };
  const files = {
    "standings.json": {
      scoring_type: snapshot.scoring_type,
      current_week: snapshot.current_week,
      period_label: snapshot.period_label,
      teams: standingsTeams,
    },
    "rosters.json": { teams: rosterById, players: snapshot.players ?? [] },
    "matchups.json": { period_label: snapshot.period_label, teams: {} },
    "draft.json": { draft: snapshot.draft ?? [] },
    "settings.json": { settings: snapshot.settings },
    "transactions.json": { transactions: [] },
    "free_agents.json": { free_agents: snapshot.free_agents ?? [] },
    "lineups.json": lineups,
    "scoreboard.json": scoreboard,
  } as const;

  // Decide preservation and create-only uniqueness before publishing any replacement roster/standings.
  // Ordinary explicit league recreation still replaces all its concerns.
  await mutateGolfDocument<GolfLineupsFile, void>(`${snapshot.league_id}/${snapshot.season}/lineups.json`, current => {
    if (options.createOnly && current !== null) {
      throw new GolfLeagueExistsError(
        `golf league "${snapshot.league_id}" (${snapshot.season}) already exists`,
      );
    }
    if (options.preserveLineups && current && Object.keys(current.teams).length) {
      const rosters = new Map(snapshot.teams.filter(t => t.roster.length).map(t =>
        [String(t.team_id), new Set(t.roster.map(p => Number(p.id)))]));
      const sameTeams = Object.keys(current.teams).sort().join() === [...rosters.keys()].sort().join();
      const sameEvents = current.events.map(e => e.event_id).sort().join() === lineups.events.map(e => e.event_id).sort().join();
      const compatible = sameTeams && sameEvents && Object.entries(current.teams).every(([id, events]) =>
        Object.values(events).every(lined => [...lined.starters, lined.captain, lined.alt1, lined.alt2]
          .filter(p => p != null).every(p => rosters.get(id)!.has(Number(p)))));
      if (!compatible) throw new Error("cannot preserve lineups for a different roster or event schedule");
      return { result: undefined };
    }
    return { value: lineups, result: undefined };
  });

  await fs.mkdir(seasonDir, { recursive: true });
  for (const [name, payload] of Object.entries(files)) {
    if (name === "lineups.json") continue;
    await fs.writeFile(
      path.join(seasonDir, name),
      `${JSON.stringify(payload, null, 2)}\n`,
      "utf8",
    );
  }

  const manifestRel = `${snapshot.league_id}/${snapshot.season}/manifest.json`;
  const manifest = {
    schema_version: 2,
    league_id: snapshot.league_id,
    espn_league_id: null,
    sport: "golf",
    format: snapshot.format,
    season: snapshot.season,
    name: snapshot.name,
    short_name: snapshot.short_name,
    team_count: snapshot.team_count,
    synced_at: snapshot.synced_at,
    files: {
      standings: "standings.json",
      rosters: "rosters.json",
      matchups: "matchups.json",
      draft: "draft.json",
      settings: "settings.json",
      transactions: "transactions.json",
      free_agents: "free_agents.json",
      lineups: "lineups.json",
      scoreboard: "scoreboard.json",
    },
  };
  await fs.writeFile(
    path.join(root, manifestRel),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );

  // Keep hub index golf-only (plus any other hub-native rows already there).
  // Do not seed ESPN fixtures into the hub index — getLeagueIndex merges roots.
  const index = await readIndex(root);
  const entry = {
    league_id: snapshot.league_id,
    espn_league_id: null,
    name: snapshot.name,
    sport: "golf",
    format: snapshot.format,
    season: snapshot.season,
    team_count: snapshot.team_count,
    synced_at: snapshot.synced_at,
    path: manifestRel,
  };
  const leagues = index.leagues.filter(
    (row) =>
      !(
        row.league_id === entry.league_id &&
        Number(row.season) === entry.season
      ),
  );
  leagues.push(entry);
  leagues.sort((a, b) => {
    const id = String(a.league_id).localeCompare(String(b.league_id));
    if (id) return id;
    return Number(b.season) - Number(a.season);
  });
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(
    path.join(root, "index.json"),
    `${JSON.stringify({ generated_at: new Date().toISOString(), leagues }, null, 2)}\n`,
    "utf8",
  );

  return { root, path: manifestRel };
}
