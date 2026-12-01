"""Backfill and nightly NHL stats loads. Pure orchestration over client + store."""

from __future__ import annotations

import datetime as dt
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any
from zoneinfo import ZoneInfo

from nhl.nhl_api import GAME_TYPE_PLAYOFFS, GAME_TYPE_REGULAR, NHLClient
from nhl.stats_db.config import StatsConfig
from nhl.stats_db.parse import (
    game_is_complete,
    parse_boxscore,
    parse_goalie_season,
    parse_player_bio,
    parse_schedule_week,
    parse_skater_season,
    parse_team_row,
    parse_team_season,
    realtime_index,
)
from nhl.stats_db.schema import FIRST_SEASON_ID
from nhl.stats_db.store import MemoryStore, StatsStore

Log = Callable[[str], None]


def _noop_log(_message: str) -> None:
    return None


def now_in_tz(timezone: str) -> dt.datetime:
    return dt.datetime.now(ZoneInfo(timezone))


def today_in_tz(timezone: str) -> dt.date:
    return now_in_tz(timezone).date()


@dataclass
class LoadSummary:
    seasons: list[str] = field(default_factory=list)
    games: int = 0
    skater_game_box: int = 0
    goalie_game_box: int = 0
    team_game_box: int = 0
    skater_season: int = 0
    goalie_season: int = 0
    team_season: int = 0
    players: int = 0
    teams: int = 0
    boxscore_errors: int = 0
    failed_game_ids: list[int] = field(default_factory=list)
    skipped_seasons: list[str] = field(default_factory=list)
    api_calls: int = 0

    def as_dict(self) -> dict[str, Any]:
        return {
            "seasons": self.seasons,
            "skipped_seasons": self.skipped_seasons,
            "games": self.games,
            "skater_game_box": self.skater_game_box,
            "goalie_game_box": self.goalie_game_box,
            "team_game_box": self.team_game_box,
            "skater_season": self.skater_season,
            "goalie_season": self.goalie_season,
            "team_season": self.team_season,
            "players": self.players,
            "teams": self.teams,
            "boxscore_errors": self.boxscore_errors,
            "failed_game_ids": self.failed_game_ids,
            "api_calls": self.api_calls,
        }

    @property
    def failed(self) -> bool:
        return bool(self.boxscore_errors or self.failed_game_ids)


def season_is_started(meta: dict[str, Any], today: dt.date) -> bool:
    start = meta.get("start")
    if not start:
        return True
    try:
        return dt.date.fromisoformat(str(start)[:10]) <= today
    except ValueError:
        return True


def regular_season_over(meta: dict[str, Any], today: dt.date) -> bool:
    end = meta.get("end")
    if not end:
        return False
    try:
        return dt.date.fromisoformat(str(end)[:10]) < today
    except ValueError:
        return False


def playoffs_over(meta: dict[str, Any], today: dt.date) -> bool:
    end = meta.get("playoff_end") or meta.get("end")
    if not end:
        return False
    try:
        return dt.date.fromisoformat(str(end)[:10]) < today
    except ValueError:
        return False


def game_type_complete(meta: dict[str, Any], game_type_id: int, today: dt.date) -> bool:
    if game_type_id == GAME_TYPE_REGULAR:
        return regular_season_over(meta, today)
    if game_type_id == GAME_TYPE_PLAYOFFS:
        return playoffs_over(meta, today)
    return False


def select_seasons(
    seasons: dict[str, dict[str, Any]],
    *,
    start_season: str,
    to_season: str | None,
    today: dt.date,
) -> list[str]:
    floor = start_season or FIRST_SEASON_ID
    ids = []
    for sid in sorted(seasons):
        if sid < floor:
            continue
        if to_season and sid > to_season:
            continue
        if not season_is_started(seasons[sid], today):
            continue
        ids.append(sid)
    return ids


