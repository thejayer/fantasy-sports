"""BigQuery table specs for the NHL stats warehouse.

Natural keys are the MERGE match columns. Game-grain tables are partitioned
by ``game_date`` and clustered by the id that queries will filter on.
"""

from __future__ import annotations

from dataclasses import dataclass

FIRST_SEASON_ID = "20102011"
DATASET_DEFAULT = "nhl_stats"
LOCATION_DEFAULT = "us-central1"
CHECKPOINT_TABLE = "ingest_checkpoint"
STAGING_PREFIX = "_stg_"


@dataclass(frozen=True)
class Column:
    name: str
    field_type: str  # BigQuery types: INTEGER, STRING, DATE, TIMESTAMP, FLOAT, BOOLEAN
    description: str = ""


@dataclass(frozen=True)
class TableSpec:
    name: str
    columns: tuple[Column, ...]
    primary_keys: tuple[str, ...]
    partition_field: str | None = None
    clustering_fields: tuple[str, ...] = ()
    description: str = ""

    @property
    def column_names(self) -> tuple[str, ...]:
        return tuple(c.name for c in self.columns)

    @property
    def staging_name(self) -> str:
        return f"{STAGING_PREFIX}{self.name}"


def _cols(*pairs: tuple[str, str]) -> tuple[Column, ...]:
    return tuple(Column(name, field_type) for name, field_type in pairs)


INGESTED = ("ingested_at", "TIMESTAMP")

TEAMS = TableSpec(
    name="teams",
    description="NHL club directory (current and historical, 2010–11 onward).",
    primary_keys=("team_id",),
    clustering_fields=("team_id",),
    columns=_cols(
        ("team_id", "INTEGER"),
        ("abbrev", "STRING"),
        ("name", "STRING"),
        ("franchise_id", "INTEGER"),
        ("league_id", "INTEGER"),
        INGESTED,
    ),
)

PLAYERS = TableSpec(
    name="players",
    description="Player bios keyed by NHL player id.",
    primary_keys=("player_id",),
    clustering_fields=("player_id",),
    columns=_cols(
        ("player_id", "INTEGER"),
        ("full_name", "STRING"),
        ("first_name", "STRING"),
        ("last_name", "STRING"),
        ("position_code", "STRING"),
        ("shoots_catches", "STRING"),
        ("birth_date", "DATE"),
        ("birth_city", "STRING"),
        ("birth_country", "STRING"),
        ("nationality", "STRING"),
        ("height_in", "INTEGER"),
        ("weight_lb", "INTEGER"),
        ("draft_year", "INTEGER"),
        ("draft_round", "INTEGER"),
        ("draft_overall", "INTEGER"),
        ("first_season_id", "INTEGER"),
        INGESTED,
    ),
)

GAMES = TableSpec(
    name="games",
    description="Regular-season and playoff schedule + results.",
    primary_keys=("game_id",),
    partition_field="game_date",
    clustering_fields=("season_id", "home_team_id"),
    columns=_cols(
        ("game_id", "INTEGER"),
        ("season_id", "STRING"),
        ("game_type_id", "INTEGER"),
        ("game_date", "DATE"),
        ("start_time_utc", "TIMESTAMP"),
        ("game_state", "STRING"),
        ("venue", "STRING"),
        ("home_team_id", "INTEGER"),
        ("home_abbrev", "STRING"),
        ("away_team_id", "INTEGER"),
        ("away_abbrev", "STRING"),
        ("home_score", "INTEGER"),
        ("away_score", "INTEGER"),
        ("home_sog", "INTEGER"),
        ("away_sog", "INTEGER"),
        ("period_type", "STRING"),
        INGESTED,
    ),
)

