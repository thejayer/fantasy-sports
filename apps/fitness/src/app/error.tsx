"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[sj-fitness]", error);
  }, [error]);

  return (
    <main>
      <section className="state-panel">
        <Link href="/" className="brand-mark state-brand">
          Strictly Jayers
        </Link>
        <div className="pill">Something went wrong</div>
        <h1>This page hit an error.</h1>
        <p className="muted">
          Try again in a moment. If it keeps happening, check /api/health or head back home.
        </p>
        <div className="cta-row">
          <button className="button" type="button" onClick={() => reset()}>
            Try again
          </button>
          <Link className="button secondary" href="/">
            Home
          </Link>
        </div>
        {error.digest ? (
          <p className="muted" style={{ marginTop: "1rem", fontSize: "0.85rem" }}>
            Ref {error.digest}
          </p>
        ) : null}
      </section>
    </main>
  );
}