def active_season_ids(
    seasons: dict[str, dict[str, Any]], today: dt.date, start_season: str
) -> list[str]:
    out = []
    for sid in select_seasons(seasons, start_season=start_season, to_season=None, today=today):
        if not playoffs_over(seasons[sid], today):
            out.append(sid)
    return out


def walk_schedule(
    client: NHLClient,
    start: dt.date,
    end: dt.date,
) -> list[dict[str, Any]]:
    """Follow ``nextStartDate`` from the web schedule until ``end`` (inclusive)."""
    seen: set[int] = set()
    games: list[dict[str, Any]] = []
    day = start
    visited: set[str] = set()
    while day <= end:
        key = day.isoformat()
        if key in visited:
            break
        visited.add(key)
        week, next_start = parse_schedule_week(client.schedule_by_date(day))
        for game in week:
            gid = game.get("game_id")
            gdate = game.get("game_date")
            if gid is None or gid in seen:
                continue
            if isinstance(gdate, dt.date) and (gdate < start or gdate > end):
                continue
            seen.add(gid)
            games.append(game)
        if not next_start:
            break
        try:
            nxt = dt.date.fromisoformat(next_start)
        except ValueError:
            break
        if nxt <= day:
            break
        day = nxt
    return games


def _stamp(now: dt.datetime) -> dt.datetime:
    return now if now.tzinfo else now.replace(tzinfo=dt.timezone.utc)


def upsert_teams(client: NHLClient, store: StatsStore, now: dt.datetime) -> int:
    rows = [parse_team_row(r, ingested_at=now) for r in client.teams()]
    payload = [r for r in rows if r is not None]
    return store.merge("teams", payload)


def upsert_season_tables(
    client: NHLClient,
    store: StatsStore,
    *,
    season_id: str,
    game_type_id: int,
    now: dt.datetime,
) -> tuple[int, int, int, int]:
    skater_summary = client.season_report("skater", "summary", season_id, game_type_id)
    try:
        realtime = realtime_index(
            client.season_report("skater", "realtime", season_id, game_type_id)
        )
    except (OSError, TimeoutError, ValueError):
        realtime = {}
    skater_rows = [
        parse_skater_season(
            r, season_id=season_id, game_type_id=game_type_id, realtime=realtime, ingested_at=now
        )
        for r in skater_summary
    ]
    n_skater = store.merge("skater_season", [r for r in skater_rows if r is not None])

    goalie_rows = [
        parse_goalie_season(r, season_id=season_id, game_type_id=game_type_id, ingested_at=now)
        for r in client.season_report("goalie", "summary", season_id, game_type_id)
    ]
    n_goalie = store.merge("goalie_season", [r for r in goalie_rows if r is not None])

    team_rows = [
        parse_team_season(r, season_id=season_id, game_type_id=game_type_id, ingested_at=now)
        for r in client.season_report("team", "summary", season_id, game_type_id)
    ]
    n_team = store.merge("team_season", [r for r in team_rows if r is not None])

    bios = [
        parse_player_bio(r, ingested_at=now)
        for r in (
            client.season_report("skater", "bios", season_id, game_type_id)
            + client.season_report("goalie", "bios", season_id, game_type_id)
        )
    ]
    n_players = store.merge("players", [r for r in bios if r is not None])
    return n_skater, n_goalie, n_team, n_players


def flush_box_batches(
    store: StatsStore,
    batches: dict[str, list[dict[str, Any]]],
    summary: LoadSummary,
) -> None:
    for table, rows in batches.items():
        if not rows:
            continue
        n = store.merge(table, rows)
        setattr(summary, table, getattr(summary, table) + n)
        batches[table] = []


