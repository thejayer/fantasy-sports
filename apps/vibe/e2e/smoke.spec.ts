import { expect, test } from "@playwright/test";

test.describe("vibe smoke", () => {
  test("health probe", async ({ request }) => {
    const response = await request.get("/api/health");
    expect(response.ok()).toBeTruthy();
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      service: "sj-vibe",
    });
  });

  test("home shows this week's vibe board", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /coded while lifting/i })).toBeVisible();
    await expect(page.getByText(/week vibe/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /strictly jayers/i })).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Home" }),
    ).toBeVisible();
  });

  test("shell polish: two-row header, opaque bottom nav", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 844 });
    await page.addStyleTag({
      content: `html{overflow-y:scroll!important}::-webkit-scrollbar{width:15px}`,
    });
    await page.goto("/settings");
    const switcher = page.getByRole("navigation", { name: "Strictly Jayers apps" });
    await expect(switcher.getByText("Hub", { exact: true })).toBeVisible();
    await expect(switcher.getByText("Vibe", { exact: true })).toBeVisible();
    await expect(page.locator(".sj-mark").first()).toBeVisible();
    const brand = page.locator(".sj-side > .brand, .sj-side > .brand-mark").first();
    const apps = page.locator(".sj-side-group-apps");
    const brandBox = await brand.boundingBox();
    const appsBox = await apps.boundingBox();
    expect(appsBox!.y).toBeGreaterThan(brandBox!.y + 8);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const navBg = await page.locator(".bottom-nav").evaluate((el) => {
      const bg = getComputedStyle(el).backgroundColor;
      return { bg, alpha: bg.startsWith("rgba") ? bg : "opaque" };
    });
    expect(navBg.bg).toMatch(/rgb\(\s*7,\s*8,\s*11\s*\)/);
    expect(navBg.alpha).toBe("opaque");
    const pre = page.locator("#hae-help pre");
    await pre.scrollIntoViewIfNeeded();
    const preStyles = await pre.evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, color: s.color };
    });
    expect(preStyles.bg).toBe("rgb(18, 21, 26)");
    expect(preStyles.color).toBe("rgb(245, 246, 248)");
  });

  test("workout detail has a timeline", async ({ page }) => {
    await page.goto("/");
    const first = page.locator("a.card-row").first();
    await expect(first).toBeVisible();
    await first.click();
    await expect(page.getByRole("heading", { name: /timeline/i })).toBeVisible();
    await expect(page.getByLabel("Workout timeline")).toBeVisible();
  });
});