SKATER_GAME_BOX = TableSpec(
    name="skater_game_box",
    description="Skater game box-score lines (dressed skaters).",
    primary_keys=("game_id", "player_id"),
    partition_field="game_date",
    clustering_fields=("player_id", "team_id"),
    columns=_cols(
        ("game_id", "INTEGER"),
        ("player_id", "INTEGER"),
        ("game_date", "DATE"),
        ("season_id", "STRING"),
        ("game_type_id", "INTEGER"),
        ("team_id", "INTEGER"),
        ("team_abbrev", "STRING"),
        ("opponent_id", "INTEGER"),
        ("opponent_abbrev", "STRING"),
        ("is_home", "BOOLEAN"),
        ("sweater_number", "INTEGER"),
        ("position_code", "STRING"),
        ("goals", "INTEGER"),
        ("assists", "INTEGER"),
        ("points", "INTEGER"),
        ("plus_minus", "INTEGER"),
        ("pim", "INTEGER"),
        ("sog", "INTEGER"),
        ("hits", "INTEGER"),
        ("blocked_shots", "INTEGER"),
        ("pp_goals", "INTEGER"),
        ("pp_assists", "INTEGER"),
        ("pp_points", "INTEGER"),
        ("sh_goals", "INTEGER"),
        ("sh_assists", "INTEGER"),
        ("sh_points", "INTEGER"),
        ("faceoff_wins", "INTEGER"),
        ("faceoff_taken", "INTEGER"),
        ("faceoff_pct", "FLOAT"),
        ("giveaways", "INTEGER"),
        ("takeaways", "INTEGER"),
        ("shifts", "INTEGER"),
        ("toi_seconds", "INTEGER"),
        ("ev_toi_seconds", "INTEGER"),
        ("pp_toi_seconds", "INTEGER"),
        ("sh_toi_seconds", "INTEGER"),
        INGESTED,
    ),
)

GOALIE_GAME_BOX = TableSpec(
    name="goalie_game_box",
    description="Goalie game box-score lines (dressed goalies).",
    primary_keys=("game_id", "player_id"),
    partition_field="game_date",
    clustering_fields=("player_id", "team_id"),
    columns=_cols(
        ("game_id", "INTEGER"),
        ("player_id", "INTEGER"),
        ("game_date", "DATE"),
        ("season_id", "STRING"),
        ("game_type_id", "INTEGER"),
        ("team_id", "INTEGER"),
        ("team_abbrev", "STRING"),
        ("opponent_id", "INTEGER"),
        ("opponent_abbrev", "STRING"),
        ("is_home", "BOOLEAN"),
        ("sweater_number", "INTEGER"),
        ("starter", "BOOLEAN"),
        ("decision", "STRING"),
        ("shots_against", "INTEGER"),
        ("saves", "INTEGER"),
        ("goals_against", "INTEGER"),
        ("save_pct", "FLOAT"),
        ("pim", "INTEGER"),
        ("ev_shots_against", "INTEGER"),
        ("ev_goals_against", "INTEGER"),
        ("pp_shots_against", "INTEGER"),
        ("pp_goals_against", "INTEGER"),
        ("sh_shots_against", "INTEGER"),
        ("sh_goals_against", "INTEGER"),
        ("toi_seconds", "INTEGER"),
        INGESTED,
    ),
)

TEAM_GAME_BOX = TableSpec(
    name="team_game_box",
    description="One row per team per game (home and away).",
    primary_keys=("game_id", "team_id"),
    partition_field="game_date",
    clustering_fields=("team_id", "season_id"),
    columns=_cols(
        ("game_id", "INTEGER"),
        ("team_id", "INTEGER"),
        ("game_date", "DATE"),
        ("season_id", "STRING"),
        ("game_type_id", "INTEGER"),
        ("team_abbrev", "STRING"),
        ("opponent_id", "INTEGER"),
        ("opponent_abbrev", "STRING"),
        ("is_home", "BOOLEAN"),
        ("goals_for", "INTEGER"),
        ("goals_against", "INTEGER"),
        ("sog_for", "INTEGER"),
        ("sog_against", "INTEGER"),
        ("won", "BOOLEAN"),
        ("period_type", "STRING"),
        INGESTED,
    ),
)

SKATER_SEASON = TableSpec(
    name="skater_season",
    description="Skater season totals (regular season and playoffs).",
    primary_keys=("season_id", "game_type_id", "player_id"),
    clustering_fields=("season_id", "player_id"),
    columns=_cols(
        ("season_id", "STRING"),
        ("game_type_id", "INTEGER"),
        ("player_id", "INTEGER"),
        ("full_name", "STRING"),
        ("position_code", "STRING"),
        ("team_abbrevs", "STRING"),
        ("games_played", "INTEGER"),
        ("goals", "INTEGER"),
        ("assists", "INTEGER"),
        ("points", "INTEGER"),
        ("plus_minus", "INTEGER"),
        ("pim", "INTEGER"),
        ("sog", "INTEGER"),
        ("pp_goals", "INTEGER"),
        ("pp_points", "INTEGER"),
        ("sh_goals", "INTEGER"),
        ("sh_points", "INTEGER"),
        ("gwg", "INTEGER"),
        ("hits", "INTEGER"),
        ("blocked_shots", "INTEGER"),
        ("faceoff_pct", "FLOAT"),
        ("toi_per_game_seconds", "FLOAT"),
        INGESTED,
    ),
)

