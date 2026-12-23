import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

describe("profile settings route (appearance home)", () => {
  const layout = readFileSync(
    path.join(process.cwd(), "src/app/layout.tsx"),
    "utf8",
  );
  const settings = readFileSync(
    path.join(process.cwd(), "src/app/settings/page.tsx"),
    "utf8",
  );

  it("header name links to the www profile page and no longer hosts appearance pickers", () => {
    expect(layout).toMatch(/href=\{`\$\{communityUrl\}\/profile`\}/);
    expect(layout).not.toMatch(/href="\/settings"/);
    expect(layout).toMatch(/className="sj-side-item sj-side-profile"/);
    expect(layout).not.toMatch(/<AccentPicker/);
    expect(layout).not.toMatch(/<ThemeToggle/);
    expect(layout).toMatch(/THEME_INIT_SCRIPT/);
    expect(layout).toMatch(/ACCENT_INIT_SCRIPT/);
  });

  it("settings page redirects to the www profile page", () => {
    expect(settings).toMatch(/redirect\(`\$\{communitySiteUrl\}\/profile`\)/);
    expect(settings).not.toMatch(/AppearanceSettings/);
    expect(settings).not.toMatch(/ProfileUsernameForm/);
  });

  it("header profile link includes MemberAvatar", () => {
    expect(layout).toMatch(/MemberAvatar/);
  });
});
