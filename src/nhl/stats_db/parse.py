"""Pure transforms: NHL API JSON → warehouse rows. Missing values stay None."""

from __future__ import annotations

import datetime as dt
from typing import Any

from nhl.nhl_api import (
    BOXSCORE_GAME_TYPES,
    GAME_TYPE_REGULAR,
    _int,
    _num,
    txt,
)
from nhl.teams import nhl_abbrev

COMPLETED_STATES = frozenset({"OFF", "FINAL", "OVER", "6", "7"})


def iso_date(value: Any) -> dt.date | None:
    if isinstance(value, dt.date) and not isinstance(value, dt.datetime):
        return value
    raw = str(value or "")[:10]
    if not raw:
        return None
    try:
        return dt.date.fromisoformat(raw)
    except ValueError:
        return None


def iso_datetime(value: Any) -> dt.datetime | None:
    if isinstance(value, dt.datetime):
        return value if value.tzinfo else value.replace(tzinfo=dt.timezone.utc)
    raw = str(value or "").strip()
    if not raw:
        return None
    try:
        parsed = dt.datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=dt.timezone.utc)


def toi_seconds(value: Any) -> int | None:
    """``'21:04'`` or ``'1:02:03'`` → seconds. Numeric seconds pass through."""
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return int(value)
    text = str(value).strip()
    if not text:
        return None
    parts = text.split(":")
    try:
        nums = [int(p) for p in parts]
    except ValueError:
        return None
    if len(nums) == 1:
        return nums[0]
    if len(nums) == 2:
        return nums[0] * 60 + nums[1]
    if len(nums) == 3:
        return nums[0] * 3600 + nums[1] * 60 + nums[2]
    return None


def parse_team_row(row: dict[str, Any], *, ingested_at: dt.datetime) -> dict[str, Any] | None:
    team_id = _int(row.get("id") or row.get("teamId"))
    if team_id is None:
        return None
    abbrev = (
        row.get("rawTricode")
        or row.get("triCode")
        or row.get("abbrev")
        or nhl_abbrev(row.get("fullName"))
    )
    return {
        "team_id": team_id,
        "abbrev": abbrev,
        "name": row.get("fullName") or row.get("name"),
        "franchise_id": _int(row.get("franchiseId")),
        "league_id": _int(row.get("leagueId")),
        "ingested_at": ingested_at,
    }


def parse_player_bio(row: dict[str, Any], *, ingested_at: dt.datetime) -> dict[str, Any] | None:
    player_id = _int(row.get("playerId") or row.get("id"))
    if player_id is None:
        return None
    full = row.get("skaterFullName") or row.get("goalieFullName") or row.get("fullName")
    first = row.get("firstName") or (str(full).split(" ", 1)[0] if full else None)
    last = row.get("lastName") or (
        str(full).split(" ", 1)[1] if full and " " in str(full) else None
    )
    pos = row.get("positionCode") or ("G" if row.get("goalieFullName") else None)
    return {
        "player_id": player_id,
        "full_name": full,
        "first_name": txt(first) if isinstance(first, dict) else first,
        "last_name": txt(last) if isinstance(last, dict) else last,
        "position_code": pos,
        "shoots_catches": row.get("shootsCatches"),
        "birth_date": iso_date(row.get("birthDate")),
        "birth_city": row.get("birthCity"),
        "birth_country": row.get("birthCountryCode") or row.get("birthCountry"),
        "nationality": row.get("nationalityCode") or row.get("nationality"),
        "height_in": _int(row.get("heightInInches") or row.get("height")),
        "weight_lb": _int(row.get("weightInPounds") or row.get("weight")),
        "draft_year": _int(row.get("draftYear")),
        "draft_round": _int(row.get("draftRound")),
        "draft_overall": _int(row.get("draftOverall")),
        "first_season_id": _int(row.get("firstSeasonForGameType")),
        "ingested_at": ingested_at,
    }


def _team_side(blob: Any) -> dict[str, Any]:
    return blob if isinstance(blob, dict) else {}