GOALIE_SEASON = TableSpec(
    name="goalie_season",
    description="Goalie season totals (regular season and playoffs).",
    primary_keys=("season_id", "game_type_id", "player_id"),
    clustering_fields=("season_id", "player_id"),
    columns=_cols(
        ("season_id", "STRING"),
        ("game_type_id", "INTEGER"),
        ("player_id", "INTEGER"),
        ("full_name", "STRING"),
        ("team_abbrevs", "STRING"),
        ("games_played", "INTEGER"),
        ("games_started", "INTEGER"),
        ("wins", "INTEGER"),
        ("losses", "INTEGER"),
        ("ot_losses", "INTEGER"),
        ("shots_against", "INTEGER"),
        ("saves", "INTEGER"),
        ("goals_against", "INTEGER"),
        ("shutouts", "INTEGER"),
        ("save_pct", "FLOAT"),
        ("gaa", "FLOAT"),
        ("toi_seconds", "FLOAT"),
        INGESTED,
    ),
)

TEAM_SEASON = TableSpec(
    name="team_season",
    description="Team season totals (regular season and playoffs).",
    primary_keys=("season_id", "game_type_id", "team_id"),
    clustering_fields=("season_id", "team_id"),
    columns=_cols(
        ("season_id", "STRING"),
        ("game_type_id", "INTEGER"),
        ("team_id", "INTEGER"),
        ("team_abbrev", "STRING"),
        ("team_name", "STRING"),
        ("games_played", "INTEGER"),
        ("wins", "INTEGER"),
        ("losses", "INTEGER"),
        ("ot_losses", "INTEGER"),
        ("points", "INTEGER"),
        ("goals_for", "INTEGER"),
        ("goals_against", "INTEGER"),
        ("goals_for_per_game", "FLOAT"),
        ("goals_against_per_game", "FLOAT"),
        ("shots_for_per_game", "FLOAT"),
        ("shots_against_per_game", "FLOAT"),
        ("pp_pct", "FLOAT"),
        ("pk_pct", "FLOAT"),
        INGESTED,
    ),
)

INGEST_CHECKPOINT = TableSpec(
    name=CHECKPOINT_TABLE,
    description="Backfill resume cursor: one row per season + game type.",
    primary_keys=("season_id", "game_type_id"),
    clustering_fields=("season_id",),
    columns=_cols(
        ("season_id", "STRING"),
        ("game_type_id", "INTEGER"),
        ("status", "STRING"),
        ("games_upserted", "INTEGER"),
        ("boxscores_upserted", "INTEGER"),
        ("updated_at", "TIMESTAMP"),
    ),
)

TABLES: tuple[TableSpec, ...] = (
    TEAMS,
    PLAYERS,
    GAMES,
    SKATER_GAME_BOX,
    GOALIE_GAME_BOX,
    TEAM_GAME_BOX,
    SKATER_SEASON,
    GOALIE_SEASON,
    TEAM_SEASON,
    INGEST_CHECKPOINT,
)

TABLES_BY_NAME: dict[str, TableSpec] = {t.name: t for t in TABLES}

GAME_TABLES = (GAMES, SKATER_GAME_BOX, GOALIE_GAME_BOX, TEAM_GAME_BOX)


def merge_sql(
    project: str,
    dataset: str,
    spec: TableSpec,
    staging_name: str | None = None,
) -> str:
    """Staging-table MERGE that upserts on the natural key (never inserts dupes)."""
    staging = staging_name or spec.staging_name
    on = " AND ".join(f"T.{k} = S.{k}" for k in spec.primary_keys)
    non_keys = [c for c in spec.column_names if c not in spec.primary_keys]
    set_clause = ", ".join(f"{c} = S.{c}" for c in non_keys)
    insert_cols = ", ".join(spec.column_names)
    insert_vals = ", ".join(f"S.{c}" for c in spec.column_names)
    return (
        f"MERGE `{project}.{dataset}.{spec.name}` T\n"
        f"USING `{project}.{dataset}.{staging}` S\n"
        f"ON {on}\n"
        f"WHEN MATCHED THEN UPDATE SET {set_clause}\n"
        f"WHEN NOT MATCHED THEN INSERT ({insert_cols}) VALUES ({insert_vals})"
    )


def dedupe_rows(spec: TableSpec, rows: list[dict]) -> list[dict]:
    """Last row wins for a natural key so a MERGE batch never collides."""
    out: dict[tuple, dict] = {}
    for row in rows:
        key = tuple(row.get(k) for k in spec.primary_keys)
        out[key] = row
    return list(out.values())
