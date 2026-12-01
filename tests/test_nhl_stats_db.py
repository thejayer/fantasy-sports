"""NHL stats warehouse — canned JSON, no live network, mock BigQuery."""

from __future__ import annotations

import datetime as dt
import io
import json
import urllib.error
from email.message import Message
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from typer.testing import CliRunner

from nhl.nhl_api import STATS, WEB, NHLClient, http_fetch, parse_seasons, season_id
from nhl.stats_db.config import StatsConfig, resolve_project
from nhl.stats_db.parse import (
    game_is_complete,
    parse_boxscore,
    parse_schedule_week,
    parse_team_row,
    toi_seconds,
)
from nhl.stats_db.pipeline import run_backfill, run_nightly, select_seasons
from nhl.stats_db.schema import (
    GAME_TABLES,
    TABLES_BY_NAME,
    merge_sql,
)
from nhl.stats_db.store import BigQueryStore, MemoryStore, json_rows

FIXTURES = Path(__file__).parent / "fixtures" / "nhl" / "stats"


def load(name: str):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def _stats_fetch(url, params=None):
    params = params or {}
    cayenne = str(params.get("cayenneExp") or "")
    if url == f"{STATS}/season":
        return load("season.json")
    if url == f"{STATS}/team":
        return load("teams.json")
    if url.startswith(f"{WEB}/schedule/"):
        day = url.rsplit("/", 1)[-1]
        if day.startswith("2010-10"):
            return load("schedule_2010.json")
        if day.startswith("2011-04"):
            return load("schedule_playoff.json")
        if day.startswith("2026-10"):
            return load("schedule_week.json")
        return {"gameWeek": [], "nextStartDate": None}
    if url.startswith(f"{WEB}/gamecenter/") and url.endswith("/boxscore"):
        gid = url.split("/")[-2]
        mapping = {
            "2026020001": "boxscore.json",
            "2010030111": "boxscore_playoff.json",
            "2010020001": "boxscore_2010.json",
        }
        if gid not in mapping:
            raise AssertionError(gid)
        return load(mapping[gid])
    if url == f"{STATS}/skater/summary":
        return load("skater_summary.json")
    if url == f"{STATS}/skater/realtime":
        return load("skater_realtime.json")
    if url == f"{STATS}/skater/bios":
        return load("skater_bios.json")
    if url == f"{STATS}/goalie/summary":
        return load("goalie_summary.json")
    if url == f"{STATS}/goalie/bios":
        return load("goalie_bios.json")
    if url == f"{STATS}/team/summary":
        return load("team_summary.json")
    raise AssertionError(f"{url} {cayenne}")


@pytest.fixture
def client():
    return NHLClient(fetch=_stats_fetch, throttle=0.0)


@pytest.fixture
def config():
    return StatsConfig(project="test-project", throttle=0.0, boxscore_batch=2)


# ---------- parsers ----------


def test_toi_seconds_parses_clock_and_numeric():
    assert toi_seconds("21:04") == 1264
    assert toi_seconds("1:02:03") == 3723
    assert toi_seconds(90) == 90
    assert toi_seconds("") is None
    assert toi_seconds(None) is None


def test_parse_schedule_week_drops_preseason_and_dedupes():
    games, nxt = parse_schedule_week(load("schedule_week.json"))
    assert nxt == "2026-10-14"
    ids = [g["game_id"] for g in games]
    assert ids == [2026020001, 2026020002]
    assert games[0]["game_type_id"] == 2
    assert games[0]["home_abbrev"] == "TOR"
    assert games[0]["away_score"] == 2
    assert game_is_complete(games[0]) is True
    assert game_is_complete(games[1]) is False