def parse_schedule_game(raw: dict[str, Any], *, date_fallback: str | None = None) -> dict[str, Any] | None:
    game_id = _int(raw.get("id") or raw.get("gameId"))
    if game_id is None:
        return None
    game_type = _int(raw.get("gameType") or raw.get("gameTypeId"))
    if game_type not in BOXSCORE_GAME_TYPES:
        return None
    home = _team_side(raw.get("homeTeam"))
    away = _team_side(raw.get("awayTeam") or raw.get("visitingTeam"))
    home_id = _int(home.get("id") or raw.get("homeTeamId"))
    away_id = _int(away.get("id") or raw.get("awayTeamId") or raw.get("visitingTeamId"))
    season = raw.get("season") or raw.get("seasonId")
    game_date = iso_date(raw.get("gameDate") or date_fallback)
    outcome = raw.get("gameOutcome") if isinstance(raw.get("gameOutcome"), dict) else {}
    return {
        "game_id": game_id,
        "season_id": str(season) if season is not None else None,
        "game_type_id": game_type,
        "game_date": game_date,
        "start_time_utc": iso_datetime(raw.get("startTimeUTC") or raw.get("startTime")),
        "game_state": raw.get("gameState") or raw.get("gameStateId"),
        "venue": txt(_team_side(raw.get("venue")).get("default") if isinstance(raw.get("venue"), dict) else raw.get("venue")),
        "home_team_id": home_id,
        "home_abbrev": home.get("abbrev") or home.get("abbrevUnmodified"),
        "away_team_id": away_id,
        "away_abbrev": away.get("abbrev") or away.get("abbrevUnmodified"),
        "home_score": _int(home.get("score") or raw.get("homeScore")),
        "away_score": _int(away.get("score") or raw.get("awayScore") or raw.get("visitingScore")),
        "home_sog": _int(home.get("sog") or home.get("shotsOnGoal")),
        "away_sog": _int(away.get("sog") or away.get("shotsOnGoal")),
        "period_type": outcome.get("lastPeriodType"),
    }


def parse_schedule_week(doc: Any) -> tuple[list[dict[str, Any]], str | None]:
    """``/v1/schedule/{date}`` → (regular/playoff games, nextStartDate)."""
    if not isinstance(doc, dict):
        return [], None
    next_start = str(doc.get("nextStartDate") or "")[:10] or None
    games: list[dict[str, Any]] = []
    seen: set[int] = set()
    for day in doc.get("gameWeek") or []:
        if not isinstance(day, dict):
            continue
        fallback = str(day.get("date") or "")[:10] or None
        for raw in day.get("games") or []:
            if not isinstance(raw, dict):
                continue
            row = parse_schedule_game(raw, date_fallback=fallback)
            if row is None or row["game_id"] in seen:
                continue
            seen.add(row["game_id"])
            games.append(row)
    return games, next_start


def game_is_complete(row: dict[str, Any]) -> bool:
    return str(row.get("game_state") or "").upper() in COMPLETED_STATES


def _pp_split(goals: int | None, points: int | None, assists: int | None) -> tuple[int | None, int | None, int | None]:
    g = goals
    p = points
    a = assists
    if a is None and p is not None and g is not None:
        a = max(p - g, 0)
    if p is None and g is not None and a is not None:
        p = g + a
    return g, a, p


def parse_skater_box(
    raw: dict[str, Any],
    *,
    game: dict[str, Any],
    team_id: int | None,
    team_abbrev: str | None,
    opponent_id: int | None,
    opponent_abbrev: str | None,
    is_home: bool,
    ingested_at: dt.datetime,
) -> dict[str, Any] | None:
    player_id = _int(raw.get("playerId") or raw.get("id"))
    if player_id is None or game.get("game_id") is None:
        return None
    ppg, ppa, ppp = _pp_split(
        _int(raw.get("powerPlayGoals")),
        _int(raw.get("powerPlayPoints")),
        _int(raw.get("powerPlayAssists")),
    )
    shg, sha, shp = _pp_split(
        _int(raw.get("shorthandedGoals") or raw.get("shortHandedGoals")),
        _int(raw.get("shorthandedPoints") or raw.get("shortHandedPoints")),
        _int(raw.get("shorthandedAssists") or raw.get("shortHandedAssists")),
    )
    return {
        "game_id": game["game_id"],
        "player_id": player_id,
        "game_date": game.get("game_date"),
        "season_id": game.get("season_id"),
        "game_type_id": game.get("game_type_id"),
        "team_id": team_id,
        "team_abbrev": team_abbrev,
        "opponent_id": opponent_id,
        "opponent_abbrev": opponent_abbrev,
        "is_home": is_home,
        "sweater_number": _int(raw.get("sweaterNumber")),
        "position_code": raw.get("position"),
        "goals": _int(raw.get("goals")),
        "assists": _int(raw.get("assists")),
        "points": _int(raw.get("points")),
        "plus_minus": _int(raw.get("plusMinus")),
        "pim": _int(raw.get("pim") or raw.get("penaltyMinutes")),
        "sog": _int(raw.get("sog") or raw.get("shots")),
        "hits": _int(raw.get("hits")),
        "blocked_shots": _int(raw.get("blockedShots")),
        "pp_goals": ppg,
        "pp_assists": ppa,
        "pp_points": ppp,
        "sh_goals": shg,
        "sh_assists": sha,
        "sh_points": shp,
        "faceoff_wins": _int(raw.get("faceoffWins") or raw.get("faceoffsWon")),
        "faceoff_taken": _int(raw.get("faceoffTaken") or raw.get("faceoffsTaken")),
        "faceoff_pct": _num(raw.get("faceoffWinningPctg") or raw.get("faceoffWinPct")),
        "giveaways": _int(raw.get("giveaways")),
        "takeaways": _int(raw.get("takeaways")),
        "shifts": _int(raw.get("shifts")),
        "toi_seconds": toi_seconds(raw.get("toi") or raw.get("timeOnIce")),
        "ev_toi_seconds": toi_seconds(
            raw.get("evenTimeOnIce") or raw.get("evTimeOnIce") or raw.get("evenStrengthTimeOnIce")
        ),
        "pp_toi_seconds": toi_seconds(raw.get("powerPlayTimeOnIce") or raw.get("ppTimeOnIce")),
        "sh_toi_seconds": toi_seconds(
            raw.get("shorthandedTimeOnIce") or raw.get("shTimeOnIce") or raw.get("shortHandedTimeOnIce")
        ),
        "ingested_at": ingested_at,
    }


