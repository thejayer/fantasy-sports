"use client";

import { useState } from "react";

type Props = {
  value: string;
  label: string;
  disabled?: boolean;
};

export function CopyButton({ value, label, disabled }: Props) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    if (!value || disabled) return;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <button
      type="button"
      className="btn"
      disabled={disabled || !value}
      onClick={() => void copy()}
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
    >
      {copied ? "Copied!" : "Copy"}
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
