import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

const hevyCsv = path.join(__dirname, "../src/fixtures/hevy-workouts.csv");

test.describe.configure({ mode: "serial" });
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test.describe("guided setup", () => {
  test("home Get started card links to /setup", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /coded while lifting/i })).toBeVisible();
    const card = page.locator(".get-started-card");
    await expect(card.getByRole("heading", { name: /link github and your workouts/i })).toBeVisible();
    await card.getByRole("link", { name: /open guided setup/i }).click();
    await expect(page).toHaveURL(/\/setup/);
    await expect(page.getByRole("heading", { name: /get vibe split live/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /1\s*connect github/i })).toBeVisible();
  });

  test("light and dark screenshots of home, setup, and settings", async ({ page }) => {
    const dir = "/opt/cursor/artifacts";
    await fs.mkdir(dir, { recursive: true });

    async function applyTheme(mode: "light" | "dark") {
      await page.evaluate((theme) => {
        document.cookie = `sj-theme=${theme}; path=/`;
        document.documentElement.setAttribute("data-theme", theme);
        document.documentElement.style.setProperty("--color-accent", "#ec3013");
      }, mode);
    }

    async function shot(name: string) {
      await page.screenshot({
        path: path.join(dir, `${name}.png`),
        fullPage: true,
      });
    }

    const notes: string[] = [];
    for (const mode of ["dark", "light"] as const) {
      const routes: [string, string][] = [
        ["/", `vibe-home-empty-${mode}`],
        ["/setup?step=1", `vibe-setup-step1-${mode}`],
        ["/setup?step=2", `vibe-setup-step2-${mode}`],
        ["/setup?step=3", `vibe-setup-step3-${mode}`],
        ["/settings", `vibe-settings-${mode}`],
      ];
      for (const [url, name] of routes) {
        await page.goto(url);
        await applyTheme(mode);
        await shot(name);
      }
      const samples = await page.evaluate(() => {
        const read = (sel: string) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const s = getComputedStyle(el);
          return `${sel} color=${s.color} bg=${s.backgroundColor}`;
        };
        return [
          read("h1"),
          read(".lede"),
          read(".btn-accent"),
          read(".sj-mark"),
          read(".get-started-card"),
          read(".setup-advanced"),
        ].filter(Boolean);
      });
      notes.push(`## ${mode}`, ...samples.map((row) => `- ${row}`), "");
    }
    await fs.writeFile(path.join(dir, "vibe-setup-contrast.txt"), notes.join("\n"));
  });

  test("settings tucks PAT into details and keeps hae-help copy + setup shortcut", async ({
    page,
  }) => {
    await page.goto("/settings");
    await expect(
      page.getByRole("link", { name: /re-run guided setup/i }),
    ).toHaveAttribute("href", "/setup");
    const pat = page.locator("details.setup-advanced", {
      hasText: "Advanced: use a fine-grained PAT instead",
    });
    await expect(pat).toBeVisible();
    await expect(pat.getByLabel(/fine-grained pat/i)).toBeHidden();
    await pat.locator("summary").click();
    await expect(pat.getByLabel(/fine-grained pat/i)).toBeVisible();
    const help = page.locator("#hae-help");
    await expect(help.locator("pre")).toBeVisible();
    await expect(help.getByRole("link", { name: /guided setup step 2/i })).toHaveAttribute(
      "href",
      "/setup?step=2",
    );
    await help.getByRole("button", { name: /copy endpoint url/i }).click();
    await expect(help.getByRole("button", { name: /endpoint url copied/i })).toBeVisible();
  });

  test("step transitions, copy buttons, and first HTML has no deep link", async ({
    page,
    request,
  }) => {
    const html = await request.get("/setup").then((res) => res.text());
    expect(html).not.toContain("com.HealthExport");
    expect(html).not.toMatch(/Bearer vs_/);

    await page.goto("/setup");
    await expect(page.getByRole("heading", { name: /connect github/i })).toBeVisible();
    await page.getByRole("button", { name: /^skip for now$/i }).click();
    await expect(page).toHaveURL(/step=2/);
    await expect(page.getByRole("heading", { name: /link workouts/i })).toBeVisible();
    await expect(
      page.getByRole("status").filter({ hasText: /waiting for your first workout/i }),
    ).toBeVisible();

    await page.getByRole("button", { name: /copy endpoint url/i }).click();
    await expect(page.getByRole("button", { name: /endpoint url copied/i })).toBeVisible();

    await page.getByRole("button", { name: /create token/i }).click();
    await expect(page.getByRole("link", { name: /open in health auto export/i })).toBeVisible();
    const href = await page
      .getByRole("link", { name: /open in health auto export/i })
      .getAttribute("href");
    expect(href).toMatch(/^com\.HealthExport:\/\/automation\?/);
    expect(href).toContain("datatype=workouts");
    expect(href).toContain("batchrequests=true");
    expect(href).toContain("headers=Authorization,Bearer%20");
    expect(href).not.toMatch(/(?:^|&)enabled=/);
    const tokenPart = href!.split("Bearer%20")[1] ?? "";
    expect(tokenPart).not.toContain(",");

    await page.getByRole("button", { name: /3\s*ready/i }).click();
    await expect(page.getByRole("heading", { name: /^ready$/i })).toBeVisible();
    await page.getByRole("button", { name: /1\s*connect github/i }).click();
    await expect(page.getByRole("heading", { name: /connect github/i })).toBeVisible();
  });

  test("Check now polling mock flips the status pill", async ({ page }) => {
    let workouts = 0;
    await page.route("**/api/me", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          workouts,
          github: { login: null, connected: false },
          settings: { timezone: "America/Chicago", buffer_minutes: 15 },
          ingest: { configured: false },
          home: {},
        }),
      });
    });
    await page.goto("/setup?step=2");
    await expect(
      page.getByRole("status").filter({ hasText: /waiting for your first workout/i }),
    ).toBeVisible();
    workouts = 3;
    await page.getByRole("button", { name: /check now/i }).click();
    await expect(
      page.getByRole("status").filter({ hasText: /got it — 3 workouts synced/i }),
    ).toBeVisible();
    await page.unroute("**/api/me");
  });

  test("Hevy upload flips the pill and home shows the GitHub reminder", async ({ page }) => {
    await page.goto("/setup?step=2");
    await page.getByRole("tab", { name: /hevy csv/i }).click();
    await expect(page.getByText(/expected columns: start, end, type/i)).toBeVisible();
    await page.getByLabel(/choose hevy csv/i).setInputFiles(hevyCsv);
    await expect(
      page.getByRole("status").filter({ hasText: /got it — \d+ workout/i }),
    ).toBeVisible();
    await page.getByRole("button", { name: /^continue$/i }).click();
    await expect(page.getByRole("heading", { name: /^ready$/i })).toBeVisible();
    await page.getByRole("button", { name: /save & finish/i }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("status").filter({ hasText: /one step left: connect github/i })).toBeVisible();
    await expect(
      page.getByRole("link", { name: /continue setup/i }),
    ).toHaveAttribute("href", "/setup?step=1");
  });
});