def test_parse_boxscore_splits_skaters_goalies_teams():
    now = dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc)
    parsed = parse_boxscore(load("boxscore.json"), ingested_at=now)
    assert parsed["games"][0]["home_score"] == 4
    skaters = {r["player_id"]: r for r in parsed["skater_game_box"]}
    assert skaters[9000002]["goals"] == 2
    assert skaters[9000002]["pp_assists"] == 1  # pp points 2 − pp goals 1
    assert skaters[9000002]["toi_seconds"] == 1264
    assert skaters[9000002]["ev_toi_seconds"] == 960
    assert skaters[9000003]["pp_assists"] == 1
    goalies = {r["player_id"]: r for r in parsed["goalie_game_box"]}
    assert goalies[9000004]["decision"] == "W"
    assert goalies[9000010]["starter"] is True
    teams = {r["team_id"]: r for r in parsed["team_game_box"]}
    assert teams[10]["is_home"] is True and teams[10]["won"] is True
    assert teams[6]["goals_against"] == 4


def test_parse_seasons_keeps_playoff_end_and_skips_nothing():
    seasons = parse_seasons(load("season.json"))
    assert seasons["20102011"]["playoff_end"] == "2011-06-15"
    assert seasons["20102011"]["end"] == "2011-04-10"


def test_parse_team_row_keeps_historical_arizona():
    now = dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc)
    rows = [parse_team_row(r, ingested_at=now) for r in load("teams.json")["data"]]
    abbrevs = {r["abbrev"] for r in rows if r}
    assert abbrevs == {"TOR", "BOS", "ARI"}


def test_select_seasons_floors_at_2010_and_skips_future(config):
    seasons = parse_seasons(load("season.json"))
    today = dt.date(2026, 12, 1)
    ids = select_seasons(
        seasons, start_season=config.start_season, to_season=None, today=today
    )
    assert ids == ["20102011", "20262027"]


# ---------- pipeline / checkpoints ----------


def test_backfill_is_idempotent_and_resumable(client, config):
    store = MemoryStore()
    today = dt.date(2026, 12, 1)
    first = run_backfill(client, store, config, today=today, now=dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc))
    assert "20102011" in first.seasons and "20262027" in first.seasons
    assert store.count("games") >= 3
    assert store.count("skater_game_box") >= 2
    assert store.count("goalie_game_box") >= 2
    assert store.count("team_game_box") >= 2
    assert store.count("players") >= 1
    assert store.count("skater_season") >= 1
    assert store.checkpoint("20102011", 2)["status"] == "done"
    first_box = store.count("skater_game_box")
    # Completed 2010-11 is skipped on resume; 2026-27 is still active so it reloads.
    second = run_backfill(
        NHLClient(fetch=_stats_fetch, throttle=0.0),
        store,
        config,
        today=today,
        now=dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc),
    )
    assert "20102011:2" in second.skipped_seasons
    assert "20102011:3" in second.skipped_seasons
    assert store.count("skater_game_box") == first_box
    # Natural keys never duplicate.
    assert len(store.tables["skater_game_box"]) == store.count("skater_game_box")


def test_backfill_from_season_skips_earlier(client, config):
    store = MemoryStore()
    summary = run_backfill(
        client,
        store,
        config,
        from_season="20262027",
        today=dt.date(2026, 12, 1),
        now=dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc),
    )
    assert summary.seasons == ["20262027"]
    game_ids = {row["game_id"] for row in store.tables["games"].values()}
    assert 2026020001 in game_ids
    assert 2010020001 not in game_ids


def test_restart_reloads_completed_season(client, config):
    store = MemoryStore()
    kwargs = {
        "today": dt.date(2026, 12, 1),
        "now": dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc),
    }
    run_backfill(client, store, config, **kwargs)
    again = run_backfill(
        NHLClient(fetch=_stats_fetch, throttle=0.0),
        store,
        config,
        restart=True,
        from_season="20102011",
        to_season="20102011",
        **kwargs,
    )
    assert again.skipped_seasons == []
    assert "20102011" in again.seasons


