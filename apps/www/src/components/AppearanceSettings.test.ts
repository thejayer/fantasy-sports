import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

describe("www appearance", () => {
  it("locks the accent picker to Signal Red", () => {
    const picker = readFileSync(
      path.join(process.cwd(), "src/components/AccentPicker.tsx"),
      "utf8",
    );
    expect(picker).toMatch(/Signal Red/);
    expect(picker).toMatch(/#ec3013/);
    expect(picker).not.toMatch(/Pine/);
    expect(picker).not.toMatch(/Cobalt/);
    expect(picker).not.toMatch(/#201e1d/);
    expect(picker).not.toMatch(/#1f4d3a/);
    expect(picker).not.toMatch(/#2b4a8b/);
  });

  it("hosts appearance on /profile, not a split hub settings page", () => {
    const profile = readFileSync(
      path.join(process.cwd(), "src/app/profile/page.tsx"),
      "utf8",
    );
    expect(profile).toMatch(/AppearanceSettings/);
    expect(profile).toMatch(/ProfileUsernameForm/);
  });
});
