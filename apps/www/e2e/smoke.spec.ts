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

  test("spoofed auth-surface header does not skip the gate on image 404s", async ({
    request,
  }) => {
    for (const path of ["/nope.png", "/nope.jpg"]) {
      const res = await request.get(path, {
        maxRedirects: 0,
        headers: { "x-sj-auth-surface": "1" },
      });
      expect(res.status()).toBe(307);
      expect(res.headers()["location"]).toMatch(/\/login/);
    }
  });

  test("member portraits and the hero image are gated", async ({ request }) => {
    for (const path of ["/people/elon.jpg", "/hero-atmosphere.jpg"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect([307, 401]).toContain(res.status());
      if (res.status() === 307) {
        expect(res.headers()["location"]).toMatch(/\/login/);
      }
    }
    const favicon = await request.get("/favicon.ico");
    expect(favicon.status()).toBe(200);
  });

  test("login does not request gated images", async ({ page }) => {
    const gated: string[] = [];
    page.on("request", (req) => {
      const pathname = new URL(req.url()).pathname;
      if (pathname.startsWith("/people/") || pathname === "/hero-atmosphere.jpg") {
        gated.push(pathname);
      }
    });
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(gated).toEqual([]);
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
