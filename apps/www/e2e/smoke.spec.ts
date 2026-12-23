import { expect, test } from "@playwright/test";

/**
 * Portal lockdown: unauthenticated visitors only reach login, signed-out,
 * health, Auth.js, and chrome. Member pages bounce to /login.
 */

test.describe("portal lockdown", () => {
  test("home redirects to sign-in", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
    const url = new URL(page.url());
    expect(url.searchParams.get("callbackUrl")).toBe("/");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Continue with Google/i }),
    ).toBeVisible();
    await expect(page.getByText(/the rest of the site stays public/i)).toHaveCount(
      0,
    );
    await expect(page.getByText(/Ask in Discord/i)).toHaveCount(0);
    await expect(page.getByRole("navigation")).toHaveCount(0);
  });

  for (const path of ["/ai", "/people", "/watch", "/palworld"]) {
    test(`${path} redirects to sign-in`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
      const url = new URL(page.url());
      expect(url.searchParams.get("callbackUrl")).toBe(path);
    });
  }

  test("login is a focused auth surface", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.locator(".login-aside-mark")).toHaveText("SJ");
    await expect(page.locator(".login-secondary")).toHaveCount(1);
  });

  test("casino is a 404 when the proxy is off", async ({ page }) => {
    const res = await page.goto("/casino");
    expect(res?.status()).toBe(404);
  });

  test("health stays public", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ ok: true });
  });

  test("robots.txt does not list member pages as allowed", async ({
    request,
  }) => {
    const res = await request.get("/robots.txt");
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).toMatch(/Allow:.*\/login/i);
    expect(body).toMatch(/Disallow:\s*\//i);
  });
});
