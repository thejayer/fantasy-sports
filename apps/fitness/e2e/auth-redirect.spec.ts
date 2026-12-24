import { expect, test } from "@playwright/test";

/**
 * Auth gate. Run with AUTH_DEV_BYPASS=0 so guests hit the sign-in wall.
 */
test.describe("auth redirect", () => {
  test("training log redirects to login with callbackUrl", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
    const url = new URL(page.url());
    expect(url.searchParams.get("callbackUrl")).toMatch(/^\//);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Continue with Google/i }),
    ).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
  });

  test("member API rejects anonymous reads", async ({ request }) => {
    const response = await request.get("/api/me", { maxRedirects: 0 });
    expect(response.status()).toBe(401);
    expect(response.headers()["content-type"] || "").toMatch(/json/);
    await expect(response.json()).resolves.toMatchObject({
      error: "sign in required",
    });
  });
});

test.describe("service worker redirect safety", () => {
  test.use({ serviceWorkers: "allow" });

  test("signed-out install does not cache login HTML as the shell", async ({
    page,
    request,
  }) => {
    const swRes = await request.get("/service-worker.js");
    expect(swRes.ok()).toBeTruthy();
    expect(swRes.headers()["cache-control"]).toMatch(/no-store/);
    expect(swRes.headers()["content-type"] || "").toMatch(/javascript/);
    const swText = await swRes.text();
    expect(swText).toContain("sj-fitness-v13");
    expect(swText).toMatch(/response\.ok && !response\.redirected/);
    expect(swText).not.toMatch(/Sign in/i);

    const home = await request.get("/", { maxRedirects: 0 });
    expect(home.status()).toBe(307);
    expect(home.headers()["location"] || "").toMatch(/\/login/);

    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

    const install = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.register("/service-worker.js", {
        updateViaCache: "none",
      });
      const snap = () => ({
        installing: reg.installing?.state ?? null,
        waiting: reg.waiting?.state ?? null,
        active: reg.active?.state ?? null,
      });
      const worker = reg.installing || reg.waiting || reg.active;
      if (!worker) return { ok: false, error: "no worker", ...snap() };
      try {
        await Promise.race([
          (async () => {
            if (worker.state !== "activated") {
              await new Promise((resolve, reject) => {
                worker.addEventListener("statechange", () => {
                  if (worker.state === "activated") resolve();
                  if (worker.state === "redundant") {
                    reject(new Error("redundant"));
                  }
                });
              });
            }
            await navigator.serviceWorker.ready;
          })(),
          new Promise((_, reject) => {
            setTimeout(() => reject(new Error("timeout")), 10_000);
          }),
        ]);
      } catch (err) {
        return { ok: false, error: String(err), ...snap() };
      }
      return { ok: true, ...snap() };
    });
    expect(install, JSON.stringify(install)).toMatchObject({ ok: true });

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
            cache: name,
            path: new URL(req.url).pathname,
            login: /Sign in/i.test(text) || /Continue with Google/i.test(text),
          });
        }
      }
      return { names, rows };
    });

    expect(cached.names).toEqual(["sj-fitness-v13"]);
    expect(
      cached.rows.filter(
        (row) =>
          row.login &&
          (row.path === "/" ||
            row.path.endsWith("/app.html") ||
            row.path.endsWith("/index.html")),
      ),
    ).toEqual([]);
    expect(cached.rows.some((row) => row.login)).toBe(false);
  });
});
