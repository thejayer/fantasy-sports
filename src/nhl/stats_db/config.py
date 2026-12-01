"""Env / CLI config for the NHL stats warehouse.

Project id comes from the environment (repo convention: ``GCP_PROJECT`` /
``GOOGLE_CLOUD_PROJECT`` / ``SJ_NHL_STATS_PROJECT``). Nothing here hard-codes
a project id, service account, or secret.
"""

from __future__ import annotations

import os
from dataclasses import dataclass

from nhl.nhl_api import (
    DEFAULT_TIMEOUT_SECONDS,
    GAME_TYPE_PLAYOFFS,
    GAME_TYPE_REGULAR,
)
from nhl.stats_db.schema import DATASET_DEFAULT, FIRST_SEASON_ID, LOCATION_DEFAULT

DEFAULT_THROTTLE_SECONDS = 0.25
DEFAULT_TIMEZONE = "America/Chicago"
DEFAULT_BOXSCORE_BATCH = 50
DEFAULT_MAX_ATTEMPTS = 5


def _env(name: str, default: str | None = None) -> str | None:
    value = os.environ.get(name)
    if value is None or value == "":
        return default
    return value


def _env_float(name: str, default: float) -> float:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        return default
    try:
        return max(0.0, float(raw))
    except (TypeError, ValueError):
        return default


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        return default
    try:
        return int(raw)
    except (TypeError, ValueError):
        return default


def resolve_project(explicit: str | None = None) -> str:
    """GCP project id from CLI flag, then env. Empty string is missing."""
    for value in (
        explicit,
        _env("SJ_NHL_STATS_PROJECT"),
        _env("GCP_PROJECT"),
        _env("GOOGLE_CLOUD_PROJECT"),
    ):
        if value:
            return value
    return ""


@dataclass(frozen=True)
class StatsConfig:
    project: str
    dataset: str = DATASET_DEFAULT
    location: str = LOCATION_DEFAULT
    start_season: str = FIRST_SEASON_ID
    throttle: float = DEFAULT_THROTTLE_SECONDS
    timeout: float = DEFAULT_TIMEOUT_SECONDS
    attempts: int = DEFAULT_MAX_ATTEMPTS
    timezone: str = DEFAULT_TIMEZONE
    boxscore_batch: int = DEFAULT_BOXSCORE_BATCH
    game_types: tuple[int, ...] = (GAME_TYPE_REGULAR, GAME_TYPE_PLAYOFFS)

    @classmethod
    def from_env(
        cls,
        *,
        project: str | None = None,
        dataset: str | None = None,
        location: str | None = None,
        start_season: str | None = None,
        throttle: float | None = None,
        timezone: str | None = None,
    ) -> StatsConfig:
        resolved = resolve_project(project)
        return cls(
            project=resolved,
            dataset=dataset or _env("SJ_NHL_STATS_DATASET", DATASET_DEFAULT) or DATASET_DEFAULT,
            location=location
            or _env("SJ_NHL_STATS_LOCATION", LOCATION_DEFAULT)
            or LOCATION_DEFAULT,
            start_season=start_season
            or _env("SJ_NHL_STATS_START_SEASON", FIRST_SEASON_ID)
            or FIRST_SEASON_ID,
            throttle=(
                throttle
                if throttle is not None
                else _env_float(
                    "SJ_NHL_STATS_THROTTLE",
                    _env_float("SJ_NHL_THROTTLE", DEFAULT_THROTTLE_SECONDS),
                )
            ),
            timeout=_env_float("SJ_NHL_TIMEOUT", DEFAULT_TIMEOUT_SECONDS),
            attempts=_env_int("SJ_NHL_STATS_ATTEMPTS", DEFAULT_MAX_ATTEMPTS),
            timezone=timezone or _env("SJ_NHL_STATS_TZ", DEFAULT_TIMEZONE) or DEFAULT_TIMEZONE,
            boxscore_batch=_env_int("SJ_NHL_STATS_BOX_BATCH", DEFAULT_BOXSCORE_BATCH),
        )
