/** 1.6s copied/failed cue window used by CopyButton. */

export const COPY_RESET_MS = 1600;

export function scheduleCopyReset(
  current: number | null,
  onReset: () => void,
  setTimer: (fn: () => void, ms: number) => number = (fn, ms) =>
    window.setTimeout(fn, ms),
  clearTimer: (id: number) => void = (id) => window.clearTimeout(id),
): number {
  if (current != null) clearTimer(current);
  return setTimer(onReset, COPY_RESET_MS);
}

export function clearCopyReset(
  current: number | null,
  clearTimer: (id: number) => void = (id) => window.clearTimeout(id),
): void {
  if (current != null) clearTimer(current);
}