def test_backfill_does_not_mark_done_when_boxscore_fails(config):
    """A failed boxscore leaves the season/game type retryable."""
    blows = {"n": 0}

    def fetch(url, params=None):
        if url.endswith("/2010020001/boxscore"):
            blows["n"] += 1
            if blows["n"] == 1:
                raise TimeoutError("nhl timeout")
        return _stats_fetch(url, params)

    store = MemoryStore()
    kwargs = {
        "today": dt.date(2026, 12, 1),
        "now": dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc),
        "from_season": "20102011",
        "to_season": "20102011",
    }
    first = run_backfill(NHLClient(fetch=fetch, throttle=0.0), store, config, **kwargs)
    assert 2010020001 in first.failed_game_ids
    assert first.boxscore_errors == 1
    assert first.failed is True
    assert store.checkpoint("20102011", 2)["status"] == "error"
    # Playoffs for this fixture still complete.
    assert store.checkpoint("20102011", 3)["status"] == "done"

    second = run_backfill(NHLClient(fetch=fetch, throttle=0.0), store, config, **kwargs)
    assert "20102011:2" not in second.skipped_seasons
    assert "20102011:3" in second.skipped_seasons
    assert 2010020001 not in second.failed_game_ids
    assert second.boxscore_errors == 0
    assert store.checkpoint("20102011", 2)["status"] == "done"
    assert store.count("skater_game_box") >= 1


def test_nightly_records_failed_game_ids(config):
    def fetch(url, params=None):
        if url.endswith("/2026020001/boxscore"):
            raise TimeoutError("nhl timeout")
        return _stats_fetch(url, params)

    summary = run_nightly(
        NHLClient(fetch=fetch, throttle=0.0),
        MemoryStore(),
        config,
        day=dt.date(2026, 10, 7),
        today=dt.date(2026, 12, 1),
        now=dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc),
    )
    assert summary.failed_game_ids == [2026020001]
    assert summary.boxscore_errors == 1
    assert summary.failed is True


def test_nightly_loads_yesterday_and_refreshes_active_season(client, config):
    store = MemoryStore()
    summary = run_nightly(
        client,
        store,
        config,
        day=dt.date(2026, 10, 7),
        today=dt.date(2026, 12, 1),
        now=dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc),
    )
    assert summary.games == 1
    assert store.count("skater_game_box") == 3
    assert store.count("goalie_game_box") == 2
    assert summary.skater_season >= 1
    assert "20262027" in summary.seasons
    # Playoffs have not started — no game_type 3 season refresh required, but RS yes.


def test_nightly_ignores_other_days_in_the_week(client, config):
    store = MemoryStore()
    summary = run_nightly(
        client,
        store,
        config,
        day=dt.date(2026, 10, 9),
        today=dt.date(2026, 12, 1),
        now=dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc),
    )
    assert summary.games == 0
    assert summary.skater_game_box == 0


def test_ensure_is_opt_in(client, config):
    store = MemoryStore()
    run_backfill(
        client,
        store,
        config,
        from_season="20262027",
        today=dt.date(2026, 12, 1),
        now=dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc),
        ensure=False,
    )
    assert store.ensure_calls == 0
    run_nightly(
        NHLClient(fetch=_stats_fetch, throttle=0.0),
        store,
        config,
        day=dt.date(2026, 10, 7),
        today=dt.date(2026, 12, 1),
        now=dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc),
        ensure=True,
    )
    assert store.ensure_calls == 1


def test_preseason_never_lands_in_games(client, config):
    store = MemoryStore()
    run_backfill(
        client,
        store,
        config,
        from_season="20262027",
        today=dt.date(2026, 12, 1),
        now=dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc),
    )
    types = {row["game_type_id"] for row in store.tables["games"].values()}
    assert 1 not in types


# ---------- schema / MERGE ----------


def test_game_tables_are_partitioned_by_game_date():
    for spec in GAME_TABLES:
        assert spec.partition_field == "game_date"
        assert spec.clustering_fields


