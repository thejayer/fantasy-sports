"""CLI for the NHL stats warehouse.

    nhl-stats ensure
    nhl-stats backfill [--from-season 20102011] [--to-season 20252026]
    nhl-stats nightly [--date 2026-12-01]

Cloud Run job entrypoint: ``python -m nhl.stats_db`` (default command: nightly).
``ensure`` is a separate step — backfill/nightly do not create the dataset
unless ``--ensure`` is passed.
"""

from __future__ import annotations

import json
from datetime import date

import typer

from nhl.stats_db.config import StatsConfig
from nhl.stats_db.pipeline import (
    build_live_client,
    build_store,
    run_backfill,
    run_nightly,
)

app = typer.Typer(
    add_completion=False,
    no_args_is_help=True,
    help="NHL season + box-score stats warehouse (public NHL API → BigQuery).",
)


def _config(
    project: str | None,
    dataset: str | None,
    location: str | None,
    start_season: str | None,
    throttle: float | None,
) -> StatsConfig:
    return StatsConfig.from_env(
        project=project,
        dataset=dataset,
        location=location,
        start_season=start_season,
        throttle=throttle,
    )


def _require_project(config: StatsConfig, *, dry_run: bool) -> None:
    if dry_run:
        return
    if config.project:
        return
    typer.echo(
        "error: set SJ_NHL_STATS_PROJECT, GCP_PROJECT, or GOOGLE_CLOUD_PROJECT "
        "(or pass --project)",
        err=True,
    )
    raise typer.Exit(code=1)


def _echo_summary(label: str, summary) -> None:
    typer.echo(f"{label}: {json.dumps(summary.as_dict(), default=str)}")


def _fail_if_boxscores_failed(summary) -> None:
    if not summary.failed:
        return
    typer.echo(
        f"error: {summary.boxscore_errors} boxscore(s) failed after retries "
        f"(game ids: {summary.failed_game_ids}); seasons with failures are not "
        f"checkpointed as done",
        err=True,
    )
    raise typer.Exit(code=1)


@app.command("ensure")
def ensure_cmd(
    project: str | None = typer.Option(
        None, "--project", help="GCP project id (else SJ_NHL_STATS_PROJECT / GCP_PROJECT)."
    ),
    dataset: str | None = typer.Option(None, "--dataset", help="BigQuery dataset id."),
    location: str | None = typer.Option(None, "--location", help="Dataset location."),
) -> None:
    """Create the dataset and tables if they do not exist. Does not load data."""
    config = _config(project, dataset, location, None, None)
    _require_project(config, dry_run=False)
    store = build_store(config, dry_run=False)
    store.ensure()
    typer.echo(f"ensured dataset {config.project}.{config.dataset} in {config.location}")


@app.command("backfill")
def backfill_cmd(
    project: str | None = typer.Option(
        None, "--project", help="GCP project id (else SJ_NHL_STATS_PROJECT / GCP_PROJECT)."
    ),
    dataset: str | None = typer.Option(None, "--dataset"),
    location: str | None = typer.Option(None, "--location"),
    from_season: str | None = typer.Option(
        None,
        "--from-season",
        help="First NHL season id to load (default: 20102011 or checkpoint resume).",
    ),
    to_season: str | None = typer.Option(
        None, "--to-season", help="Last NHL season id to load (inclusive)."
    ),
    restart: bool = typer.Option(
        False, "--restart", help="Ignore checkpoints and rewrite every selected season."
    ),
    throttle: float | None = typer.Option(
        None, "--throttle", help="Seconds between NHL API calls (default 0.25)."
    ),
    ensure_schema: bool = typer.Option(
        False, "--ensure", help="Create dataset/tables before loading (off by default)."
    ),
    dry_run: bool = typer.Option(
        False, "--dry-run", help="Fetch and parse, write to memory instead of BigQuery."
    ),
) -> None:
    """One-time load from 2010-11 through today. Resumable per season + game type."""
    config = _config(project, dataset, location, from_season, throttle)
    _require_project(config, dry_run=dry_run)
    if dry_run:
        typer.echo("dry-run: not writing to BigQuery")
    client = build_live_client(config)
    store = build_store(config, dry_run=dry_run)
    summary = run_backfill(
        client,
        store,
        config,
        from_season=from_season,
        to_season=to_season,
        restart=restart,
        log=typer.echo,
        ensure=ensure_schema,
    )
    _echo_summary("backfill", summary)
    _fail_if_boxscores_failed(summary)


@app.command("nightly")
def nightly_cmd(
    project: str | None = typer.Option(
        None, "--project", help="GCP project id (else SJ_NHL_STATS_PROJECT / GCP_PROJECT)."
    ),
    dataset: str | None = typer.Option(None, "--dataset"),
    location: str | None = typer.Option(None, "--location"),
    day: str | None = typer.Option(
        None,
        "--date",
        help="Game date YYYY-MM-DD (default: yesterday in SJ_NHL_STATS_TZ).",
    ),
    throttle: float | None = typer.Option(None, "--throttle"),
    ensure_schema: bool = typer.Option(
        False, "--ensure", help="Create dataset/tables before loading (off by default)."
    ),
    dry_run: bool = typer.Option(False, "--dry-run"),
) -> None:
    """Yesterday's games plus season-table refresh while a season is active."""
    config = _config(project, dataset, location, None, throttle)
    _require_project(config, dry_run=dry_run)
    if dry_run:
        typer.echo("dry-run: not writing to BigQuery")
    client = build_live_client(config)
    store = build_store(config, dry_run=dry_run)
    game_day: date | None = None
    if day:
        try:
            game_day = date.fromisoformat(day)
        except ValueError as exc:
            typer.echo(f"error: invalid --date {day!r} (want YYYY-MM-DD)", err=True)
            raise typer.Exit(code=1) from exc
    summary = run_nightly(
        client,
        store,
        config,
        day=game_day,
        log=typer.echo,
        ensure=ensure_schema,
    )
    _echo_summary("nightly", summary)
    _fail_if_boxscores_failed(summary)


def main() -> None:
    app()


if __name__ == "__main__":
    main()
