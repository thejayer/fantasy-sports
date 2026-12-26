import Link from "next/link";

export default function NotFound() {
  return (
    <main>
      <section className="state-panel">
        <Link href="/" className="brand-mark state-brand">
          Strictly Jayers
        </Link>
        <div className="pill">Not found</div>
        <h1>That page is not here.</h1>
        <p className="muted">
          It may have moved or the link is wrong. Head back home to continue.
        </p>
        <div className="cta-row">
          <Link className="button" href="/">
            Home
          </Link>
        </div>
      </section>
    </main>
  );
}