def test_merge_sql_uses_natural_keys_and_all_columns():
    spec = TABLES_BY_NAME["skater_game_box"]
    sql = merge_sql("proj", "nhl_stats", spec)
    assert "MERGE `proj.nhl_stats.skater_game_box`" in sql
    assert "USING `proj.nhl_stats._stg_skater_game_box`" in sql
    assert "T.game_id = S.game_id AND T.player_id = S.player_id" in sql
    assert "WHEN MATCHED THEN UPDATE SET" in sql
    assert "WHEN NOT MATCHED THEN INSERT" in sql
    for col in spec.column_names:
        assert col in sql
    unique = merge_sql("proj", "nhl_stats", spec, staging_name="_stg_skater_game_box_abc123")
    assert "USING `proj.nhl_stats._stg_skater_game_box_abc123`" in unique


def test_json_rows_serializes_dates():
    spec = TABLES_BY_NAME["games"]
    rows = json_rows(
        spec,
        [
            {
                "game_id": 1,
                "game_date": dt.date(2026, 10, 7),
                "ingested_at": dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc),
            }
        ],
    )
    assert rows[0]["game_date"] == "2026-10-07"
    assert rows[0]["ingested_at"].startswith("2026-12-01")


def test_bigquery_store_ensure_and_merge_use_staging(monkeypatch, config):
    bq = MagicMock()
    bq.WriteDisposition.WRITE_TRUNCATE = "WRITE_TRUNCATE"
    bq.TimePartitioningType.DAY = "DAY"
    bq.SchemaField = lambda name, field_type: (name, field_type)
    bq.TimePartitioning = MagicMock()
    bq.LoadJobConfig = MagicMock()
    bq.QueryJobConfig = MagicMock()
    bq.ScalarQueryParameter = MagicMock()
    bq.Dataset = MagicMock()
    bq.Table = MagicMock()
    client = MagicMock()
    load_job = MagicMock()
    query_job = MagicMock()
    query_job.result.return_value = []
    client.load_table_from_json.return_value = load_job
    client.query.return_value = query_job

    monkeypatch.setattr("nhl.stats_db.store._import_bq", lambda: bq)
    store = BigQueryStore(config, client=client)
    store.ensure()
    client.create_dataset.assert_called_once()
    # destination tables only — staging is created per merge and dropped
    assert client.create_table.call_count == len(TABLES_BY_NAME)

    n = store.merge(
        "teams",
        [{"team_id": 10, "abbrev": "TOR", "name": "Toronto Maple Leafs"}],
    )
    assert n == 1
    load_id = client.load_table_from_json.call_args.args[1]
    staging_name = load_id.rsplit(".", 1)[-1]
    assert staging_name.startswith("_stg_teams_")
    assert staging_name != "_stg_teams"
    sql = client.query.call_args.args[0]
    assert "MERGE `test-project.nhl_stats.teams`" in sql
    assert f"USING `test-project.nhl_stats.{staging_name}`" in sql
    client.delete_table.assert_called_with(load_id, not_found_ok=True)
    created = client.create_table.call_args_list[-1].args[0]
    assert created.expires is not None

    store.merge(
        "teams",
        [{"team_id": 6, "abbrev": "BOS", "name": "Boston Bruins"}],
    )
    second_id = client.load_table_from_json.call_args.args[1]
    assert second_id != load_id
    assert second_id.rsplit(".", 1)[-1].startswith("_stg_teams_")
    assert store.merge("teams", []) == 0


def test_resolve_project_reads_env(monkeypatch):
    monkeypatch.delenv("SJ_NHL_STATS_PROJECT", raising=False)
    monkeypatch.delenv("GCP_PROJECT", raising=False)
    monkeypatch.delenv("GOOGLE_CLOUD_PROJECT", raising=False)
    assert resolve_project() == ""
    monkeypatch.setenv("GCP_PROJECT", "from-env")
    assert resolve_project() == "from-env"
    assert resolve_project("explicit") == "explicit"


# ---------- HTTP retries ----------


