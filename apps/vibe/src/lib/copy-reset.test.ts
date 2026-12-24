import { describe, expect, it, vi } from "vitest";

import {
  COPY_RESET_MS,
  clearCopyReset,
  scheduleCopyReset,
} from "@/lib/copy-reset";

describe("copy-reset", () => {
  it("clears the prior timeout before scheduling a new one", () => {
    const setTimer = vi.fn().mockReturnValueOnce(1).mockReturnValueOnce(2);
    const clearTimer = vi.fn();
    const first = scheduleCopyReset(null, () => {}, setTimer, clearTimer);
    expect(first).toBe(1);
    expect(clearTimer).not.toHaveBeenCalled();
    const second = scheduleCopyReset(first, () => {}, setTimer, clearTimer);
    expect(second).toBe(2);
    expect(clearTimer).toHaveBeenCalledWith(1);
    expect(setTimer).toHaveBeenCalledTimes(2);
    expect(setTimer.mock.calls[0]?.[1]).toBe(COPY_RESET_MS);
  });

  it("clearCopyReset no-ops on null and clears a live id", () => {
    const clearTimer = vi.fn();
    clearCopyReset(null, clearTimer);
    expect(clearTimer).not.toHaveBeenCalled();
    clearCopyReset(7, clearTimer);
    expect(clearTimer).toHaveBeenCalledWith(7);
  });
});
