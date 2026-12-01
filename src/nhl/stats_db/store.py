"""Warehouse writers: MemoryStore (tests / dry-run) and BigQuery MERGE upserts."""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Any, Protocol

from nhl.stats_db.config import StatsConfig
from nhl.stats_db.schema import (
    TABLES,
    TABLES_BY_NAME,
    TableSpec,
    dedupe_rows,
    merge_sql,
)


class StatsStore(Protocol):
    def ensure(self) -> None: ...

    def merge(self, table: str, rows: list[dict[str, Any]]) -> int: ...

    def checkpoint(self, season_id: str, game_type_id: int) -> dict[str, Any] | None: ...

    def set_checkpoint(self, row: dict[str, Any]) -> None: ...


def _json_value(value: Any) -> Any:
    if isinstance(value, dt.datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=dt.timezone.utc)
        return value.isoformat()
    if isinstance(value, dt.date):
        return value.isoformat()
    return value


def json_rows(spec: TableSpec, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Keep only schema columns and JSON-serialize dates for BigQuery loads."""
    names = spec.column_names
    out: list[dict[str, Any]] = []
    for row in rows:
        out.append({name: _json_value(row.get(name)) for name in names})
    return out


class MemoryStore:
    """In-process upsert used by tests and ``--dry-run``."""

    def __init__(self) -> None:
        self.tables: dict[str, dict[tuple, dict[str, Any]]] = {t.name: {} for t in TABLES}
        self.ensure_calls = 0

    def ensure(self) -> None:
        self.ensure_calls += 1

    def merge(self, table: str, rows: list[dict[str, Any]]) -> int:
        spec = TABLES_BY_NAME[table]
        cleaned = dedupe_rows(spec, json_rows(spec, rows))
        bucket = self.tables[table]
        for row in cleaned:
            key = tuple(row.get(k) for k in spec.primary_keys)
            bucket[key] = row
        return len(cleaned)

    def checkpoint(self, season_id: str, game_type_id: int) -> dict[str, Any] | None:
        return self.tables["ingest_checkpoint"].get((season_id, game_type_id))

    def set_checkpoint(self, row: dict[str, Any]) -> None:
        self.merge("ingest_checkpoint", [row])

    def count(self, table: str) -> int:
        return len(self.tables[table])


def _import_bq() -> Any:
    try:
        from google.cloud import bigquery
    except ImportError as exc:
        raise RuntimeError(
            "google-cloud-bigquery is required to write the NHL stats warehouse. "
            "Install with: pip install 'ffa[bigquery]'"
        ) from exc
    return bigquery


class BigQueryStore:
    """Staging-table load + MERGE. Reruns update in place and never duplicate."""

    def __init__(self, config: StatsConfig, client: Any | None = None) -> None:
        if not config.project:
            raise ValueError(
                "GCP project id is required (SJ_NHL_STATS_PROJECT, GCP_PROJECT, "
                "or GOOGLE_CLOUD_PROJECT)"
            )
        self.config = config
        self._bq = _import_bq()
        self.client = client or self._bq.Client(project=config.project)

    def _table_id(self, name: str) -> str:
        return f"{self.config.project}.{self.config.dataset}.{name}"

    def _schema_fields(self, spec: TableSpec) -> list[Any]:
        return [self._bq.SchemaField(c.name, c.field_type) for c in spec.columns]

    def ensure(self) -> None:
        dataset = self._bq.Dataset(f"{self.config.project}.{self.config.dataset}")
        dataset.location = self.config.location
        self.client.create_dataset(dataset, exists_ok=True)
        for spec in TABLES:
            table = self._bq.Table(self._table_id(spec.name), schema=self._schema_fields(spec))
            if spec.partition_field:
                table.time_partitioning = self._bq.TimePartitioning(
                    field=spec.partition_field,
                    type_=self._bq.TimePartitioningType.DAY,
                )
            if spec.clustering_fields:
                table.clustering_fields = list(spec.clustering_fields)
            self.client.create_table(table, exists_ok=True)

    def _run_staging_name(self, spec: TableSpec) -> str:
        return f"{spec.staging_name}_{uuid.uuid4().hex[:12]}"

    def merge(self, table: str, rows: list[dict[str, Any]]) -> int:
        spec = TABLES_BY_NAME[table]
        payload = dedupe_rows(spec, json_rows(spec, rows))
        if not payload:
            return 0
        staging_name = self._run_staging_name(spec)
        staging_id = self._table_id(staging_name)
        staging = self._bq.Table(staging_id, schema=self._schema_fields(spec))
        staging.expires = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=1)
        self.client.create_table(staging)
        try:
            job_config = self._bq.LoadJobConfig(
                schema=self._schema_fields(spec),
                write_disposition=self._bq.WriteDisposition.WRITE_TRUNCATE,
            )
            load = self.client.load_table_from_json(
                payload, staging_id, job_config=job_config
            )
            load.result()
            query = self.client.query(
                merge_sql(
                    self.config.project,
                    self.config.dataset,
                    spec,
                    staging_name=staging_name,
                )
            )
            query.result()
        finally:
            self.client.delete_table(staging_id, not_found_ok=True)
        return len(payload)

    def checkpoint(self, season_id: str, game_type_id: int) -> dict[str, Any] | None:
        sql = (
            f"SELECT season_id, game_type_id, status, games_upserted, "
            f"boxscores_upserted, updated_at "
            f"FROM `{self.config.project}.{self.config.dataset}.ingest_checkpoint` "
            f"WHERE season_id = @season_id AND game_type_id = @game_type_id "
            f"LIMIT 1"
        )
        job_config = self._bq.QueryJobConfig(
            query_parameters=[
                self._bq.ScalarQueryParameter("season_id", "STRING", season_id),
                self._bq.ScalarQueryParameter("game_type_id", "INT64", game_type_id),
            ]
        )
        rows = list(self.client.query(sql, job_config=job_config).result())
        if not rows:
            return None
        row = rows[0]
        return {key: row[key] for key in row}

    def set_checkpoint(self, row: dict[str, Any]) -> None:
        self.merge("ingest_checkpoint", [row])
