import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const APP_DIR = path.resolve(__dirname, "../app");
const ROOT = path.resolve(__dirname, "../..");

describe("fitness chrome after Phase E audit", () => {
  it("ships Next icon routes and a static favicon", () => {
    expect(existsSync(path.join(APP_DIR, "icon.tsx"))).toBe(true);
    expect(existsSync(path.join(APP_DIR, "apple-icon.tsx"))).toBe(true);
    expect(existsSync(path.join(ROOT, "public/favicon.ico"))).toBe(true);
  });

  it("keeps icon routes outside the session gate", () => {
    const middleware = readFileSync(
      path.join(ROOT, "src/middleware.ts"),
      "utf8",
    );
    expect(middleware).toMatch(/isPublicMetadataPath/);
    expect(middleware).toMatch(/apple-icon/);
  });

  it("bumps the PWA cache and sends credentials on the manifest", () => {
    const sw = readFileSync(path.join(ROOT, "public/service-worker.js"), "utf8");
    expect(sw).toMatch(/sj-fitness-v12/);
    expect(sw).not.toMatch(/sj-fitness-v11/);
    expect(sw).toMatch(/isShellRequest/);
    const html = readFileSync(path.join(ROOT, "public/app.html"), "utf8");
    expect(html).toMatch(/class="sj-mark"/);
    expect(html).toMatch(/crossorigin="use-credentials"/);
    expect(html).toMatch(/data-sj-community/);
    expect(html).toMatch(/\?v=12/);
    const appJs = readFileSync(path.join(ROOT, "public/app.js"), "utf8");
    expect(appJs).toMatch(/updateViaCache:\s*"none"/);
    expect(appJs).toMatch(/controllerchange/);
    const nextConfig = readFileSync(path.join(ROOT, "next.config.ts"), "utf8");
    expect(nextConfig).toMatch(/\/service-worker\.js/);
    expect(nextConfig).toMatch(/no-store/);
    const middleware = readFileSync(
      path.join(ROOT, "src/middleware.ts"),
      "utf8",
    );
    expect(middleware).toMatch(/\/service-worker\.js/);
  });
});
