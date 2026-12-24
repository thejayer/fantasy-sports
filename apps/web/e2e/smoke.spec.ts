import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

/**
 * Fixture-backed smoke paths (roadmap 1.2). Requires AUTH_DEV_BYPASS=1 and
 * committed fixtures/sj (forced via SJ_DATA_DIR in playwright.config.ts).
 * Hub-native writes (golf create, members) go to SJ_HUB_DIR (.playwright-hub-data).
 */

const HUB_DIR = path.resolve(__dirname, "../.playwright-hub-data");
test.describe("hub smoke", () => {
  test("leagues list shows Strictly Jayers leagues including golf", async ({
    page,
  }) => {
    await page.goto("/leagues");
    await expect(page.getByRole("heading", { name: /leagues/i })).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Strictly Jayers Football(?! Dynasty)/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Strictly Jayers Football Dynasty/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Strictly Jayers Baseball/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Strictly Jayers Hockey/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Strictly Jayers Golf/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Create golf league/i }),
    ).toBeVisible();
  });

  test("golf league settings tab shows counting knobs", async ({ page }) => {
    await page.goto("/leagues/golf-main?tab=settings");
    await expect(page.getByRole("heading", { name: /Strictly Jayers Golf/i })).toBeVisible();
    await expect(page.getByText(/League settings/i)).toBeVisible();
    await expect(page.getByText(/Missed cut/i)).toBeVisible();
    await expect(page.getByText(/Starts \/ segment/i)).toBeVisible();
    await expect(page.getByText(/Auto-pick default lineup/i)).toBeVisible();
    await expect(page.getByText(/Event multipliers/i)).toBeVisible();
    await expect(page.getByText(/no live tour feed/i)).toBeVisible();
  });

  test("golf draft tab shows OWGR snake picks", async ({ page }) => {
    await page.goto("/leagues/golf-main?tab=draft");
    await expect(page.getByText(/OWGR snake draft · \d+ picks/i)).toBeVisible();
    await expect(page.getByText("Scottie Scheffler").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "All teams" })).toBeVisible();
  });

  test("live golf auction room nominate and sell", async ({ page }) => {
    // Lobby → nominate → bid → pass is chatty against 1s polling; give CI room.
    test.setTimeout(60_000);
    const slug = `golf-live-${Date.now().toString(36).slice(-6)}`;
    await page.goto("/leagues/new");
    await page.locator('input[name="league_id"]').fill(slug);
    await page.locator('input[name="name"]').fill("Live Auction");
    await page.locator('select[name="draft_style"]').selectOption("auction");
    await page.getByText(/Live nomination room/i).click();
    await page.locator('input[name="team_count"]').fill("6");
    await page.locator('input[name="bench"]').fill("2");
    await page.getByRole("button", { name: /Create golf league/i }).click();
    await page.waitForURL(new RegExp(`/leagues/${slug}.*tab=auction`));

    // Create already POSTs auction_room.json before navigation. The panel
    // briefly renders "Open auction room" while the initial GET is in flight —
    // do not race a click on that button (it detaches when the room arrives).
    const live = page.getByText(/Live OWGR auction/i);
    await expect(async () => {
      if (await live.isVisible()) return;
      const openRoom = page.getByRole("button", { name: /Open auction room/i });
      if (await openRoom.isVisible()) {
        await Promise.race([
          openRoom.click({ timeout: 2_000 }),
          live.waitFor({ state: "visible", timeout: 2_000 }),
        ]).catch(() => undefined);
      }
      await expect(live).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });

    await page.getByRole("button", { name: /Start auction/i }).click();
    await expect(
      page.getByRole("heading", { name: /Nominate/i }),
    ).toBeVisible({ timeout: 10_000 });

    // Act as the nominating franchise (first team after start).
    const acting = page.getByLabel(/Acting team/i);
    if (
      await acting
        .evaluate((el) => el.tagName === "SELECT")
        .catch(() => false)
    ) {
      await acting.selectOption({ index: 0 });
    }
    const player = page.getByLabel(/^Player$/i);
    await expect(player).toBeVisible({ timeout: 10_000 });
    await player.selectOption({ index: 1 });
    const nominateBtn = page.getByRole("button", { name: /^Nominate$/i });
    await expect(nominateBtn).toBeEnabled();
    await nominateBtn.click();
    await expect(
      page.getByRole("heading", { name: /^Bidding/i }),
    ).toBeVisible({ timeout: 15_000 });

    // Switch acting team to team 2 and bid, then pass others via timer/pass.
    await acting.selectOption({ index: 1 });
    await page.getByRole("button", { name: /\+\$1/i }).click();
    await expect(page.getByText(/high bid/i)).toBeVisible();
    // Remaining teams pass until sold (skip high bidder — cannot pass).
    for (const idx of [0, 2, 3, 4, 5]) {
      await acting.selectOption({ index: idx });
      const pass = page.getByRole("button", { name: /^Pass$/i });
      if (await pass.isVisible().catch(() => false)) {
        await pass.click();
      }
    }
    await expect(page.getByRole("heading", { name: /^Sold$/i })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Scottie Scheffler").first()).toBeVisible();

    fs.rmSync(path.join(HUB_DIR, slug), { recursive: true, force: true });
    const indexPath = path.join(HUB_DIR, "index.json");
    try {
      const index = JSON.parse(fs.readFileSync(indexPath, "utf8")) as {
        leagues?: Array<{ league_id?: string }>;
      };
      index.leagues = (index.leagues ?? []).filter(
        (row) => row.league_id !== slug,
      );
      fs.writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
    } catch {
      /* ignore */
    }
  });

  test("create golf auction league shows bids and keepers", async ({ page }) => {
    const slug = `golf-auc-${Date.now().toString(36).slice(-6)}`;
    await page.goto("/leagues/new");
    await page.locator('input[name="league_id"]').fill(slug);
    await page.locator('input[name="name"]').fill("Auction Demo");
    await page.locator('select[name="draft_style"]').selectOption("auction");
    await page.locator('input[name="keepers"]').check();
    await page.locator('input[name="team_count"]').fill("6");
    await page.locator('input[name="bench"]').fill("4");
    await page.getByRole("button", { name: /Create golf league/i }).click();
    await page.waitForURL(new RegExp(`/leagues/${slug}`));
    await expect(page.getByText(/OWGR auction/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: /Auction budgets/i })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Bid", exact: true })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Keeper", exact: true })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Yes" }).first()).toBeVisible();

    // Create writes under SJ_HUB_DIR — remove ephemeral league.
    fs.rmSync(path.join(HUB_DIR, slug), { recursive: true, force: true });
    const indexPath = path.join(HUB_DIR, "index.json");
    try {
      const index = JSON.parse(fs.readFileSync(indexPath, "utf8")) as {
        generated_at?: string;
        leagues?: Array<{ league_id?: string }>;
      };
      index.leagues = (index.leagues ?? []).filter(
        (row) => row.league_id !== slug,
      );
      fs.writeFileSync(
        indexPath,
        `${JSON.stringify(index, null, 2)}\n`,
      );
    } catch {
      /* ignore missing index */
    }
  });

  test("golf team roster shows GS and OWGR", async ({ page }) => {
    await page.goto("/leagues/golf-main/teams/1");
    await expect(page.getByRole("heading", { name: /Fairway Phantoms/i })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Scottie Scheffler" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "OWGR" }).first()).toBeVisible();
  });

  test("golf lineup tab shows event chips and roster locks", async ({ page }) => {
    await page.goto("/leagues/golf-main?tab=lineup");
    await expect(page.getByText(/THE PLAYERS Championship/i).first()).toBeVisible();
    await expect(page.getByText(/Set five starters/i)).toBeVisible();
    await expect(page.getByText("Scottie Scheffler").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Save lineup/i })).toBeVisible();
  });

  test("golf scoreboard tab shows week totals and H2H", async ({ page }) => {
    await page.goto("/leagues/golf-main?tab=scoreboard");
    await expect(page.getByText(/Counting scoreboard/i)).toBeVisible();
    await expect(page.getByText(/THE PLAYERS Championship/i).first()).toBeVisible();
    await expect(page.getByText(/\bFinal\b/i).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: /Head-to-head/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Week totals/i })).toBeVisible();
    await expect(page.getByText("Fairway Phantoms").first()).toBeVisible();
  });

  test("golf standings show H2H records from scored weeks", async ({ page }) => {
    await page.goto("/leagues/golf-main?tab=standings");
    await expect(page.getByText(/H2H record from scored event weeks/i)).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Record" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "PF" })).toBeVisible();
    await expect(page.getByText("Bogey Bandits").first()).toBeVisible();
    // Fixture leader after 6.4e derivation (2-0 from two scored events).
    await expect(page.getByText("2-0").first()).toBeVisible();
  });

  test("golf schedule tab shows multipliers and lineup links", async ({ page }) => {
    await page.goto("/leagues/golf-main?tab=schedule");
    await expect(page.getByText(/Curated FedExCup counting slate/i)).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "×" })).toBeVisible();
    await expect(page.getByText(/THE PLAYERS Championship/i).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Set lineup" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Scoreboard" }).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: /Start usage/i })).toBeVisible();
  });

  test("golf golfer detail shows ownership and starts (roadmap 8.3)", async ({
    page,
  }) => {
    await page.goto("/leagues/golf-main/players/1");
    await expect(page.getByRole("heading", { name: /Golfer card/i })).toBeVisible();
    await expect(page.getByText(/Ownership/i).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: /Lineup usage/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Round results/i })).toBeVisible();
  });

  test("golf teams tab shows GS/BE roster pills", async ({ page }) => {
    await page.goto("/leagues/golf-main?tab=teams");
    await expect(page.getByText(/Season rosters are GS starters/i)).toBeVisible();
    await expect(page.getByText(/5 GS · \d+ BE/).first()).toBeVisible();
  });

  test("golf history tab shows archive meta from scored weeks", async ({ page }) => {
    await page.goto("/leagues/golf-main?tab=history");
    await expect(page.getByText(/event weeks projected from the scoreboard/i)).toBeVisible();
    await expect(page.getByRole("link", { name: "All-time" })).toBeVisible();
  });

  test("history trophies view shows playoff and seed champions (7.13)", async ({
    page,
  }) => {
    await page.goto("/leagues/football-main?tab=history&view=trophies");
    await expect(page.getByRole("link", { name: "Trophies" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Trophy case" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Playoff champions" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Regular-season #1" })).toBeVisible();
    await expect(page.getByText(/Only one season is on disk/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Record shelf" })).toBeVisible();
  });

  test("golf team roster shows starters section and event alts", async ({ page }) => {
    await page.goto("/leagues/golf-main/teams/1");
    await expect(page.getByRole("heading", { name: /Starters \(GS\)/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Bench \(BE\)/i })).toBeVisible();
    await expect(page.getByText(/Current event lineup/i)).toBeVisible();
    await expect(page.getByText(/Alt1/i).first()).toBeVisible();
  });

  test("member profile shows trophy chips and feed activity (7.12)", async ({
    page,
  }) => {
    const membersPath = path.join(HUB_DIR, "hub_members.json");
    const feedDir = path.join(HUB_DIR, "football-main", "2026");
    const feedPath = path.join(feedDir, "feed.json");
    fs.mkdirSync(HUB_DIR, { recursive: true });
    fs.mkdirSync(feedDir, { recursive: true });
    fs.writeFileSync(
      membersPath,
      `${JSON.stringify(
        {
          schema_version: 1,
          updated_at: new Date().toISOString(),
          members: [
            {
              email: "profile.demo@example.com",
              role: "member",
              display_name: "Trophy Case",
              bio: "Always drafting RBs.",
              teams: [
                {
                  // Standing #1 in football-main fixtures → trophy chip.
                  league_id: "football-main",
                  team_id: 4,
                  team_name: "Hail Mary Heroes",
                  league_name: "Strictly Jayers Football",
                },
              ],
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
        },
        null,
        2,
      )}\n`,
    );
    fs.writeFileSync(
      feedPath,
      `${JSON.stringify(
        {
          schema_version: 1,
          league_id: "football-main",
          season: 2026,
          updated_at: new Date().toISOString(),
          revision: 1,
          comments: [
            {
              id: "c-profile-demo",
              target_id: "league",
              body: "Trophy shelf check.",
              author_email: "profile.demo@example.com",
              author_name: "Trophy Case",
              team_id: 4,
              created_at: "2026-08-01T12:00:00.000Z",
              deleted_at: null,
            },
          ],
          reactions: [],
          polls: [],
        },
        null,
        2,
      )}\n`,
    );
    try {
      await page.goto("/u/trophy-case");
      await expect(page.getByRole("heading", { name: "Trophy Case" })).toBeVisible();
      await expect(page.getByText("@trophy-case")).toBeVisible();
      await expect(page.getByText("Always drafting RBs.")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Trophy shelf" })).toBeVisible();
      await expect(page.getByRole("link", { name: /1× #1/i })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Franchises" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Recent activity" })).toBeVisible();
      await expect(page.getByText("Trophy shelf check.")).toBeVisible();
    } finally {
      fs.rmSync(membersPath, { force: true });
      fs.rmSync(feedPath, { force: true });
    }
  });

  test("admin center adds email and links an ESPN team", async ({ page }) => {
    const membersPath = path.join(HUB_DIR, "hub_members.json");
    fs.rmSync(membersPath, { force: true });
    try {
      await page.goto("/admin");
      await expect(page.getByRole("heading", { name: /^Admin$/i })).toBeVisible();
      await expect(page.getByRole("link", { name: /^Admin$/i })).toBeVisible();
      await page.getByPlaceholder("member@gmail.com").fill("demo@example.com");
      await page.getByRole("button", { name: /^Add$/i }).click();
      await expect(
        page.getByRole("cell", { name: "demo@example.com" }),
      ).toBeVisible();

      const footballSelect = page.getByLabel(
        /Strictly Jayers Football(?! Dynasty)/i,
      );
      // Team labels come from the mounted snapshot store (fixtures or live ESPN).
      const linkedLabel = (
        await footballSelect.locator("option").nth(1).textContent()
      )?.split("·")[0]?.trim();
      expect(linkedLabel).toBeTruthy();
      await footballSelect.selectOption({ index: 1 });
      await expect(
        page.getByRole("cell", {
          name: new RegExp(
            linkedLabel!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
            "i",
          ),
        }),
      ).toBeVisible();

      // Link a franchise in each remaining league so the portfolio strip
      // covers every sport (roadmap 9.4). Hockey's ESPN year can sit one
      // ahead of football/baseball/golf; home still defaults to the densest
      // year, but 2027 must also have a linked franchise.
      for (const label of [
        /Team for Strictly Jayers Football Dynasty/i,
        /Team for Strictly Jayers Baseball/i,
        /Team for Strictly Jayers Hockey/i,
        /Team for Strictly Jayers Golf/i,
      ]) {
        const select = page.getByLabel(label);
        await expect(select).toBeEnabled();
        await select.selectOption({ index: 1 });
        await expect(select).not.toHaveValue("");
      }

      // Roadmap 7.1/7.2/9.4: franchise links drive the member dashboard,
      // portfolio table, and the "You" marker. Asserted here because this
      // test owns hub_members.json and the specs run in parallel locally.
      await page.goto("/");
      await expect(
        page.getByRole("heading", { name: /Welcome back/i }),
      ).toBeVisible();
      await expect(page.getByText(/leagues linked to your franchise/i)).toBeVisible();
      await expect(
        page.getByRole("heading", { name: /Your portfolio/i }),
      ).toBeVisible();
      await expect(
        page.getByRole("columnheader", { name: "Standing" }),
      ).toBeVisible();
      // Track Q 7.14 — frozen clock (SJ_ON_THIS_DAY_NOW) lands on Week 1's Sep 8.
      await expect(
        page.getByRole("heading", { name: /This day in SJ/i }),
      ).toBeVisible();
      await expect(page.getByText(/Week 1 · 2026/i).first()).toBeVisible();
      await expect(
        page.getByRole("link", { name: /Strictly Jayers Football(?! Dynasty)/i }).first(),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: /Strictly Jayers Baseball/i }).first(),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: new RegExp(linkedLabel!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }).first(),
      ).toBeVisible();

      await page.goto("/leagues/football-main");
      await expect(page.getByText("You", { exact: true }).first()).toBeVisible();

      await page.goto("/leagues/football-main?tab=matchups");
      await expect(page.getByText(/Your matchup/i)).toBeVisible();

      // Selection is component state, so a fresh load has nothing active and no
      // Remove button — pick the row first.
      await page.goto("/admin");
      await page.getByRole("cell", { name: "demo@example.com" }).click();
      page.once("dialog", (dialog) => dialog.accept());
      await page.getByRole("button", { name: /^Remove$/i }).click();
      await expect(
        page.getByRole("cell", { name: "demo@example.com" }),
      ).toHaveCount(0);

      // Unlinked again: the hero is the front door, not an empty dashboard.
      await page.goto("/");
      await expect(
        page.getByRole("heading", { name: /Leagues, teams, and players/i }),
      ).toBeVisible();
    } finally {
      fs.rmSync(membersPath, { force: true });
    }
  });

  test("player names link to a player page (roadmap 7.3)", async ({ page }) => {
    // Server-side search (roadmap 7.11) — q= filters before render.
    await page.goto(
      "/leagues/football-main?tab=players&q=Juan%20Phillips",
    );
    const link = page.getByRole("link", { name: "Juan Phillips" });
    await expect(link).toBeVisible();
    await link.click();
    await expect(page.getByRole("heading", { name: "Juan Phillips" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Eligibility/i })).toBeVisible();
    await expect(page.getByText(/Lineup slot/i)).toBeVisible();
  });

  test("football player page shows multi-week game log (roadmap 8.1)", async ({
    page,
  }) => {
    await page.goto("/leagues/football-main/players/202600001");
    await expect(page.getByRole("heading", { name: "Juan Phillips" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Game log/i })).toBeVisible();
    await expect(page.getByText(/18\.7/)).toBeVisible();
    await expect(page.getByText(/12\.3/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Box" }).first()).toBeVisible();
  });

  test("franchise page shows a career and rivalries (roadmap 7.3)", async ({
    page,
  }) => {
    await page.goto("/leagues/football-main/franchises/1");
    await expect(page.getByRole("heading", { name: /Gridiron Goons/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Season by season/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Rivalries/i })).toBeVisible();
  });

  test("team page shows its own season results (roadmap 7.4)", async ({
    page,
  }) => {
    await page.goto("/leagues/football-main/teams/1");
    await expect(page.getByRole("heading", { name: /Season results/i })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Opponent" })).toBeVisible();
  });

  test("baseball team page lists players the manager dropped (roadmap 7.4)", async ({
    page,
  }) => {
    await page.goto("/leagues/baseball-dynasty/teams/1");
    await expect(
      page.getByRole("heading", { name: /Diamond Dogs/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Dropped this season/i }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Daniel Moore" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: /League adds \/ drops/i }),
    ).toBeVisible();
  });

  test("football settings tab renders synced ESPN settings (roadmap 7.9)", async ({
    page,
  }) => {
    await page.goto("/leagues/football-main?tab=settings");
    await expect(page.getByText(/As ESPN reports them/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Roster", exact: true })).toBeVisible();
    await expect(page.getByText(/Slots/i).first()).toBeVisible();
  });

  test("football scoring lab flips a week 14 matchup when PPR turns on (roadmap 8.4)", async ({
    page,
  }) => {
    await page.goto("/leagues/football-main?tab=sandbox&week=14");
    await expect(page.getByText(/Scoring lab/i).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: /Team totals/i })).toBeVisible();
    await page.getByRole("button", { name: /week 14/i }).click();
    const rec = page.getByLabel("Receptions (PPR) value");
    await expect(rec).toBeVisible();
    const official = await rec.inputValue();
    await rec.fill(String(Number(official) + 1));
    await expect(page.getByText(/W → L|L → W/)).toBeVisible();
  });

  test("baseball scoring lab reweights HR (roadmap 8.4)", async ({ page }) => {
    await page.goto("/leagues/baseball-dynasty?tab=sandbox");
    await expect(page.getByText(/Season Points/i).first()).toBeVisible();
    const hr = page.getByLabel("HR value");
    await expect(hr).toBeVisible();
    await hr.fill("10");
    await expect(page.locator("td.is-delta, .is-delta").first()).toBeVisible();
  });

  test("hockey league opens standings and scoring lab from fixtures", async ({
    page,
  }) => {
    await page.goto("/leagues/hockey-main");
    await expect(
      page.getByRole("heading", { name: /Strictly Jayers Hockey/i }),
    ).toBeVisible();
    await expect(page.getByText(/player values from ESPN \+ NHL data/i)).toBeVisible();
    await expect(page.getByText(/Hockey · Redraft/i)).toBeVisible();
    await page.goto("/leagues/hockey-main?tab=sandbox");
    await expect(page.getByText(/Scoring lab/i).first()).toBeVisible();
    // "G value" is a substring of "PPG value" / "SOG value" — match exact.
    const goals = page.getByRole("spinbutton", { name: "G value", exact: true });
    await expect(goals).toBeVisible();
    await goals.fill("6");
    await expect(page.locator("td.is-delta, .is-delta").first()).toBeVisible();
  });

  test("hockey projections board shows values, ROS, and a breakdown (HOCKEY-PORT H2/H3)", async ({
    page,
  }) => {
    await page.goto("/leagues/hockey-main?tab=projections");
    for (const header of ["Value", "ROS", "ESPN /G", "Plays", "Source"]) {
      await expect(page.getByRole("columnheader", { name: header })).toBeVisible();
    }
    const firstValue = page.locator('td[data-label="Value"]').first();
    await expect(firstValue).toHaveText(/^\d+\.\d{2}$/);
    // H2b: the board states how accurate the model was on past seasons.
    await expect(page.locator(".hockey-backtest-line")).toContainText(/Backtested on 2022–23/);
    // Expandable inputs per player (one row at a time keeps the page light).
    await page.getByRole("link", { name: "Inputs", exact: true }).first().click();
    await expect(page).toHaveURL(/open=\d+/);
    const breakdown = page.locator("tr.value-breakdown-row");
    await expect(breakdown.getByText(/of the blend/).first()).toBeVisible();
    await expect(breakdown.getByText(/Plays \d+%/)).toBeVisible();
    await page.getByRole("link", { name: "Hide inputs" }).click();
    await expect(page.locator("tr.value-breakdown-row")).toHaveCount(0);

    // Recent-form and position filters are server links.
    await page.getByRole("link", { name: "Recent form", exact: true }).click();
    await expect(page).toHaveURL(/recent=1/);
    await page.getByRole("link", { name: "G", exact: true }).click();
    await expect(page).toHaveURL(/pos=G/);
    const positions = await page.locator('td[data-label="Pos"]').allTextContents();
    expect(positions.length).toBeGreaterThan(0);
    expect(positions.every((p) => p.trim() === "G")).toBe(true);

    // Roster and Waivers carry the same value.
    await page.goto("/leagues/hockey-main/teams/1");
    await expect(page.getByRole("columnheader", { name: "Value", exact: true })).toBeVisible();
    await page.goto("/leagues/hockey-main?tab=waivers");
    await expect(page.getByRole("columnheader", { name: "ROS" })).toBeVisible();
  });

  test("hockey decision tools: waiver board, compare, move, depth (HOCKEY-PORT H5a)", async ({
    page,
  }) => {
    await page.goto("/leagues/hockey-main?tab=tools");
    for (const name of ["Waiver board", "Compare free agents", "Evaluate a move", "Weakest to best"]) {
      await expect(page.getByRole("link", { name }).first()).toBeVisible();
    }

    // Waiver board: upgrade over the picked team's weakest player; filters are links.
    await page.goto("/leagues/hockey-main?tab=tools&view=waivers&team=1");
    for (const header of ["Value", "Upgrade", "Replaces", "Next 7d"]) {
      await expect(page.getByRole("columnheader", { name: header, exact: true })).toBeVisible();
    }
    // H7: ESPN ownership with the 7-day change, and a Rising filter.
    await expect(page.getByRole("columnheader", { name: "ESPN %" })).toBeVisible();
    await expect(page.locator('td[data-label="ESPN %"]', { hasText: /^\d+\.\d/ }).first()).toBeVisible();
    await page.getByRole("link", { name: "Rising", exact: true }).click();
    await expect(page).toHaveURL(/rising=1/);
    await page.goto("/leagues/hockey-main?tab=tools&view=waivers&team=1");
    await page.getByRole("link", { name: "D", exact: true }).click();
    await expect(page).toHaveURL(/pos=D/);
    await expect(page).toHaveURL(/team=1/);

    // Tick two free agents → compare with a verdict.
    const boxes = page.getByRole("checkbox");
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    await page.getByRole("button", { name: /Compare selected/ }).click();
    await expect(page).toHaveURL(/view=compare/);
    await expect(page.getByText(/is the pick|is the better player/)).toBeVisible();
    await expect(page.locator("td.is-best").first()).toBeVisible();

    // Evaluate a move: pick a drop and an add.
    await page.goto("/leagues/hockey-main?tab=tools&view=move&team=1");
    await page.locator('select[name="drop"]').selectOption({ index: 1 });
    await page.locator('select[name="add"]').selectOption({ index: 1 });
    await page.getByRole("button", { name: "Evaluate", exact: true }).click();
    await expect(page).toHaveURL(/drop=\d+&add=\d+/);
    await expect(page.getByRole("columnheader", { name: "Change" })).toBeVisible();

    // Weakest to best: one bar list per position group.
    await page.goto("/leagues/hockey-main?tab=tools&view=depth&team=1");
    await expect(page.getByText("Forwards — weakest first")).toBeVisible();
    await expect(page.locator(".depth-bar-row").first()).toBeVisible();
  });

  test("hockey daily tools: start/sit, goalies, streaming, GP pace (HOCKEY-PORT H5b)", async ({
    page,
  }) => {
    // Start/sit: day chips, a filled lineup, and reasons on the bench.
    await page.goto("/leagues/hockey-main?tab=tools&view=lineup&team=1");
    await expect(page.getByText(/Best lineup for/)).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Expected" }).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sits" })).toBeVisible();
    await page.locator('.table-filters a').nth(2).click();
    await expect(page).toHaveURL(/date=\d{4}-\d{2}-\d{2}/);

    // Goalie starts: model columns.
    await page.goto("/leagues/hockey-main?tab=tools&view=goalies");
    for (const header of ["Start", "Win", "Saves", "If starts"]) {
      await expect(page.getByRole("columnheader", { name: header, exact: true })).toBeVisible();
    }

    // Streaming planner: weekly adds + day-by-day.
    await page.goto("/leagues/hockey-main?tab=tools&view=streaming&team=1");
    await expect(page.getByRole("heading", { name: "Best adds this week" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Day by day" })).toBeVisible();

    // GP pace: every capped slot with a status.
    await page.goto("/leagues/hockey-main?tab=tools&view=pace&team=1");
    await expect(page.getByText(/Day \d+ of \d+/)).toBeVisible();
    for (const slot of ["Forwards", "Defense", "Goalies", "Utility"]) {
      await expect(page.getByRole("cell", { name: slot, exact: true })).toBeVisible();
    }
    await expect(page.locator(".pace-track").first()).toBeVisible();
  });

  test("hockey injuries & alerts: lineup alerts, injury news, feed (HOCKEY-PORT H6)", async ({
    page,
  }) => {
    await page.goto("/leagues/hockey-main?tab=tools&view=alerts&team=1");
    await expect(page.getByRole("heading", { name: /Lineup alerts/ })).toBeVisible();
    await expect(page.locator(".alert-item").first()).toBeVisible();
    await expect(page.locator(".alert-badge").first()).toContainText(/Fix|Check|FYI/);
    await expect(page.getByRole("heading", { name: /Injury news/ })).toBeVisible();
    for (const change of ["Hurt", "Nearing return", "Back"]) {
      await expect(page.getByRole("cell", { name: new RegExp(`^${change}`) }).first()).toBeVisible();
    }
    // Player names link to ESPN news.
    await expect(page.locator('a[href^="https://www.espn.com/nhl/player/news/_/id/"]').first()).toBeVisible();
    // Discord stays off in CI (no SJ_HOCKEY_INJURY_DISCORD).
    await expect(page.getByRole("button", { name: "Post injury news to Discord" })).toBeDisabled();

    // Injury news rides in the league Feed.
    await page.goto("/leagues/hockey-main?tab=activity");
    await expect(page.getByText(/is nearing a return/).first()).toBeVisible();
  });

  test("hockey My tags: watch a free agent, see it on the board, clear it (HOCKEY-PORT H8)", async ({
    page,
  }) => {
    await page.goto("/leagues/hockey-main?tab=tools&view=tags");
    const picker = page.locator(".tag-editor select").first();
    const value = await picker.locator("option", { hasText: "FA)" }).first().getAttribute("value");
    await picker.selectOption(value!);
    await page.getByLabel("Watch").check();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Saved.");
    await expect(page.getByRole("heading", { name: /Tagged players \(1\)/ })).toBeVisible();

    await page.goto("/leagues/hockey-main?tab=tools&view=waivers&watch=1");
    await expect(page.locator('td[data-label="Player"]', { hasText: "★" })).toHaveCount(1);

    // Clean up so reruns start empty.
    await page.goto(`/leagues/hockey-main?tab=tools&view=tags&edit=${value}`);
    await page.getByRole("button", { name: "Clear tags" }).click();
    await expect(page.getByRole("heading", { name: /Tagged players \(0\)/ })).toBeVisible();
  });

  test("hockey roster and waivers show NHL bio + ice time (HOCKEY-PORT H1)", async ({
    page,
  }) => {
    await page.goto("/leagues/hockey-main/teams/1");
    for (const header of ["Age", "Ht", "Wt", "Team", "Role", "PP", "Linemates", "EV min", "PP min"]) {
      await expect(
        page.getByRole("columnheader", { name: header, exact: true }),
      ).toBeVisible();
    }
    // Hockey no longer borrows football's projection columns.
    await expect(page.getByRole("columnheader", { name: "Floor" })).toHaveCount(0);
    // SJ Hockey is F / D / G only: one Position column, no C/LW/RW or Slot.
    await expect(page.getByRole("columnheader", { name: "Position", exact: true })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Slot", exact: true })).toHaveCount(0);
    await expect(page.getByRole("columnheader", { name: "Pos", exact: true })).toHaveCount(0);
    const cells = await page.locator('td[data-label="Position"]').allTextContents();
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.every((c) => /^[FDG]( · (Bench|IR))?$/.test(c.trim()))).toBe(true);
    // Height renders from nhl_context.json (e.g. 6'1").
    await expect(page.locator('td[data-label="Ht"]', { hasText: /\d'\d+"/ }).first()).toBeVisible();

    await page.goto("/leagues/hockey-main?tab=waivers");
    for (const header of ["Age", "EV min", "PP min"]) {
      await expect(page.getByRole("columnheader", { name: header })).toBeVisible();
    }
  });

  test("secondary tabs live behind the More disclosure (roadmap 7.5)", async ({
    page,
  }) => {
    await page.goto("/leagues/football-main");
    // History is not a primary tab, so it must not be in the visible row.
    await expect(page.getByRole("link", { name: "History" })).toBeHidden();
    await page.getByRole("group").filter({ hasText: "More" }).first().click();
    await expect(page.getByRole("link", { name: "History" })).toBeVisible();
  });

  test("single-season fixtures render no season chips (roadmap 3.2/7.5)", async ({
    page,
  }) => {
    // Committed fixtures are current-season only, so the switcher hides itself.
    // The 4-visible + "N more" split is unit-tested against a 12-season league.
    await page.goto("/leagues/football-main");
    await expect(page.locator(".season-switch")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Standings" })).toBeVisible();
  });

  test("football standings render fixture team names", async ({ page }) => {
    await page.goto("/leagues/football-main");
    await expect(page.getByText("Gridiron Goons")).toBeVisible();
    await expect(page.getByText("End Zone Enforcers")).toBeVisible();
    await expect(page.getByRole("link", { name: "Standings" })).toBeVisible();
  });

  test("football matchup box score shows league points (roadmap 8.1)", async ({
    page,
  }) => {
    await page.goto(
      "/leagues/football-main?tab=matchups&view=week&week=14&box=1-2",
    );
    await expect(page.getByText(/Week 14 box score/i)).toBeVisible();
    await expect(page.getByText("Juan Phillips").first()).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Pts" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /Week 14 matchups/i })).toBeVisible();
  });

  test("team roster page lists players", async ({ page }) => {
    await page.goto("/leagues/football-main/teams/1");
    await expect(page.getByRole("heading", { name: "Gridiron Goons" })).toBeVisible();
    // First roster player on team_id 1 in committed football-main/2026.json.
    // Dropped this season also names him (fixture add then drop), so the
    // roster cell is not the only match.
    await expect(page.getByText("Juan Phillips").first()).toBeVisible();
  });

  test("unknown league and team return the not-found panel", async ({
    page,
  }) => {
    await page.goto("/leagues/no-such-league");
    await expect(page.getByText("That page is not here.")).toBeVisible();

    await page.goto("/leagues/football-main/teams/999");
    await expect(page.getByText("That page is not here.")).toBeVisible();
  });

  test("login redirects home when AUTH_DEV_BYPASS is on", async ({ page }) => {
    await page.goto("/login");
    await expect(page).toHaveURL(/\/($|\?)/);
  });

  test("projections tab shows season VOR board", async ({ page }) => {
    await page.goto("/leagues/football-main?tab=projections");
    await expect(page.getByText(/Season projections/i)).toBeVisible();
    await expect(page.getByText("Patrick Mahomes")).toBeVisible();
  });

  test("tools playoff-odds board renders fixture make probs", async ({
    page,
  }) => {
    await page.goto("/leagues/football-main?tab=tools&view=playoff-odds");
    await expect(page.getByText(/Make-playoffs Monte Carlo/i)).toBeVisible();
    await expect(page.getByText("Hail Mary Heroes")).toBeVisible();
  });

  test("tools draft slot 1 shows exported snapshot chips only", async ({
    page,
  }) => {
    await page.goto("/leagues/football-main?tab=tools&view=draft&slot=1");
    await expect(page.getByRole("heading", { name: "Who you land" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Slot 1", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Slot 2", exact: true })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("cell", { name: "QB Fixture 1", exact: true }).first(),
    ).toBeVisible();
  });

  test("tools waivers board lists ESPN free agents", async ({ page }) => {
    await page.goto("/leagues/football-main?tab=tools&view=waivers");
    await expect(page.getByText(/ESPN free agents/i)).toBeVisible();
    await expect(page.getByText("Alexander White")).toBeVisible();
  });

  test("tools start/sit uses typical-week posteriors", async ({ page }) => {
    // Pin ?team=1 so this does not depend on SJ_DEV_VIEWER_EMAIL / admin links
    // (those default Start/Sit onto standing #1, currently Hail Mary Heroes).
    await page.goto(
      "/leagues/football-main?tab=tools&view=start-sit&team=1",
    );
    await expect(page.getByText(/Typical-week posteriors/i)).toBeVisible();
    // Fixture overlay maps roster ESPN id → weekly Mahomes GSIS; UI keeps roster name.
    await expect(page.getByText("Juan Phillips")).toBeVisible();
  });

  test("draft results tab shows ESPN picks", async ({ page }) => {
    await page.goto("/leagues/football-main?tab=draft");
    await expect(page.getByText(/ESPN draft results/i)).toBeVisible();
    await expect(page.getByText("Juan Phillips")).toBeVisible();
  });

  test("dynasty roster and draft show keeper badges (7.9b)", async ({ page }) => {
    await page.goto("/leagues/football-dynasty/teams/1");
    // Same name can appear in Dropped this season and on the roster.
    await expect(page.getByText("Gregory Rivera").first()).toBeVisible();
    await expect(page.getByText("Keeper", { exact: true }).first()).toBeVisible();
    await page.goto("/leagues/football-dynasty?tab=draft");
    await expect(page.getByRole("columnheader", { name: "Keeper", exact: true })).toBeVisible();
    await expect(page.getByText("Keeper", { exact: true }).first()).toBeVisible();
  });

  test("feed tab shows system events from transactions", async ({ page }) => {
    await page.goto("/leagues/football-main?tab=activity");
    await expect(
      page.getByText(/Transactions, results, and digests/i),
    ).toBeVisible();
    await expect(page.getByText(/FA ADDED/i).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Feed" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Newest first" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Oldest first" })).toBeVisible();
    await expect(page.getByLabel("Feed from date")).toBeVisible();
    await expect(page.getByLabel("Feed to date")).toBeVisible();
  });

  test("recap tab shows the weekly power-rankings column", async ({ page }) => {
    await page.goto("/leagues/football-main?tab=recap&week=14");
    await expect(page.getByRole("heading", { name: /Weekly recap/i })).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: /Enforcers cash a 56-point apology tour/i,
      }),
    ).toBeVisible();
    await expect(page.getByText(/End Zone Enforcers drop 130.3/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /week 13/i })).toBeVisible();
  });

  test("tools landing cards name each decision tool", async ({ page }) => {
    await page.goto("/leagues/football-main?tab=tools");
    await expect(page.getByRole("heading", { name: "Trade Desk" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Playoff Odds" })).toBeVisible();
  });

  test("baseball waivers tab lists free agents", async ({ page }) => {
    await page.goto("/leagues/baseball-dynasty?tab=waivers");
    await expect(page.getByText(/ESPN free agents/i)).toBeVisible();
    await expect(page.getByText("Jonathan Ward")).toBeVisible();
  });

  test("baseball Season Points hides category board (roadmap 8.2)", async ({
    page,
  }) => {
    await page.goto("/leagues/baseball-dynasty?tab=tools");
    await expect(page.getByRole("heading", { name: "Usage Caps" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Category Board" }),
    ).toHaveCount(0);
    await page.goto("/leagues/baseball-dynasty?tab=tools&view=categories");
    await expect(
      page.getByText(/Category Board is for H2H \/ roto leagues/i),
    ).toBeVisible();
  });

  test("baseball analysis tab shows slot table and chart (roadmap 8.5)", async ({
    page,
  }) => {
    await page.goto("/leagues/baseball-dynasty?tab=analysis");
    await expect(page.getByRole("heading", { name: "Analysis" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Points by lineup slot" }),
    ).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Starters" }).first()).toBeVisible();
    await expect(page.getByText("Bat Flip Bandits").first()).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Batters vs pitchers" }),
    ).toBeVisible();
    await expect(page.getByRole("img", { name: /Season points by team/i })).toBeVisible();
    await page.getByRole("link", { name: "Daily" }).click();
    await expect(page).toHaveURL(/series=daily/);
  });

  test("hockey analysis tab shows slot table and skater/goalie split (roadmap 8.5)", async ({
    page,
  }) => {
    await page.goto("/leagues/hockey-main?tab=analysis");
    await expect(page.getByRole("heading", { name: "Analysis" }).first()).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Points by lineup slot" }),
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Forward" }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Skaters vs goalies" }),
    ).toBeVisible();
    await expect(page.getByRole("img", { name: /Season points by team/i })).toBeVisible();
    await page.getByRole("link", { name: "Daily" }).click();
    await expect(page).toHaveURL(/series=daily/);
  });

  test("baseball hall of shame ranks fixture drop by season FP (roadmap 9.5)", async ({
    page,
  }) => {
    await page.goto("/leagues/baseball-dynasty?tab=drops");
    await expect(page.getByRole("heading", { name: /Hall of Shame/i })).toBeVisible();
    await expect(page.getByText(/worst drops this season/i)).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Season FP" }).first(),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Daniel Moore" }).first()).toBeVisible();
    await expect(page.getByText("541.5").first()).toBeVisible();
    await expect(page.getByText("Diamond Dogs").first()).toBeVisible();
    await expect(page.getByText(/Bruce Green/).first()).toBeVisible();
  });

  test("baseball Season Points standings show points without H2H record", async ({
    page,
  }) => {
    await page.goto("/leagues/baseball-dynasty");
    await expect(page.getByText(/Season Points/i).first()).toBeVisible();
    await expect(
      page.getByText(/standings by cumulative fantasy points/i),
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Season FP" }),
    ).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Record" })).toHaveCount(
      0,
    );
  });

  test("baseball tools usage caps show team IP (roadmap 8.2)", async ({
    page,
  }) => {
    await page.goto("/leagues/baseball-dynasty?tab=tools&view=usage");
    await expect(page.getByText(/Season IP vs/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: /Team IP/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Team GS vs/i })).toBeVisible();
    await expect(page.getByText(/Period 24 IP vs/i)).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Curveball Crew" }),
    ).toBeVisible();
  });

  test("baseball tools trailing windows show PR splits (roadmap 8.2)", async ({
    page,
  }) => {
    await page.goto("/leagues/baseball-dynasty?tab=tools&view=trailing&window=15");
    await expect(page.getByText(/Hot streaks from ESPN PR15/i)).toBeVisible();
    await expect(page.getByRole("link", { name: "30 days" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Batters" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Pitchers" })).toBeVisible();
  });

  test("baseball tools schedule counts matchup-period games (roadmap 8.2)", async ({
    page,
  }) => {
    await page.goto("/leagues/baseball-dynasty?tab=tools&view=schedule");
    await expect(page.getByText(/Games per fantasy team in matchup period 24/i)).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Player games" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Two-start pitchers/i })).toBeVisible();
    await expect(page.getByText("Douglas Price")).toBeVisible();
  });

  test("baseball tools daily locks show today's slate (roadmap 8.2)", async ({
    page,
  }) => {
    await page.goto("/leagues/baseball-dynasty?tab=tools&view=locks");
    await expect(page.getByText(/Today's lineup locks for 2026-07-27/i)).toBeVisible();
    await expect(page.getByText("HOU @ ARI")).toBeVisible();
    await expect(page.getByRole("cell", { name: "17:05 UTC" }).first()).toBeVisible();
  });

  test("baseball Season Points matchups explain no H2H (roadmap 8.2)", async ({
    page,
  }) => {
    await page.goto("/leagues/baseball-dynasty?tab=matchups");
    await expect(page.getByText(/No head-to-head matchups/i)).toBeVisible();
    await expect(page.getByText(/Season Points/i).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Category box" })).toHaveCount(
      0,
    );
  });

  test("AI rankings landing and CFB board (roadmap 7.16)", async ({ page }) => {
    await page.goto("/rankings");
    await expect(page.getByRole("heading", { name: /AI Rankings/i })).toBeVisible();
    await expect(
      page.getByRole("link", { name: /College football/i }),
    ).toBeVisible();
    await page.goto("/rankings/cfb");
    await expect(page.getByRole("heading", { name: /College football/i })).toBeVisible();
    await expect(page.getByText(/Buckeyes hold serve/i)).toBeVisible();
    await expect(page.getByText("Ohio State").first()).toBeVisible();
    await expect(page.getByText(/What last week got right/i)).toBeVisible();
  });

  test("shell polish: two-row header, opaque nav, credentialed manifest", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 844 });
    await page.addStyleTag({
      content: `html{overflow-y:scroll!important}::-webkit-scrollbar{width:15px}`,
    });
    await page.goto("/");
    const switcher = page.getByRole("navigation", { name: "Strictly Jayers apps" });
    await expect(switcher.getByText("Hub", { exact: true })).toBeVisible();
    await expect(switcher.getByText("Bets", { exact: true })).toBeVisible();
    await expect(switcher.getByText("Fitness", { exact: true })).toBeVisible();
    await expect(switcher.getByText("Vibe", { exact: true })).toBeVisible();
    await expect(switcher.getByText("Portal")).toHaveCount(0);
    const mark = page.locator(".sj-mark").first();
    await expect(mark).toBeVisible();
    const markBox = await mark.boundingBox();
    expect(markBox).toBeTruthy();
    expect(Math.abs(markBox!.width - markBox!.height)).toBeLessThan(2);
    const brand = page.locator(".sj-side > .brand-mark").first();
    const apps = page.locator(".sj-side-group-apps");
    const brandBox = await brand.boundingBox();
    const appsBox = await apps.boundingBox();
    expect(appsBox!.y).toBeGreaterThan(brandBox!.y + 8);
    const vibeClip = await switcher.evaluate((nav) => {
      const vibe = [...nav.querySelectorAll("a, span")].find(
        (el) => el.textContent?.trim() === "Vibe",
      );
      if (!vibe) return { missing: true, clipped: true };
      const nr = nav.getBoundingClientRect();
      const vr = vibe.getBoundingClientRect();
      return {
        missing: false,
        clipped: vr.right > nr.right + 1 || vibe.scrollWidth > vibe.clientWidth + 1,
        text: vibe.textContent?.trim(),
      };
    });
    expect(vibeClip.missing).toBe(false);
    expect(vibeClip.clipped).toBe(false);
    expect(vibeClip.text).toBe("Vibe");
    const cross = await page
      .locator('link[rel="manifest"]')
      .first()
      .getAttribute("crossorigin");
    expect(cross).toBe("use-credentials");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const navBg = await page.locator(".mobile-nav").evaluate((el) => {
      const bg = getComputedStyle(el).backgroundColor;
      return { bg, alpha: bg.startsWith("rgba") ? bg : "opaque" };
    });
    expect(navBg.bg).toMatch(/rgb\(\s*7,\s*8,\s*11\s*\)/);
    expect(navBg.alpha).toBe("opaque");
  });

  test("AI fantasy power rankings (roadmap 7.16)", async ({ page }) => {
    await page.goto("/rankings/fantasy?league=football-main");
    await expect(
      page.getByRole("heading", { name: /Fantasy power rankings/i }),
    ).toBeVisible();
    await expect(page.getByText("Hail Mary Heroes").first()).toBeVisible();
    await expect(page.getByRole("link", { name: /Hockey Main/i })).toBeVisible();
    await page.goto("/rankings/fantasy?league=hockey-main");
    await expect(page.getByText("Crease Crashers").first()).toBeVisible();
  });
});