def parse_goalie_box(
    raw: dict[str, Any],
    *,
    game: dict[str, Any],
    team_id: int | None,
    team_abbrev: str | None,
    opponent_id: int | None,
    opponent_abbrev: str | None,
    is_home: bool,
    ingested_at: dt.datetime,
) -> dict[str, Any] | None:
    player_id = _int(raw.get("playerId") or raw.get("id"))
    if player_id is None or game.get("game_id") is None:
        return None
    starter = raw.get("starter")
    if starter is None and raw.get("startingGoalie") is not None:
        starter = raw.get("startingGoalie")
    return {
        "game_id": game["game_id"],
        "player_id": player_id,
        "game_date": game.get("game_date"),
        "season_id": game.get("season_id"),
        "game_type_id": game.get("game_type_id"),
        "team_id": team_id,
        "team_abbrev": team_abbrev,
        "opponent_id": opponent_id,
        "opponent_abbrev": opponent_abbrev,
        "is_home": is_home,
        "sweater_number": _int(raw.get("sweaterNumber")),
        "starter": bool(starter) if starter is not None else None,
        "decision": raw.get("decision"),
        "shots_against": _int(raw.get("shotsAgainst")),
        "saves": _int(raw.get("saves")),
        "goals_against": _int(raw.get("goalsAgainst")),
        "save_pct": _num(raw.get("savePctg") or raw.get("savePct")),
        "pim": _int(raw.get("pim") or raw.get("penaltyMinutes")),
        "ev_shots_against": _int(raw.get("evenStrengthShotsAgainst")),
        "ev_goals_against": _int(raw.get("evenStrengthGoalsAgainst")),
        "pp_shots_against": _int(raw.get("powerPlayShotsAgainst")),
        "pp_goals_against": _int(raw.get("powerPlayGoalsAgainst")),
        "sh_shots_against": _int(
            raw.get("shorthandedShotsAgainst") or raw.get("shortHandedShotsAgainst")
        ),
        "sh_goals_against": _int(
            raw.get("shorthandedGoalsAgainst") or raw.get("shortHandedGoalsAgainst")
        ),
        "toi_seconds": toi_seconds(raw.get("toi") or raw.get("timeOnIce")),
        "ingested_at": ingested_at,
    }


def parse_team_game_box(
    *,
    game: dict[str, Any],
    is_home: bool,
    ingested_at: dt.datetime,
) -> dict[str, Any] | None:
    if is_home:
        team_id, abbrev = game.get("home_team_id"), game.get("home_abbrev")
        opp_id, opp_abbrev = game.get("away_team_id"), game.get("away_abbrev")
        gf, ga = game.get("home_score"), game.get("away_score")
        sf, sa = game.get("home_sog"), game.get("away_sog")
    else:
        team_id, abbrev = game.get("away_team_id"), game.get("away_abbrev")
        opp_id, opp_abbrev = game.get("home_team_id"), game.get("home_abbrev")
        gf, ga = game.get("away_score"), game.get("home_score")
        sf, sa = game.get("away_sog"), game.get("home_sog")
    if team_id is None or game.get("game_id") is None:
        return None
    won = None if gf is None or ga is None else gf > ga
    return {
        "game_id": game["game_id"],
        "team_id": team_id,
        "game_date": game.get("game_date"),
        "season_id": game.get("season_id"),
        "game_type_id": game.get("game_type_id"),
        "team_abbrev": abbrev,
        "opponent_id": opp_id,
        "opponent_abbrev": opp_abbrev,
        "is_home": is_home,
        "goals_for": gf,
        "goals_against": ga,
        "sog_for": sf,
        "sog_against": sa,
        "won": won,
        "period_type": game.get("period_type"),
        "ingested_at": ingested_at,
    }


