// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { AppearanceSettings } from "@/components/AppearanceSettings";
import { THEME_STORAGE_KEY } from "@/components/ThemeToggle";

afterEach(() => {
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.style.removeProperty("--color-accent");
  window.localStorage.clear();
});

describe("AppearanceSettings", () => {
  it("pins light/dark from the profile chooser", async () => {
    const user = userEvent.setup();
    render(<AppearanceSettings />);

    await user.click(screen.getByRole("radio", { name: /Dark/i }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    await user.click(screen.getByRole("radio", { name: /Light/i }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");

    await user.click(screen.getByRole("radio", { name: /Auto/i }));
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it("offers only the Signal Red accent", () => {
    render(<AppearanceSettings />);
    expect(screen.getByRole("button", { name: "Signal Red" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pine" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ink" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cobalt" })).toBeNull();
  });
});
