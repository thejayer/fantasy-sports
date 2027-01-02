"""Offline regression for the actual nightly refresh workflow shell steps."""

import os
import subprocess
import tempfile
import unittest
from pathlib import Path

import yaml


WORKFLOW = Path(__file__).resolve().parents[1] / ".github/workflows/refresh.yml"


class RefreshWorkflowSeasonTests(unittest.TestCase):
    def setUp(self):
        self.jobs = yaml.safe_load(WORKFLOW.read_text())["jobs"]
        self.temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_dir.cleanup)
        self.root = Path(self.temp_dir.name)
        date = self.root / "date"
        date.write_text(
            "#!/bin/bash\n"
            'case "$*" in\n'
            '  "-u +%Y") echo "${FAKE_DATE%-*}" ;;\n'
            '  "-u +%Y-%m") echo "$FAKE_DATE" ;;\n'
            "  *) exit 2 ;;\n"
            "esac\n"
        )
        date.chmod(0o700)
        ffa = self.root / "ffa"
        ffa.write_text('#!/bin/bash\nprintf "%s\\n" "$@"\n')
        ffa.chmod(0o700)

    def step(self, job, step_name):
        return next(step["run"] for step in self.jobs[job]["steps"]
                    if step.get("name") == step_name)

    def resolve(self, date, season="", lookback="", samples="", *, check=True):
        output = self.root / "output"
        output.write_text("")
        env = dict(
            os.environ,
            PATH=f"{self.root}:{os.environ['PATH']}",
            FAKE_DATE=date,
            SEASON_IN=season,
            LOOKBACK_IN=lookback,
            SAMPLES_IN=samples,
            GITHUB_OUTPUT=str(output),
        )
        result = subprocess.run(
            ["bash", "-c", self.step("config", "Compute season and lookback")],
            env=env, capture_output=True, text=True, check=check,
        )
        return result, dict(line.split("=", 1) for line in output.read_text().splitlines())

    def test_all_months_follow_nfl_season_year(self):
        for month in range(1, 13):
            with self.subTest(month=month):
                _, values = self.resolve(f"2027-{month:02d}")
                self.assertEqual(values, {
                    "season": "2026" if month < 9 else "2027",
                    "lookback": "3",
                    "samples": "1000",
                })

    def test_december_january_rollover_keeps_same_season(self):
        _, december = self.resolve("2026-12")
        _, january = self.resolve("2027-01")
        self.assertEqual(december, january)

    def test_explicit_dispatch_bypasses_clock_and_preserves_parameters(self):
        _, values = self.resolve("", season="2024", lookback="2", samples="25")
        self.assertEqual(values, {"season": "2024", "lookback": "2", "samples": "25"})

    def test_invalid_explicit_parameters_fail_closed(self):
        for params in ({"season": "x"}, {"lookback": "-1"}, {"samples": "1x"}):
            with self.subTest(params=params):
                result, output = self.resolve("2027-01", check=False, **params)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(output, {})

    def test_both_ingest_jobs_receive_only_through_selected_season(self):
        _, values = self.resolve("2027-01")
        env = dict(os.environ, PATH=f"{self.root}:{os.environ['PATH']}",
                   SEASON=values["season"], LOOKBACK=values["lookback"])
        for job in ("refresh", "draft-sim"):
            with self.subTest(job=job):
                result = subprocess.run(
                    ["bash", "-c", self.step(job, "Ingest weekly stats")],
                    env=env, capture_output=True, text=True, check=True,
                )
                self.assertEqual(result.stdout.splitlines()[1:], [
                    "ingest", "--season", "2023", "--season", "2024",
                    "--season", "2025", "--season", "2026",
                ])


if __name__ == "__main__":
    unittest.main()