def parse_boxscore(
    doc: Any,
    *,
    fallback_game: dict[str, Any] | None = None,
    ingested_at: dt.datetime,
) -> dict[str, list[dict[str, Any]]]:
    """Split a gamecenter boxscore into games / skater / goalie / team rows."""
    empty: dict[str, list[dict[str, Any]]] = {
        "games": [],
        "skater_game_box": [],
        "goalie_game_box": [],
        "team_game_box": [],
    }
    if not isinstance(doc, dict):
        return empty
    game = parse_schedule_game(doc)
    if game is None:
        return empty
    if fallback_game:
        for key, value in fallback_game.items():
            if game.get(key) is None and value is not None:
                game[key] = value
    home = _team_side(doc.get("homeTeam"))
    away = _team_side(doc.get("awayTeam"))
    if game.get("home_sog") is None:
        game["home_sog"] = _int(home.get("sog"))
    if game.get("away_sog") is None:
        game["away_sog"] = _int(away.get("sog"))
    outcome = doc.get("gameOutcome") if isinstance(doc.get("gameOutcome"), dict) else {}
    if game.get("period_type") is None:
        game["period_type"] = outcome.get("lastPeriodType")
    game["ingested_at"] = ingested_at

    stats = doc.get("playerByGameStats") if isinstance(doc.get("playerByGameStats"), dict) else {}
    skaters: list[dict[str, Any]] = []
    goalies: list[dict[str, Any]] = []
    for is_home, side_key, team_id, team_abbrev, opp_id, opp_abbrev in (
        (
            True,
            "homeTeam",
            game.get("home_team_id"),
            game.get("home_abbrev"),
            game.get("away_team_id"),
            game.get("away_abbrev"),
        ),
        (
            False,
            "awayTeam",
            game.get("away_team_id"),
            game.get("away_abbrev"),
            game.get("home_team_id"),
            game.get("home_abbrev"),
        ),
    ):
        side = stats.get(side_key) if isinstance(stats.get(side_key), dict) else {}
        for bucket in ("forwards", "defense", "skaters"):
            for raw in side.get(bucket) or []:
                if not isinstance(raw, dict):
                    continue
                row = parse_skater_box(
                    raw,
                    game=game,
                    team_id=team_id,
                    team_abbrev=team_abbrev,
                    opponent_id=opp_id,
                    opponent_abbrev=opp_abbrev,
                    is_home=is_home,
                    ingested_at=ingested_at,
                )
                if row is not None:
                    skaters.append(row)
        for raw in side.get("goalies") or []:
            if not isinstance(raw, dict):
                continue
            row = parse_goalie_box(
                raw,
                game=game,
                team_id=team_id,
                team_abbrev=team_abbrev,
                opponent_id=opp_id,
                opponent_abbrev=opp_abbrev,
                is_home=is_home,
                ingested_at=ingested_at,
            )
            if row is not None:
                goalies.append(row)

    teams = [
        row
        for row in (
            parse_team_game_box(game=game, is_home=True, ingested_at=ingested_at),
            parse_team_game_box(game=game, is_home=False, ingested_at=ingested_at),
        )
        if row is not None
    ]
    return {
        "games": [game],
        "skater_game_box": skaters,
        "goalie_game_box": goalies,
        "team_game_box": teams,
    }


