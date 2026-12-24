"use client";

import { useRef, useState } from "react";

type Props = {
  accept: string;
  label: string;
  hint?: string;
  busy: boolean;
  onFile: (file: File) => void;
};

export function FileDropzone({ accept, label, hint, busy, onFile }: Props) {
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function take(files: FileList | null) {
    const file = files?.[0];
    if (file && !busy) onFile(file);
  }

  return (
    <div
      className={`setup-dropzone${over ? " is-over" : ""}${busy ? " is-busy" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        take(event.dataTransfer.files);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="setup-dropzone-input"
        aria-label={label}
        disabled={busy}
        onChange={(event) => {
          take(event.target.files);
          event.currentTarget.value = "";
        }}
      />
      <p className="setup-dropzone-title">
        {busy ? "Uploading…" : "Drop a file here, or click to choose"}
      </p>
      {hint ? <p className="muted">{hint}</p> : null}
      <button
        type="button"
        className="btn"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? "Uploading…" : label}
      </button>
    </div>
  );
}
