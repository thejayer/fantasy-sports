import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const APP_DIR = path.resolve(__dirname, "../app");
const WWW_ROOT = path.resolve(__dirname, "../..");
const LOGO = path.join(WWW_ROOT, "public/jayer-technologies-logo.png");

describe("www login chrome", () => {
  it("ships the official Jayer Technologies PNG at the public path", () => {
    expect(existsSync(LOGO)).toBe(true);
    const bytes = readFileSync(LOGO);
    expect(bytes.subarray(0, 8).equals(Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]))).toBe(true);
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    const bitDepth = bytes[24];
    const colorType = bytes[25];
    expect(width).toBe(1544);
    expect(height).toBe(450);
    expect(bitDepth).toBe(8);
    expect(colorType).toBe(6);
  });

  it("imports login.css after sj-ui so the split layout wins the cascade", () => {
    const layout = readFileSync(path.join(APP_DIR, "layout.tsx"), "utf8");
    const globals = layout.indexOf('"./globals.css"');
    const sjui = layout.indexOf('"../sj-ui/index.css"');
    const login = layout.indexOf('"./login.css"');
    expect(globals).toBeGreaterThan(-1);
    expect(sjui).toBeGreaterThan(globals);
    expect(login).toBeGreaterThan(sjui);
  });

  it("keeps login layout in login.css, not globals.css", () => {
    const loginCss = readFileSync(path.join(APP_DIR, "login.css"), "utf8");
    const globals = readFileSync(path.join(APP_DIR, "globals.css"), "utf8");
    expect(loginCss).toMatch(/grid-template-columns:\s*minmax\(0,\s*1\.15fr\)/);
    expect(loginCss).toMatch(/min-height:\s*100dvh/);
    expect(loginCss).toMatch(/\.login-aside\s*\{/);
    expect(loginCss).not.toMatch(/\.login-aside\s*\{[^}]*display:\s*none/);
    expect(globals).not.toMatch(/\.login-aside\s*\{/);
    expect(globals).not.toMatch(/\.login-shell\s*\{/);
  });

  it("renders the logo from the allowlisted public path", () => {
    const page = readFileSync(path.join(APP_DIR, "login/page.tsx"), "utf8");
    expect(page).toMatch(/src="\/jayer-technologies-logo\.png"/);
    expect(page).toMatch(/alt="Jayer Technologies"/);
    expect(page).toMatch(/Sign in to Strictly Jayers/);
    expect(page).toMatch(/Fantasy/);
    expect(page).toMatch(/Fitness/);
    expect(page).toMatch(/Vibe/);
    expect(page).toMatch(/Bets/);
  });
});