def load_boxscores(
    client: NHLClient,
    store: StatsStore,
    games: list[dict[str, Any]],
    *,
    now: dt.datetime,
    batch_size: int,
    summary: LoadSummary,
    log: Log,
) -> int:
    batches: dict[str, list[dict[str, Any]]] = {
        "skater_game_box": [],
        "goalie_game_box": [],
        "team_game_box": [],
        "games": [],
    }
    loaded = 0
    for index, game in enumerate(games, start=1):
        if not game_is_complete(game):
            batches["games"].append({**game, "ingested_at": now})
            continue
        game_id = int(game["game_id"])
        try:
            doc = client.boxscore(game_id)
        except (OSError, TimeoutError, ValueError) as exc:
            summary.boxscore_errors += 1
            summary.failed_game_ids.append(game_id)
            log(f"  boxscore {game_id} failed: {exc}")
            batches["games"].append({**game, "ingested_at": now})
            continue
        parsed = parse_boxscore(doc, fallback_game=game, ingested_at=now)
        if not parsed["games"]:
            summary.boxscore_errors += 1
            summary.failed_game_ids.append(game_id)
            log(f"  boxscore {game_id} empty")
            batches["games"].append({**game, "ingested_at": now})
            continue
        for table, rows in parsed.items():
            batches[table].extend(rows)
        loaded += 1
        if index % batch_size == 0:
            flush_box_batches(store, batches, summary)
    flush_box_batches(store, batches, summary)
    return loaded


def _window_for_game_type(
    meta: dict[str, Any], game_type_id: int
) -> tuple[dt.date | None, dt.date | None]:
    start = None
    end = None
    try:
        start = dt.date.fromisoformat(str(meta.get("start") or "")[:10])
    except ValueError:
        start = None
    if game_type_id == GAME_TYPE_REGULAR:
        try:
            end = dt.date.fromisoformat(str(meta.get("end") or "")[:10])
        except ValueError:
            end = None
    else:
        try:
            end = dt.date.fromisoformat(str((meta.get("playoff_end") or meta.get("end") or "")[:10]))
        except ValueError:
            end = None
        # Playoffs start after the regular season; walk from RS end if we have it.
        if meta.get("end"):
            try:
                rs_end = dt.date.fromisoformat(str(meta["end"])[:10])
                start = rs_end
            except ValueError:
                pass
    return start, end


def load_season_game_type(
    client: NHLClient,
    store: StatsStore,
    *,
    season_id: str,
    game_type_id: int,
    meta: dict[str, Any],
    config: StatsConfig,
    now: dt.datetime,
    today: dt.date,
    summary: LoadSummary,
    log: Log,
) -> None:
    start, end = _window_for_game_type(meta, game_type_id)
    if start is None or end is None:
        log(f"  skip {season_id} game_type={game_type_id}: missing season dates")
        return
    end = min(end, today)
    if end < start:
        log(f"  skip {season_id} game_type={game_type_id}: no dates through {today.isoformat()}")
        return
    games = [
        g
        for g in walk_schedule(client, start, end)
        if g.get("game_type_id") == game_type_id and str(g.get("season_id")) == str(season_id)
    ]
    stamped = [{**g, "ingested_at": now} for g in games]
    n_games = store.merge("games", stamped)
    summary.games += n_games
    failed_before = len(summary.failed_game_ids)
    boxed = load_boxscores(
        client,
        store,
        games,
        now=now,
        batch_size=config.boxscore_batch,
        summary=summary,
        log=log,
    )
    n_sk, n_g, n_t, n_p = upsert_season_tables(
        client, store, season_id=season_id, game_type_id=game_type_id, now=now
    )
    summary.skater_season += n_sk
    summary.goalie_season += n_g
    summary.team_season += n_t
    summary.players += n_p
    failed_here = summary.failed_game_ids[failed_before:]
    status = "done" if not failed_here else "error"
    store.set_checkpoint(
        {
            "season_id": season_id,
            "game_type_id": game_type_id,
            "status": status,
            "games_upserted": n_games,
            "boxscores_upserted": boxed,
            "updated_at": now,
        }
    )
    log(
        f"  {season_id} game_type={game_type_id}: games={n_games} "
        f"boxscores={boxed} skater_season={n_sk} goalie_season={n_g} "
        f"team_season={n_t} players={n_p} status={status}"
        + (f" failed={failed_here}" if failed_here else "")
    )


