import { describe, expect, it } from "vitest";

import { scrollXShowsFade } from "@/lib/scroll-x";

describe("scrollXShowsFade", () => {
  it("is off when the content fits", () => {
    expect(scrollXShowsFade(800, 800)).toBe(false);
    expect(scrollXShowsFade(799, 800)).toBe(false);
  });

  it("is on when content overflows and the start is visible", () => {
    expect(scrollXShowsFade(1200, 800, 0)).toBe(true);
  });

  it("is off once scrolled to the end", () => {
    expect(scrollXShowsFade(1200, 800, 400)).toBe(false);
    expect(scrollXShowsFade(1200, 800, 399)).toBe(false);
  });
});
