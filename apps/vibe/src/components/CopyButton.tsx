"use client";

import { useEffect, useRef, useState } from "react";

import { clearCopyReset, scheduleCopyReset } from "@/lib/copy-reset";

type Props = {
  value: string;
  label: string;
  disabled?: boolean;
  /** Visible idle label. Defaults to "Copy"; use a longer phrase on narrow stacked buttons. */
  idleText?: string;
};

type Cue = "idle" | "copied" | "failed";

export function CopyButton({
  value,
  label,
  disabled,
  idleText = "Copy",
}: Props) {
  const [cue, setCue] = useState<Cue>("idle");
  const resetRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      clearCopyReset(resetRef.current);
    };
  }, []);

  function scheduleReset() {
    resetRef.current = scheduleCopyReset(resetRef.current, () => {
      resetRef.current = null;
      setCue("idle");
    });
  }

  async function copy() {
    if (!value || disabled) return;
    try {
      if (typeof navigator.clipboard?.writeText !== "function") {
        throw new Error("clipboard unavailable");
      }
      await navigator.clipboard.writeText(value);
      setCue("copied");
    } catch {
      setCue("failed");
    }
    scheduleReset();
  }

  const copied = cue === "copied";
  const failed = cue === "failed";

  return (
    <button
      type="button"
      className="btn"
      disabled={disabled || !value}
      onClick={() => void copy()}
      aria-label={
        copied
          ? `${label} copied`
          : failed
            ? `${label} copy failed`
            : `Copy ${label}`
      }
    >
      {copied ? "Copied!" : failed ? "Copy failed" : idleText}
    </button>
  );
}

export function CopyField({
  label,
  value,
  name,
  masked,
}: {
  label: string;
  value: string;
  name: string;
  masked?: boolean;
}) {
  return (
    <div className="setup-copy-row">
      <div className="setup-copy-body">
        <span className="setup-copy-label">{label}</span>
        <code>{value}</code>
      </div>
      {masked ? null : <CopyButton value={value} label={name} />}
    </div>
  );
}
