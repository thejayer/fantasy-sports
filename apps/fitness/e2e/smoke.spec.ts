import { expect, test } from "@playwright/test";

function progressWorkoutLabel(isoDate: string, count: number) {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const noun = count === 1 ? "Apple Watch workout" : "Apple Watch workouts";
  return isoDate === today ? `Today's ${noun}` : noun;
}

test.describe("fitness smoke", () => {
  test("health probe", async ({ request }) => {
    const response = await request.get("/api/health");
    expect(response.ok()).toBeTruthy();
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      service: "sj-fitness",
    });
  });

  test("first look is a short editorial dashboard", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("body[data-fitness-ready='1']")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    await expect(page).toHaveTitle(/Fitness · Strictly Jayers/);
    await expect(
      page.getByRole("link", { name: "Strictly Jayers" }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Strictly Jayers" }).getByText("Fitness"),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Fitness", exact: true }),
    ).toBeVisible();

    const appNav = page.getByRole("navigation", { name: "Fitness" });
    await expect(appNav.getByRole("button", { name: "Dashboard" })).toBeVisible();
    await expect(appNav.getByRole("button", { name: "Log", exact: true })).toBeVisible();
    await expect(appNav.getByRole("button", { name: "Planner" })).toBeVisible();
    await expect(appNav.getByRole("button", { name: "Progress" })).toBeVisible();
    for (const room of ["Calendar", "Goals", "Profile", "Sports", "Golf GPS", "Library", "Programs", "Compare"]) {
      await expect(appNav.getByRole("button", { name: room })).toBeVisible();
    }
    await expect(page.locator(".app-shell > .sidebar")).toBeHidden();
    await expect(page.locator("#navMore")).toBeHidden();
    await expect(page.getByRole("heading", { name: "Hybrid training cockpit" })).toHaveCount(0);

    const viewport = page.viewportSize();
    const logSession = page.getByRole("button", { name: /Log session/ }).first();
    await expect(logSession).toBeVisible();
    const logBox = await logSession.boundingBox();
    expect(logBox).toBeTruthy();
    expect(logBox.y + logBox.height).toBeLessThan(viewport.height);

    const checkin = page.getByRole("heading", { name: /how you feel today/i });
    const checkinBox = await checkin.boundingBox();
    expect(checkinBox).toBeTruthy();
    expect(checkinBox.y).toBeGreaterThan(viewport.height);
  });

  test("1024px uses the shared sidebar, not the legacy in-page nav", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto("/");
    await expect(page.locator("body[data-fitness-ready='1']")).toBeVisible({
      timeout: 15_000,
    });
    const appNav = page.getByRole("navigation", { name: "Fitness" });
    await expect(page.locator(".app-shell > .sidebar")).toBeHidden();
    await expect(page.locator("#navMore")).toBeHidden();
    const dash = await appNav.getByRole("button", { name: "Dashboard" }).boundingBox();
    const log = await appNav
      .getByRole("button", { name: "Log", exact: true })
      .boundingBox();
    expect(dash, "Dashboard should be in the sidebar").toBeTruthy();
    expect(log, "Log should be in the sidebar").toBeTruthy();
    expect(dash!.x).toBeLessThan(240);
    expect(Math.abs(dash!.x - log!.x)).toBeLessThan(8);
    expect(log!.y).toBeGreaterThan(dash!.y);
    await expect(appNav.getByRole("button", { name: "Sports" })).toBeVisible();
    await expect(appNav.getByRole("button", { name: "Compare" })).toBeVisible();
  });

  test("sidebar rooms switch views without the legacy More toggle", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("body[data-fitness-ready='1']")).toBeVisible({
      timeout: 15_000,
    });
    const appNav = page.getByRole("navigation", { name: "Fitness" });
    await expect(appNav.getByRole("button", { name: "Sports" })).toBeVisible();
    await expect(appNav.getByRole("button", { name: "Golf GPS" })).toBeVisible();
    await expect(appNav.getByRole("button", { name: "Library" })).toBeVisible();
    await expect(appNav.getByRole("button", { name: "Programs" })).toBeVisible();
    await expect(appNav.getByRole("button", { name: "Compare" })).toBeVisible();
    await expect(appNav.getByRole("button", { name: "Profile" })).toBeVisible();
    await appNav.getByRole("button", { name: "Sports" }).click();
    await expect(page.locator("#sports")).toBeVisible();
  });

  test("log workout view still exposes sport templates", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("body[data-fitness-ready='1']")).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: /Log session/ }).first().click();
    await expect(page.locator("#log")).toBeVisible();
    await expect(page.locator("#sessionType")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Fitness", exact: true })).toBeHidden();
    await expect(page.getByRole("button", { name: /Log session/ }).first()).toBeVisible();
  });

  test("progress tab shows Richie and Austin daily summaries from the local fixture", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("body[data-fitness-ready='1']")).toBeVisible({
      timeout: 15_000,
    });
    await page
      .getByRole("navigation", { name: "Fitness" })
      .getByRole("button", { name: "Progress" })
      .click();
    const progress = page.locator("#progress");
    await expect(progress).toBeVisible();
    await expect(progress.getByRole("heading", { name: "Richie", exact: true })).toBeVisible();
    await expect(progress.getByRole("tab", { name: "Austin" })).toBeVisible();
    await expect(progress.getByRole("button", { name: /FRI DEC 4\s+Daily summary/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await expect(progress.getByText("Calories burned").first()).toBeVisible();
    await expect(progress.getByText("Active 684 kcal · Resting 1,712 kcal")).toBeVisible();
    await expect(progress.getByText("11,240 of 10,000")).toBeVisible();
    await expect(progress.getByText("Traditional Strength Training")).toBeVisible();
    await expect(
      progress
        .locator("#daily-day-richie-2026-12-04")
        .getByText(progressWorkoutLabel("2026-12-04", 2), { exact: true }),
    ).toBeVisible();
    await expect(progress.getByText(/128 bpm/)).toBeVisible();
    await expect(
      progress.locator("#daily-day-richie-2026-12-04").getByText("Local test fixture"),
    ).toBeVisible();

    const friday = progress.getByRole("button", { name: /FRI DEC 4\s+Daily summary/ });
    await friday.click();
    await expect(friday).toHaveAttribute("aria-expanded", "false");
    await expect(progress.locator("#daily-day-richie-2026-12-04")).toBeHidden();

    const monday = progress.getByRole("button", { name: /MON NOV 30\s+Daily summary/ });
    await monday.click();
    await expect(monday).toHaveAttribute("aria-expanded", "true");
    await expect(progress.locator("#daily-day-richie-2026-11-30")).toBeVisible();
    await expect(progress.getByText("Functional Strength Training")).toBeVisible();
    await expect(
      progress
        .locator("#daily-day-richie-2026-11-30")
        .getByText(progressWorkoutLabel("2026-11-30", 1), { exact: true }),
    ).toBeVisible();

    await progress.getByRole("tab", { name: "Austin" }).click();
    await expect(progress.getByRole("heading", { name: "Austin", exact: true })).toBeVisible();
    await expect(progress.getByRole("heading", { name: "Richie", exact: true })).toHaveCount(0);
    await expect(progress.getByText("Indoor Cycle")).toBeVisible();
    await expect(progress.getByText("Active 890 kcal · Resting 1,920 kcal")).toBeVisible();

    await page
      .getByRole("navigation", { name: "Fitness" })
      .getByRole("button", { name: "Progress" })
      .click();
    await expect(progress).toBeVisible();
    await expect(progress.getByRole("heading", { name: "Austin", exact: true })).toBeVisible();
  });

  test("shell polish: SJ mark, two-row header, no Vibe clip at 360", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 844 });
    await page.addStyleTag({
      content: `html{overflow-y:scroll!important}::-webkit-scrollbar{width:15px}`,
    });
    await page.goto("/");
    await expect(page.locator("body[data-fitness-ready='1']")).toBeVisible({
      timeout: 15_000,
    });
    const mark = page.locator(".sj-mark").first();
    await expect(mark).toBeVisible();
    const markBox = await mark.boundingBox();
    expect(Math.abs(markBox!.width - markBox!.height)).toBeLessThan(2);
    const switcher = page.getByRole("navigation", { name: "Strictly Jayers apps" });
    await expect(switcher.getByText("Hub", { exact: true })).toBeVisible();
    await expect(switcher.getByText("Vibe", { exact: true })).toBeVisible();
    const brand = page.locator(".sj-side > .sj-brand").first();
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
      };
    });
    expect(vibeClip.missing).toBe(false);
    expect(vibeClip.clipped).toBe(false);
    const cross = await page
      .locator('link[rel="manifest"]')
      .first()
      .getAttribute("crossorigin");
    expect(cross).toBe("use-credentials");
    const cta = page.getByRole("button", { name: /Log session/ }).first();
    const color = await cta.evaluate((el) => getComputedStyle(el).color);
    expect(color).toBe("rgb(11, 13, 16)");
    const tag = page.locator(".tag").first();
    await expect(tag).toBeVisible();
    const tagStyles = await tag.evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, color: s.color };
    });
    expect(tagStyles.color).toBe("rgb(11, 13, 16)");
    expect(tagStyles.bg).toBe("rgb(236, 48, 19)");
  });

  test.describe("service worker signed-in", () => {
    test.use({ serviceWorkers: "allow" });

    test("install does not cache login HTML or loop reloads", async ({ page }) => {
      let loads = 0;
      page.on("load", () => {
        loads += 1;
      });
      await page.goto("/");
      await expect(page.locator("body[data-fitness-ready='1']")).toBeVisible({
        timeout: 15_000,
      });
      await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), {
        timeout: 15_000,
      });
      await page.waitForTimeout(800);
      const afterInstall = loads;
      await page.reload();
      await expect(page.locator("body[data-fitness-ready='1']")).toBeVisible({
        timeout: 15_000,
      });
      await page.waitForTimeout(800);
      expect(loads - afterInstall).toBe(1);

      const cached = await page.evaluate(async () => {
        const names = await caches.keys();
        const rows = [];
        for (const name of names) {
          const cache = await caches.open(name);
          const keys = await cache.keys();
          for (const req of keys) {
            const res = await cache.match(req);
            const text = res ? await res.clone().text() : "";
            rows.push({
              url: req.url,
              login: /Continue with Google/i.test(text),
            });
          }
        }
        return { names, rows };
      });
      expect(cached.names).toEqual(["sj-fitness-v13"]);
      expect(cached.rows.some((row) => row.login)).toBe(false);
    });
  });

  test("PWA manifest uses Signal Red, not Texas Tech red", async ({ request }) => {
    const response = await request.get("/manifest.webmanifest");
    expect(response.ok()).toBeTruthy();
    const manifest = await response.json();
    expect(manifest.name).toBe("Strictly Jayers Fitness");
    expect(manifest.theme_color).toBe("#ec3013");
    expect(manifest.theme_color).not.toBe("#cc0000");
  });
});