def run_backfill(
    client: NHLClient,
    store: StatsStore,
    config: StatsConfig,
    *,
    from_season: str | None = None,
    to_season: str | None = None,
    restart: bool = False,
    today: dt.date | None = None,
    now: dt.datetime | None = None,
    log: Log = _noop_log,
    ensure: bool = False,
) -> LoadSummary:
    today = today or today_in_tz(config.timezone)
    now = _stamp(now or now_in_tz(config.timezone))
    summary = LoadSummary()
    if ensure:
        store.ensure()
    seasons = client.seasons()
    start = from_season or config.start_season or FIRST_SEASON_ID
    wanted = select_seasons(seasons, start_season=start, to_season=to_season, today=today)
    summary.teams = upsert_teams(client, store, now)
    for season_id in wanted:
        meta = seasons[season_id]
        for game_type_id in config.game_types:
            prior = None if restart else store.checkpoint(season_id, game_type_id)
            already_done = (
                prior
                and str(prior.get("status")) == "done"
                and game_type_complete(meta, game_type_id, today)
            )
            if already_done:
                summary.skipped_seasons.append(f"{season_id}:{game_type_id}")
                log(f"skip {season_id} game_type={game_type_id} (checkpoint done)")
                continue
            if season_id not in summary.seasons:
                summary.seasons.append(season_id)
            load_season_game_type(
                client,
                store,
                season_id=season_id,
                game_type_id=game_type_id,
                meta=meta,
                config=config,
                now=now,
                today=today,
                summary=summary,
                log=log,
            )
    summary.api_calls = client.calls
    return summary


def run_nightly(
    client: NHLClient,
    store: StatsStore,
    config: StatsConfig,
    *,
    day: dt.date | None = None,
    today: dt.date | None = None,
    now: dt.datetime | None = None,
    log: Log = _noop_log,
    ensure: bool = False,
) -> LoadSummary:
    today = today or today_in_tz(config.timezone)
    day = day or (today - dt.timedelta(days=1))
    now = _stamp(now or now_in_tz(config.timezone))
    summary = LoadSummary()
    if ensure:
        store.ensure()
    summary.teams = upsert_teams(client, store, now)
    week, _next = parse_schedule_week(client.schedule_by_date(day))
    games = [g for g in week if g.get("game_date") == day]
    load_boxscores(
        client,
        store,
        games,
        now=now,
        batch_size=config.boxscore_batch,
        summary=summary,
        log=log,
    )
    seasons = client.seasons()
    for season_id in active_season_ids(seasons, today, config.start_season):
        summary.seasons.append(season_id)
        meta = seasons[season_id]
        for game_type_id in config.game_types:
            if game_type_id == GAME_TYPE_PLAYOFFS and not regular_season_over(meta, today):
                continue
            n_sk, n_g, n_t, n_p = upsert_season_tables(
                client, store, season_id=season_id, game_type_id=game_type_id, now=now
            )
            summary.skater_season += n_sk
            summary.goalie_season += n_g
            summary.team_season += n_t
            summary.players += n_p
    summary.api_calls = client.calls
    log(
        f"nightly {day.isoformat()}: games={summary.games} "
        f"skater_box={summary.skater_game_box} goalie_box={summary.goalie_game_box} "
        f"calls={summary.api_calls}"
    )
    return summary


def build_live_client(config: StatsConfig) -> NHLClient:
    return NHLClient(
        throttle=config.throttle,
        timeout=config.timeout,
        attempts=config.attempts,
    )


def build_store(config: StatsConfig, *, dry_run: bool) -> StatsStore:
    if dry_run:
        return MemoryStore()
    from nhl.stats_db.store import BigQueryStore

    return BigQueryStore(config)