def parse_skater_season(
    row: dict[str, Any],
    *,
    season_id: str,
    game_type_id: int,
    realtime: dict[int, dict[str, Any]] | None,
    ingested_at: dt.datetime,
) -> dict[str, Any] | None:
    player_id = _int(row.get("playerId"))
    if player_id is None:
        return None
    extra = (realtime or {}).get(player_id) or {}
    toi = row.get("timeOnIcePerGame")
    toi_sec = toi_seconds(toi)
    if toi_sec is None:
        # Stats API often sends seconds-per-game as a float.
        toi_sec = _num(toi)
    return {
        "season_id": season_id,
        "game_type_id": game_type_id,
        "player_id": player_id,
        "full_name": row.get("skaterFullName") or row.get("lastName"),
        "position_code": row.get("positionCode"),
        "team_abbrevs": row.get("teamAbbrevs"),
        "games_played": _int(row.get("gamesPlayed")),
        "goals": _int(row.get("goals")),
        "assists": _int(row.get("assists")),
        "points": _int(row.get("points")),
        "plus_minus": _int(row.get("plusMinus")),
        "pim": _int(row.get("penaltyMinutes") or row.get("pim")),
        "sog": _int(row.get("shots")),
        "pp_goals": _int(row.get("ppGoals")),
        "pp_points": _int(row.get("ppPoints")),
        "sh_goals": _int(row.get("shGoals")),
        "sh_points": _int(row.get("shPoints")),
        "gwg": _int(row.get("gameWinningGoals")),
        "hits": _int(extra.get("hits") if extra else row.get("hits")),
        "blocked_shots": _int(extra.get("blockedShots") if extra else row.get("blockedShots")),
        "faceoff_pct": _num(row.get("faceoffWinPct")),
        "toi_per_game_seconds": toi_sec,
        "ingested_at": ingested_at,
    }


def parse_goalie_season(
    row: dict[str, Any],
    *,
    season_id: str,
    game_type_id: int,
    ingested_at: dt.datetime,
) -> dict[str, Any] | None:
    player_id = _int(row.get("playerId"))
    if player_id is None:
        return None
    toi = _num(row.get("timeOnIce")) or toi_seconds(row.get("timeOnIce"))
    return {
        "season_id": season_id,
        "game_type_id": game_type_id,
        "player_id": player_id,
        "full_name": row.get("goalieFullName") or row.get("lastName"),
        "team_abbrevs": row.get("teamAbbrevs"),
        "games_played": _int(row.get("gamesPlayed")),
        "games_started": _int(row.get("gamesStarted")),
        "wins": _int(row.get("wins")),
        "losses": _int(row.get("losses")),
        "ot_losses": _int(row.get("otLosses") or row.get("overtimeLosses")),
        "shots_against": _int(row.get("shotsAgainst")),
        "saves": _int(row.get("saves")),
        "goals_against": _int(row.get("goalsAgainst")),
        "shutouts": _int(row.get("shutouts")),
        "save_pct": _num(row.get("savePct") or row.get("savePctg")),
        "gaa": _num(row.get("goalsAgainstAverage") or row.get("gaa")),
        "toi_seconds": toi,
        "ingested_at": ingested_at,
    }


def parse_team_season(
    row: dict[str, Any],
    *,
    season_id: str,
    game_type_id: int = GAME_TYPE_REGULAR,
    ingested_at: dt.datetime,
) -> dict[str, Any] | None:
    team_id = _int(row.get("teamId") or row.get("id"))
    name = row.get("teamFullName") or row.get("teamName")
    abbrev = row.get("teamAbbrev") or row.get("teamAbbrevs") or nhl_abbrev(name)
    if team_id is None:
        return None
    return {
        "season_id": season_id,
        "game_type_id": game_type_id,
        "team_id": team_id,
        "team_abbrev": abbrev,
        "team_name": name,
        "games_played": _int(row.get("gamesPlayed")),
        "wins": _int(row.get("wins")),
        "losses": _int(row.get("losses")),
        "ot_losses": _int(row.get("otLosses") or row.get("overtimeLosses")),
        "points": _int(row.get("points") or row.get("point")),
        "goals_for": _int(row.get("goalsFor")),
        "goals_against": _int(row.get("goalsAgainst")),
        "goals_for_per_game": _num(row.get("goalsForPerGame")),
        "goals_against_per_game": _num(row.get("goalsAgainstPerGame")),
        "shots_for_per_game": _num(row.get("shotsForPerGame")),
        "shots_against_per_game": _num(row.get("shotsAgainstPerGame")),
        "pp_pct": _num(row.get("powerPlayPct") or row.get("ppPct")),
        "pk_pct": _num(row.get("penaltyKillPct") or row.get("pkPct")),
        "ingested_at": ingested_at,
    }


def realtime_index(rows: list[dict[str, Any]]) -> dict[int, dict[str, Any]]:
    out: dict[int, dict[str, Any]] = {}
    for row in rows:
        pid = _int(row.get("playerId"))
        if pid is not None:
            out[pid] = row
    return out
