import { expect, type Page, test } from "@playwright/test";
import path from "node:path";

const hevyCsv = path.join(__dirname, "../src/fixtures/hevy-workouts.csv");

const APPLE_EXPORT_HOW_TO =
  "Free, built into iPhone: open the Health app → tap your profile photo → Export All Health Data, then upload export.zip.";

test.describe.configure({ mode: "serial" });
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

async function openPaidHaeTab(page: Page) {
  await page.getByRole("tab", { name: "Health Auto Export (paid)" }).click();
  await expect(
    page.getByRole("tab", { name: "Health Auto Export (paid)" }),
  ).toHaveAttribute("aria-selected", "true");
}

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
    await expect(help.locator(".setup-check")).toBeVisible();
    await expect(help.locator("pre")).toHaveCount(0);
    await expect(help.getByRole("button", { name: /copy header value/i })).toHaveCount(0);
    await expect(help.getByText("Bearer <your ingest token>")).toBeVisible();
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

    const step2Html = await request.get("/setup?step=2").then((res) => res.text());
    expect(step2Html).not.toContain("com.HealthExport");
    expect(step2Html).not.toMatch(/Bearer vs_/);

    await page.goto("/setup");
    await expect(page.getByRole("heading", { name: /connect github/i })).toBeVisible();
    await page.getByRole("button", { name: /^skip for now$/i }).click();
    await expect(page).toHaveURL(/step=2/);
    await expect(page.getByRole("heading", { name: /link workouts/i })).toBeVisible();
    await expect(
      page.getByRole("status").filter({ hasText: /waiting for your first workout/i }),
    ).toBeVisible();

    const tabs = page.getByRole("tablist", { name: "Workout source" }).getByRole("tab");
    await expect(tabs).toHaveCount(3);
    await expect(tabs.nth(0)).toHaveText("Apple Health file");
    await expect(tabs.nth(1)).toHaveText("Hevy CSV");
    await expect(tabs.nth(2)).toHaveText("Health Auto Export (paid)");
    await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "false");
    await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "false");
    await expect(page.getByText(APPLE_EXPORT_HOW_TO)).toBeVisible();
    await expect(page.getByLabel("Choose Apple Health file")).toBeAttached();
    await expect(page.getByText(/export\.zip or export\.xml from apple health/i)).toBeVisible();

    await openPaidHaeTab(page);
    await expect(page.getByText("Recommended for iPhone")).toHaveCount(0);
    await expect(
      page.getByText(/optional paid third-party app by lybron sobers/i),
    ).toBeVisible();
    await expect(page.getByText(/not required to use vibe split/i)).toBeVisible();

    const store = page.getByRole("link", { name: /health auto export - json\+csv/i });
    await expect(store).toBeVisible();
    await expect(store).toHaveAttribute(
      "href",
      "https://apps.apple.com/us/app/health-auto-export-json-csv/id1115567069",
    );
    await expect(store).toHaveAttribute("target", "_blank");
    await expect(store).toHaveAttribute("rel", /noopener/);
    await expect(page.getByText(/by lybron sobers/i)).toBeVisible();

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

    const copySetup = page.getByRole("button", { name: /copy setup link/i });
    await expect(copySetup).toBeVisible();
    await expect(copySetup).toHaveText("Copy setup link");
    await copySetup.click();
    await expect(page.getByRole("button", { name: /setup link copied/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /setup link copied/i })).toHaveText(
      "Copied!",
    );
    await expect(
      page.getByText(/if tapping does nothing \(common in chrome or in-app browsers on iphone\)/i),
    ).toBeVisible();
    await expect(page.getByText(/safari's address bar/i)).toBeVisible();
    await expect(page.getByText(/apple shortcuts/i)).toBeVisible();

    const bodyText = await page.locator("body").innerText();
    expect(bodyText).not.toContain("com.HealthExport://");
    const bodyContent = await page.locator("body").evaluate((el) => el.textContent ?? "");
    expect(bodyContent).not.toContain("com.HealthExport://");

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

  test("Check now survives a dropped /api/me then recovers", async ({ page }) => {
    let fail = true;
    await page.route("**/api/me", async (route) => {
      if (fail) {
        await route.abort("failed");
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          workouts: 2,
          github: { login: null, connected: false },
          settings: { timezone: "America/Chicago", buffer_minutes: 15 },
          ingest: { configured: false },
          home: {},
        }),
      });
    });
    await page.goto("/setup?step=2");
    await page.getByRole("button", { name: /check now/i }).click();
    await expect(page.getByText(/still waiting — could not refresh yet/i)).toBeVisible();
    await expect(
      page.getByRole("status").filter({ hasText: /waiting for your first workout/i }),
    ).toBeVisible();
    fail = false;
    await page.getByRole("button", { name: /check now/i }).click();
    await expect(
      page.getByRole("status").filter({ hasText: /got it — 2 workouts synced/i }),
    ).toBeVisible();
    await expect(page.getByText(/still waiting — could not refresh yet/i)).toHaveCount(0);

    fail = true;
    await page.getByRole("button", { name: /check now/i }).click();
    await expect(page.getByText(/still waiting — could not refresh yet/i)).toBeVisible();
    await page.getByRole("button", { name: /3\s*ready/i }).click();
    await expect(page.getByRole("heading", { name: /^ready$/i })).toBeVisible();
    await expect(page.getByText(/still waiting — could not refresh yet/i)).toHaveCount(0);
    await page.unroute("**/api/me");
  });

  test("Create token with 502 HTML shows a status-based error", async ({ page }) => {
    await page.route("**/api/token", async (route) => {
      await route.fulfill({
        status: 502,
        contentType: "text/html",
        body: "<html><h1>Bad Gateway</h1></html>",
      });
    });
    await page.goto("/setup?step=2");
    await openPaidHaeTab(page);
    await page.getByRole("button", { name: /create token|rotate token/i }).click();
    await expect(page.getByText(/request failed \(502\)/i)).toBeVisible();
    await page.unroute("**/api/token");
  });

  test("copy button shows Copy failed when clipboard is denied", async ({ page }) => {
    await page.goto("/setup?step=2");
    await openPaidHaeTab(page);
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: () => Promise.reject(new DOMException("denied", "NotAllowedError")),
        },
      });
    });
    await page.getByRole("button", { name: /copy endpoint url/i }).click();
    await expect(page.getByRole("button", { name: /endpoint url copy failed/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /copy failed/i })).toBeVisible();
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