def test_http_fetch_retries_429_then_succeeds(monkeypatch):
    sleeps: list[float] = []
    monkeypatch.setattr("nhl.nhl_api.time.sleep", sleeps.append)
    headers = Message()
    headers["Retry-After"] = "1.5"
    error = urllib.error.HTTPError(
        "https://api-web.nhle.com/v1/x", 429, "Too Many", headers, io.BytesIO(b"")
    )

    class _Resp:
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def read(self):
            return b'{"ok": true}'

    calls = {"n": 0}

    def urlopen(_req, timeout=None):
        calls["n"] += 1
        if calls["n"] == 1:
            raise error
        return _Resp()

    monkeypatch.setattr("nhl.nhl_api.urllib.request.urlopen", urlopen)
    doc = http_fetch("https://api-web.nhle.com/v1/x", attempts=3)
    assert doc == {"ok": True}
    assert sleeps == [1.5]


def test_http_fetch_does_not_retry_404(monkeypatch):
    headers = Message()
    error = urllib.error.HTTPError(
        "https://api-web.nhle.com/v1/x", 404, "No", headers, io.BytesIO(b"")
    )
    monkeypatch.setattr(
        "nhl.nhl_api.urllib.request.urlopen",
        lambda *a, **k: (_ for _ in ()).throw(error),
    )
    with pytest.raises(urllib.error.HTTPError) as caught:
        http_fetch("https://api-web.nhle.com/v1/x", attempts=5)
    assert caught.value.code == 404


def test_season_report_honors_playoff_game_type(client):
    rows = client.season_report("skater", "summary", "20102011", 3)
    assert len(rows) == 1
    # Default remains regular season (hub callers).
    calls: list = []

    def fetch(url, params=None):
        calls.append(params)
        return {"data": []}

    NHLClient(fetch=fetch, throttle=0.0).season_report("skater", "summary", "20252026")
    assert "gameTypeId=2" in calls[0]["cayenneExp"]


def test_season_id_helper_unchanged():
    assert season_id(2027) == "20262027"


# ---------- CLI ----------


def test_cli_help_and_missing_project(monkeypatch):
    runner = CliRunner()
    from nhl.stats_db import cli as cli_mod

    result = runner.invoke(cli_mod.app, ["--help"])
    assert result.exit_code == 0
    assert "backfill" in result.stdout and "nightly" in result.stdout
    monkeypatch.delenv("SJ_NHL_STATS_PROJECT", raising=False)
    monkeypatch.delenv("GCP_PROJECT", raising=False)
    monkeypatch.delenv("GOOGLE_CLOUD_PROJECT", raising=False)
    missing = runner.invoke(cli_mod.app, ["nightly"])
    assert missing.exit_code == 1
    assert "SJ_NHL_STATS_PROJECT" in missing.output


def test_cli_nightly_dry_run_does_not_need_project(monkeypatch, client):
    from nhl.stats_db import cli as cli_mod
    from nhl.stats_db.pipeline import LoadSummary

    monkeypatch.setattr(cli_mod, "build_live_client", lambda _c: client)
    monkeypatch.setattr(
        cli_mod,
        "run_nightly",
        lambda *a, **k: LoadSummary(games=1, api_calls=3),
    )
    result = CliRunner().invoke(
        cli_mod.app, ["nightly", "--dry-run", "--date", "2026-10-07"]
    )
    assert result.exit_code == 0
    assert "dry-run" in result.stdout
    assert "nightly:" in result.stdout


def test_cli_exits_nonzero_when_boxscores_failed(monkeypatch, client):
    from nhl.stats_db import cli as cli_mod
    from nhl.stats_db.pipeline import LoadSummary

    failed = LoadSummary(games=1, boxscore_errors=1, failed_game_ids=[2026020001])
    monkeypatch.setattr(cli_mod, "build_live_client", lambda _c: client)
    monkeypatch.setattr(cli_mod, "run_nightly", lambda *a, **k: failed)
    nightly = CliRunner().invoke(
        cli_mod.app, ["nightly", "--dry-run", "--date", "2026-10-07"]
    )
    assert nightly.exit_code == 1
    assert "2026020001" in nightly.output

    monkeypatch.setattr(cli_mod, "run_backfill", lambda *a, **k: failed)
    backfill = CliRunner().invoke(cli_mod.app, ["backfill", "--dry-run"])
    assert backfill.exit_code == 1
    assert "boxscore(s) failed" in backfill.output
