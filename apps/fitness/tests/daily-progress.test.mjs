import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "public");

function loadDailyProgress() {
  const sandbox = vm.createContext({ console });
  vm.runInContext(fs.readFileSync(path.join(root, "progress-daily.js"), "utf8"), sandbox, {
    filename: "progress-daily.js",
  });
  return sandbox;
}

describe("daily progress fixture", () => {
  const ctx = loadDailyProgress();
  const fixture = ctx.getDailyProgressFixture();

  it("ships Richie and Austin only, from a local fixture", () => {
    expect(fixture.people.map((person) => person.firstName)).toEqual(["Richie", "Austin"]);
    expect(fixture.people.map((person) => person.id)).toEqual(["richie", "austin"]);
    expect(fixture.source.toLowerCase()).toContain("local test fixture");
    expect(fixture.stepGoal).toBe(10000);
    expect(JSON.stringify(fixture)).not.toMatch(/protein|eaten|webhook/i);
  });

  it("formats Monday Nov 30 as the day line date", () => {
    expect(ctx.formatDailyProgressDate("2026-11-30")).toBe("MON NOV 30");
    expect(ctx.formatDailyProgressDate("2026-12-04")).toBe("FRI DEC 4");
  });

  it("sums calories and caps the step bar at the 10,000 goal", () => {
    const richie = ctx.getDailyProgressPerson("richie");
    const monday = richie.days.find((day) => day.date === "2026-11-30");
    const summary = ctx.summarizeDailyProgressDay(monday);
    expect(summary.total).toBe(monday.calories.active + monday.calories.resting);
    expect(summary.sessions).toBe(1);
    expect(summary.minutes).toBe(38);
    expect(ctx.dailyProgressStepPercent(11240, 10000)).toBe(100);
    expect(ctx.dailyProgressStepPercent(9812, 10000)).toBe(98);
  });

  it("renders both people, an empty workout day, and escaped text", () => {
    const austin = ctx.getDailyProgressPerson("austin");
    const html = ctx.renderDailyProgressDays(austin, { "austin:2026-11-30": true });
    expect(html).toContain("MON NOV 30");
    expect(html).toContain("Daily summary");
    expect(html).toContain("Calories burned");
    expect(html).toContain("Active 640 kcal · Resting 1,902 kcal");
    expect(html).toContain("10,040 of 10,000");
    expect(html).toContain("Tennis");
    expect(html).toContain("74 min");
    expect(html).toContain("510 active kcal");
    expect(html).toContain("136 bpm");
    expect(html).toContain("Ended 8:12 PM");
    expect(html).toContain("No Apple Watch workout");
    expect(html).toContain("Local test fixture");
    expect(html).toContain('hidden');

    const escaped = ctx.renderDailyProgressDays(
      {
        id: "richie",
        firstName: "Richie",
        days: [
          {
            date: "2026-11-30",
            calories: { active: 1, resting: 2 },
            steps: 3,
            workouts: [
              {
                type: "<script>",
                durationMin: 5,
                activeKcal: 6,
                avgHr: 70,
                endTime: `7" PM`,
              },
            ],
          },
        ],
      },
      { "richie:2026-11-30": true },
    );
    expect(escaped).toContain("&lt;script&gt;");
    expect(escaped).not.toContain("<script>");
    expect(escaped).toContain("7&quot; PM");
  });
});
