"""``python -m nhl.stats_db`` — Cloud Run job entrypoint."""

from nhl.stats_db.cli import app

app()
